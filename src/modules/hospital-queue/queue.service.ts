import { randomUUID } from 'node:crypto';
import mongoose, { Types, isObjectIdOrHexString } from 'mongoose';
import AppError from '../../errors/AppError.js';
import env from '../../config/env.js';
import { Appointment } from '../appointment/appointment.model.js';
import type { IAppointment } from '../appointment/appointment.interface.js';
import { Doctor } from '../doctor/doctor.model.js';
import type { IDoctor } from '../doctor/doctor.interface.js';
import {
  ACTIVE_QUEUE_STATUSES,
  WAITING_QUEUE_STATUSES,
  type DoctorQueueResponse,
  type IQueueEntry,
  type IQueueState,
  type PatientQueueItem,
  type PatientQueueListResponse,
  type QueueDoctorPatientView,
  type QueueDoctorSummary,
  type QueueStatus,
} from './queue.interface.js';
import {
  assertDoctorOwnsQueueEntry,
  assertPatientOwnsAppointment,
  calculateQueueMetrics,
  canPerformQueueAction,
  isActiveQueueStatus,
  isEligibleAppointmentStatus,
  isWaitingQueueStatus,
  planMissingQueueEntries,
  recalculateAutoStatuses,
} from './queue.logic.js';
import { QueueEntry, QueueState } from './queue.model.js';

type QueueStateDocument = IQueueState & {
  _id: Types.ObjectId;
  createdAt?: Date;
  updatedAt?: Date;
};

type QueueEntryDocument = IQueueEntry & {
  _id: Types.ObjectId;
  createdAt?: Date;
  updatedAt?: Date;
};

type AppointmentDocument = IAppointment & { _id: Types.ObjectId };

type DoctorSummaryDocument = Pick<
  IDoctor,
  | 'doctorId'
  | 'name'
  | 'specialization'
  | 'hospital'
  | 'profileImage'
> & { _id: Types.ObjectId };

interface PatientUserDocument {
  _id: Types.ObjectId;
  name?: string;
}

export interface QueueDoctorActor {
  _id: Types.ObjectId;
  doctorId: string;
  name?: string;
}

const QUEUE_POLL_INTERVAL_MS = 5000;
const LOCK_TTL_MS = 10000;
const LOCK_WAIT_TIMEOUT_MS = 5000;
const LOCK_RETRY_DELAY_MS = 40;

const delay = (ms: number): Promise<void> =>
  new Promise((resolve) => setTimeout(resolve, ms));

const isDuplicateKeyError = (error: unknown): boolean =>
  (error as { code?: number }).code === 11000;

const toIso = (value?: Date | string | null): string | null => {
  if (!value) {
    return null;
  }
  const date = value instanceof Date ? value : new Date(value);
  return Number.isFinite(date.getTime()) ? date.toISOString() : null;
};

const latestDate = (dates: Array<Date | string | null | undefined>): Date | null => {
  let latest: Date | null = null;
  for (const value of dates) {
    if (!value) {
      continue;
    }
    const date = value instanceof Date ? value : new Date(value);
    if (!Number.isFinite(date.getTime())) {
      continue;
    }
    if (!latest || date.getTime() > latest.getTime()) {
      latest = date;
    }
  }
  return latest;
};

const ensureQueueState = async (
  doctor: QueueDoctorActor,
  appointmentDate: string,
): Promise<QueueStateDocument> => {
  for (let attempt = 0; attempt < 3; attempt += 1) {
    try {
      const state = await QueueState.findOneAndUpdate(
        { doctor: doctor._id, appointmentDate },
        {
          $setOnInsert: {
            doctor: doctor._id,
            doctorId: doctor.doctorId,
            appointmentDate,
            isPaused: false,
            pausedAt: null,
            averageConsultationMinutes:
              env.QUEUE_AVERAGE_CONSULTATION_MINUTES,
            lastTokenNumber: 0,
            servingEntryId: null,
            syncLockId: null,
            syncLockExpiresAt: null,
          },
        },
        { upsert: true, returnDocument: 'after', setDefaultsOnInsert: true },
      ).lean<QueueStateDocument | null>();

      if (state) {
        return state;
      }
    } catch (error) {
      if (!isDuplicateKeyError(error)) {
        throw error;
      }
    }
  }

  const existing = await QueueState.findOne({
    doctor: doctor._id,
    appointmentDate,
  }).lean<QueueStateDocument | null>();

  if (!existing) {
    throw new AppError(500, 'Unable to initialize queue state');
  }

  return existing;
};

const withQueueLock = async <T>(
  doctor: QueueDoctorActor,
  appointmentDate: string,
  fn: () => Promise<T>,
): Promise<T> => {
  await ensureQueueState(doctor, appointmentDate);
  const lockId = randomUUID();
  const deadline = Date.now() + LOCK_WAIT_TIMEOUT_MS;
  let acquired = false;

  while (Date.now() < deadline) {
    const now = new Date();
    const locked = await QueueState.findOneAndUpdate(
      {
        doctor: doctor._id,
        appointmentDate,
        $or: [
          { syncLockExpiresAt: null },
          { syncLockExpiresAt: { $exists: false } },
          { syncLockExpiresAt: { $lte: now } },
        ],
      },
      {
        $set: {
          syncLockId: lockId,
          syncLockExpiresAt: new Date(now.getTime() + LOCK_TTL_MS),
        },
      },
      { returnDocument: 'after' },
    ).lean<QueueStateDocument | null>();

    if (locked) {
      acquired = true;
      break;
    }

    await delay(LOCK_RETRY_DELAY_MS);
  }

  if (!acquired) {
    throw new AppError(503, 'Queue is busy. Please try again.');
  }

  try {
    return await fn();
  } finally {
    await QueueState.updateOne(
      { doctor: doctor._id, appointmentDate, syncLockId: lockId },
      { $set: { syncLockId: null, syncLockExpiresAt: null } },
    ).catch(() => undefined);
  }
};

const releaseServingEntryIfMatches = async (
  doctor: QueueDoctorActor,
  appointmentDate: string,
  entryId: Types.ObjectId,
): Promise<void> => {
  await QueueState.updateOne(
    {
      doctor: doctor._id,
      appointmentDate,
      servingEntryId: entryId,
    },
    { $set: { servingEntryId: null } },
  );
};

/**
 * Runs inside the per doctor/date lock. It performs three idempotent jobs:
 * 1. Removes entries whose appointments are no longer eligible.
 * 2. Adds missing entries for Confirmed appointments with sequential tokens.
 * 3. Recalculates Waiting / Almost Your Turn statuses.
 */
const syncQueueEntriesInLock = async (
  doctor: QueueDoctorActor,
  appointmentDate: string,
): Promise<{
  state: QueueStateDocument;
  entries: QueueEntryDocument[];
}> => {
  await ensureQueueState(doctor, appointmentDate);

  const eligibleAppointments = await Appointment.find({
    doctor: doctor._id,
    date: appointmentDate,
    status: 'Confirmed',
  })
    .sort({ startTime: 1, createdAt: 1, _id: 1 })
    .lean<AppointmentDocument[]>();

  let entries = await QueueEntry.find({
    doctor: doctor._id,
    appointmentDate,
  })
    .sort({ tokenNumber: 1 })
    .lean<QueueEntryDocument[]>();

  // Keep queue entries aligned with appointment status changes made elsewhere.
  const activeEntries = entries.filter((entry) =>
    isActiveQueueStatus(entry.status),
  );
  if (activeEntries.length > 0) {
    const activeAppointmentIds = activeEntries.map(
      (entry) => entry.appointmentId,
    );
    const relatedAppointments = await Appointment.find({
      _id: { $in: activeAppointmentIds },
    })
      .select({ status: 1 })
      .lean<Array<Pick<AppointmentDocument, '_id' | 'status'>>>();
    const appointmentById = new Map(
      relatedAppointments.map((appointment) => [
        String(appointment._id),
        appointment,
      ]),
    );

    for (const entry of activeEntries) {
      const appointment = appointmentById.get(String(entry.appointmentId));
      const noLongerEligible =
        !appointment ||
        appointment.status === 'AwaitingPayment' ||
        appointment.status === 'Pending' ||
        appointment.status === 'Cancelled';

      if (noLongerEligible) {
        await QueueEntry.updateOne(
          {
            _id: entry._id,
            doctor: doctor._id,
            appointmentDate,
            status: { $in: ACTIVE_QUEUE_STATUSES },
          },
          {
            $set: {
              status: 'Cancelled',
              cancelledAt: new Date(),
              cancelledReason: 'Appointment no longer eligible',
            },
          },
        );
        await releaseServingEntryIfMatches(doctor, appointmentDate, entry._id);
      } else if (appointment.status === 'Completed') {
        await QueueEntry.updateOne(
          {
            _id: entry._id,
            doctor: doctor._id,
            appointmentDate,
            status: { $in: ACTIVE_QUEUE_STATUSES },
          },
          {
            $set: {
              status: 'Completed',
              completedAt: new Date(),
            },
          },
        );
        await releaseServingEntryIfMatches(doctor, appointmentDate, entry._id);
      }
    }

    entries = await QueueEntry.find({
      doctor: doctor._id,
      appointmentDate,
    })
      .sort({ tokenNumber: 1 })
      .lean<QueueEntryDocument[]>();
  }

  let state = await ensureQueueState(doctor, appointmentDate);
  const maxExistingToken = entries.reduce(
    (max, entry) => Math.max(max, entry.tokenNumber),
    0,
  );
  const startingLastToken = Math.max(state.lastTokenNumber, maxExistingToken);
  const plan = planMissingQueueEntries(
    entries.map((entry) => String(entry.appointmentId)),
    eligibleAppointments.map((appointment) => ({
      appointmentId: String(appointment._id),
      patientId: String(appointment.patient),
    })),
    startingLastToken,
  );

  if (plan.length > 0) {
    const appointmentsById = new Map(
      eligibleAppointments.map((appointment) => [
        String(appointment._id),
        appointment,
      ]),
    );
    let nextToken = startingLastToken;

    for (const planned of plan) {
      const appointment = appointmentsById.get(planned.appointmentId);
      if (!appointment) {
        continue;
      }

      for (let attempt = 0; attempt < 3; attempt += 1) {
        try {
          await QueueEntry.create({
            doctor: doctor._id,
            doctorId: appointment.doctorId,
            doctorName: doctor.name,
            appointmentId: appointment._id,
            patient: appointment.patient,
            appointmentDate,
            tokenNumber: nextToken + 1,
            status: 'Waiting',
          });
          nextToken += 1;
          break;
        } catch (error) {
          if (!isDuplicateKeyError(error)) {
            throw error;
          }

          const existingForAppointment = await QueueEntry.findOne({
            appointmentId: appointment._id,
          })
            .select({ tokenNumber: 1 })
            .lean<Pick<QueueEntryDocument, 'tokenNumber'> | null>();

          if (existingForAppointment) {
            nextToken = Math.max(nextToken, existingForAppointment.tokenNumber);
            break;
          }

          const latestEntry = await QueueEntry.findOne({
            doctor: doctor._id,
            appointmentDate,
          })
            .sort({ tokenNumber: -1 })
            .select({ tokenNumber: 1 })
            .lean<Pick<QueueEntryDocument, 'tokenNumber'> | null>();
          nextToken = Math.max(nextToken, latestEntry?.tokenNumber ?? 0);
        }
      }
    }

    if (nextToken !== state.lastTokenNumber) {
      const updatedState = await QueueState.findOneAndUpdate(
        { _id: state._id, lastTokenNumber: { $lt: nextToken } },
        { $set: { lastTokenNumber: nextToken } },
        { returnDocument: 'after' },
      ).lean<QueueStateDocument | null>();

      state = updatedState ?? { ...state, lastTokenNumber: nextToken };
    }
  }

  entries = await QueueEntry.find({
    doctor: doctor._id,
    appointmentDate,
  })
    .sort({ tokenNumber: 1 })
    .lean<QueueEntryDocument[]>();

  const autoUpdates = recalculateAutoStatuses(
    entries.map((entry) => ({
      entryId: String(entry._id),
      tokenNumber: entry.tokenNumber,
      status: entry.status,
    })),
  );

  if (autoUpdates.length > 0) {
    await QueueEntry.bulkWrite(
      autoUpdates.map((update) => ({
        updateOne: {
          filter: {
            _id: new Types.ObjectId(update.entryId),
            doctor: doctor._id,
            appointmentDate,
            status: { $in: [...WAITING_QUEUE_STATUSES] },
          },
          update: { $set: { status: update.status } },
        },
      })),
    );
  }

  entries = await QueueEntry.find({
    doctor: doctor._id,
    appointmentDate,
  })
    .sort({ tokenNumber: 1 })
    .lean<QueueEntryDocument[]>();

  state = await ensureQueueState(doctor, appointmentDate);
  const inConsultation = entries.find(
    (entry) => entry.status === 'In Consultation',
  );
  const desiredServingId = inConsultation ? inConsultation._id : null;
  if (
    String(state.servingEntryId ?? '') !== String(desiredServingId ?? '')
  ) {
    state =
      (await QueueState.findOneAndUpdate(
        { _id: state._id },
        { $set: { servingEntryId: desiredServingId } },
        { returnDocument: 'after' },
      ).lean<QueueStateDocument | null>()) ?? state;
  }

  return { state, entries };
};

const fetchPatientNames = async (
  entries: QueueEntryDocument[],
): Promise<Map<string, string>> => {
  const patientIds = [
    ...new Map(
      entries.map((entry) => [String(entry.patient), entry.patient]),
    ).values(),
  ];

  if (patientIds.length === 0) {
    return new Map();
  }

  const users = await mongoose.connection
    .collection('user')
    .find<PatientUserDocument>(
      { _id: { $in: patientIds } },
      { projection: { _id: 1, name: 1 } },
    )
    .toArray();

  return new Map(
    users.map((user) => [String(user._id), user.name ?? '']),
  );
};

const buildDoctorQueueResponse = async (
  appointmentDate: string,
  state: QueueStateDocument,
  entries: QueueEntryDocument[],
): Promise<DoctorQueueResponse> => {
  const appointmentIds = entries.map((entry) => entry.appointmentId);
  const [appointments, patientNames] = await Promise.all([
    appointmentIds.length > 0
      ? Appointment.find({ _id: { $in: appointmentIds } })
          .select({ startTime: 1, endTime: 1, mode: 1 })
          .lean<
            Array<
              Pick<AppointmentDocument, '_id' | 'startTime' | 'endTime' | 'mode'>
            >
          >()
      : Promise.resolve([]),
    fetchPatientNames(entries),
  ]);

  const appointmentById = new Map(
    appointments.map((appointment) => [
      String(appointment._id),
      appointment,
    ]),
  );

  const views: QueueDoctorPatientView[] = entries.map((entry) => {
    const appointment = appointmentById.get(String(entry.appointmentId));
    return {
      entryId: String(entry._id),
      appointmentId: String(entry.appointmentId),
      tokenNumber: entry.tokenNumber,
      patientName: patientNames.get(String(entry.patient)) ?? '',
      status: entry.status,
      startTime: appointment?.startTime ?? '',
      endTime: appointment?.endTime ?? '',
      mode: appointment?.mode ?? '',
      startedAt: toIso(entry.startedAt),
      completedAt: toIso(entry.completedAt),
      cancelledAt: toIso(entry.cancelledAt),
      cancelledReason: entry.cancelledReason ?? null,
    };
  });

  const currentServing =
    views.find((view) => view.status === 'In Consultation') ?? null;
  const waiting = views
    .filter((view) => isWaitingQueueStatus(view.status))
    .sort((a, b) => a.tokenNumber - b.tokenNumber);
  const completed = views
    .filter((view) => view.status === 'Completed')
    .sort((a, b) => b.tokenNumber - a.tokenNumber);
  const cancelled = views
    .filter((view) => view.status === 'Cancelled')
    .sort((a, b) => b.tokenNumber - a.tokenNumber);

  const lastUpdated = latestDate([
    state.updatedAt,
    ...entries.map((entry) => entry.updatedAt),
  ]);

  return {
    date: appointmentDate,
    isPaused: state.isPaused,
    pausedAt: toIso(state.pausedAt),
    averageConsultationMinutes: state.averageConsultationMinutes,
    currentServing,
    nextPatient: waiting[0] ?? null,
    waiting,
    completed,
    cancelled,
    stats: {
      total: entries.length,
      waiting: waiting.length,
      completed: completed.length,
      cancelled: cancelled.length,
      servingToken: currentServing?.tokenNumber ?? null,
    },
    lastUpdatedAt: (lastUpdated ?? new Date()).toISOString(),
  };
};

const buildPatientQueueItem = (
  entry: QueueEntryDocument,
  queueEntries: QueueEntryDocument[],
  state: QueueStateDocument,
  appointment: AppointmentDocument | undefined,
  doctor: QueueDoctorSummary | null,
): PatientQueueItem => {
  const logicEntries = queueEntries.map((item) => ({
    entryId: String(item._id),
    tokenNumber: item.tokenNumber,
    status: item.status,
  }));
  const target = {
    entryId: String(entry._id),
    tokenNumber: entry.tokenNumber,
    status: entry.status,
  };
  const metrics = calculateQueueMetrics(
    logicEntries,
    target,
    state.averageConsultationMinutes,
  );
  const lastUpdated = latestDate([
    state.updatedAt,
    entry.updatedAt,
    ...queueEntries.map((item) => item.updatedAt),
  ]);

  return {
    entryId: String(entry._id),
    appointmentId: String(entry.appointmentId),
    tokenNumber: entry.tokenNumber,
    currentServingToken: metrics.currentServingToken,
    patientsAhead: metrics.patientsAhead,
    estimatedWaitMinutes: metrics.estimatedWaitMinutes,
    status: entry.status,
    queuePosition: metrics.queuePosition,
    activeQueueLength: metrics.activeQueueLength,
    progressPercent: metrics.progressPercent,
    doctor,
    appointmentDate: entry.appointmentDate,
    startTime: appointment?.startTime ?? '',
    endTime: appointment?.endTime ?? '',
    mode: appointment?.mode ?? '',
    isPaused: state.isPaused,
    averageConsultationMinutes: state.averageConsultationMinutes,
    cancelledReason: entry.cancelledReason ?? null,
    lastUpdatedAt: (lastUpdated ?? new Date()).toISOString(),
  };
};

const toDoctorSummary = (
  doctor: DoctorSummaryDocument | undefined,
): QueueDoctorSummary | null => {
  if (!doctor) {
    return null;
  }
  return {
    _id: String(doctor._id),
    doctorId: doctor.doctorId,
    name: doctor.name,
    specialization: doctor.specialization,
    hospital: doctor.hospital,
    profileImage: doctor.profileImage ?? '',
  };
};

const getPatientQueues = async (
  patientId: Types.ObjectId,
): Promise<PatientQueueListResponse> => {
  const appointments = await Appointment.find({ patient: patientId })
    .sort({ date: 1, startTime: 1 })
    .lean<AppointmentDocument[]>();
  const existingEntries = await QueueEntry.find({ patient: patientId })
    .sort({ appointmentDate: 1, tokenNumber: 1 })
    .lean<QueueEntryDocument[]>();

  const queueTargets = new Map<
    string,
    { doctor: QueueDoctorActor; date: string }
  >();

  const addQueueTarget = (
    doctorObjectId: Types.ObjectId,
    doctorCode: string,
    date: string,
  ) => {
    const key = `${String(doctorObjectId)}:${date}`;
    if (!queueTargets.has(key)) {
      queueTargets.set(key, {
        doctor: { _id: doctorObjectId, doctorId: doctorCode },
        date,
      });
    }
  };

  for (const appointment of appointments) {
    if (isEligibleAppointmentStatus(appointment.status)) {
      addQueueTarget(
        appointment.doctor,
        appointment.doctorId,
        appointment.date,
      );
    }
  }
  for (const entry of existingEntries) {
    addQueueTarget(entry.doctor, entry.doctorId, entry.appointmentDate);
  }

  const targets = [...queueTargets.values()].slice(0, 20);
  for (const target of targets) {
    await withQueueLock(target.doctor, target.date, async () => {
      await syncQueueEntriesInLock(target.doctor, target.date);
    });
  }

  const patientEntries = await QueueEntry.find({ patient: patientId })
    .sort({ appointmentDate: 1, tokenNumber: 1 })
    .lean<QueueEntryDocument[]>();

  if (patientEntries.length === 0) {
    return {
      items: [],
      generatedAt: new Date().toISOString(),
      pollIntervalMs: QUEUE_POLL_INTERVAL_MS,
    };
  }

  const queuePairs = [
    ...new Map(
      patientEntries.map((entry) => [
        `${String(entry.doctor)}:${entry.appointmentDate}`,
        { doctor: entry.doctor, appointmentDate: entry.appointmentDate },
      ]),
    ).values(),
  ];
  const allQueueEntries = await QueueEntry.find({
    $or: queuePairs,
  }).lean<QueueEntryDocument[]>();
  const states = await QueueState.find({
    $or: queuePairs,
  }).lean<QueueStateDocument[]>();
  const appointmentDocuments = await Appointment.find({
    _id: { $in: patientEntries.map((entry) => entry.appointmentId) },
  }).lean<AppointmentDocument[]>();
  const doctorObjectIds = [
    ...new Map(
      patientEntries.map((entry) => [String(entry.doctor), entry.doctor]),
    ).values(),
  ];
  const doctorDocuments = await Doctor.find({
    _id: { $in: doctorObjectIds },
  })
    .select({
      _id: 1,
      doctorId: 1,
      name: 1,
      specialization: 1,
      hospital: 1,
      profileImage: 1,
    })
    .lean<DoctorSummaryDocument[]>();

  const stateByPair = new Map(
    states.map((state) => [
      `${String(state.doctor)}:${state.appointmentDate}`,
      state,
    ]),
  );
  const appointmentsById = new Map(
    appointmentDocuments.map((appointment) => [
      String(appointment._id),
      appointment,
    ]),
  );
  const doctorsById = new Map(
    doctorDocuments.map((doctor) => [String(doctor._id), doctor]),
  );

  const items = patientEntries
    .map((entry) => {
      const pairKey = `${String(entry.doctor)}:${entry.appointmentDate}`;
      const state = stateByPair.get(pairKey);
      if (!state) {
        return null;
      }
      const entriesForQueue = allQueueEntries.filter(
        (item) =>
          String(item.doctor) === String(entry.doctor) &&
          item.appointmentDate === entry.appointmentDate,
      );
      return buildPatientQueueItem(
        entry,
        entriesForQueue,
        state,
        appointmentsById.get(String(entry.appointmentId)),
        toDoctorSummary(doctorsById.get(String(entry.doctor))),
      );
    })
    .filter((item): item is PatientQueueItem => item !== null);

  const priority: Record<QueueStatus, number> = {
    'In Consultation': 0,
    'Almost Your Turn': 1,
    Waiting: 2,
    Completed: 3,
    Cancelled: 4,
  };

  items.sort((a, b) => {
    const byStatus = priority[a.status] - priority[b.status];
    if (byStatus !== 0) {
      return byStatus;
    }
    if (a.status === 'Completed' || a.status === 'Cancelled') {
      return b.appointmentDate.localeCompare(a.appointmentDate);
    }
    const byDate = a.appointmentDate.localeCompare(b.appointmentDate);
    if (byDate !== 0) {
      return byDate;
    }
    return a.startTime.localeCompare(b.startTime);
  });

  return {
    items,
    generatedAt: new Date().toISOString(),
    pollIntervalMs: QUEUE_POLL_INTERVAL_MS,
  };
};

const getPatientQueueForAppointment = async (
  patientId: Types.ObjectId,
  appointmentId: string,
): Promise<PatientQueueItem> => {
  if (!isObjectIdOrHexString(appointmentId)) {
    throw new AppError(400, 'Invalid appointment ID');
  }

  const appointment = await Appointment.findOne({
    _id: appointmentId,
    patient: patientId,
  }).lean<AppointmentDocument | null>();

  if (
    !appointment ||
    !assertPatientOwnsAppointment(appointment.patient, patientId)
  ) {
    throw new AppError(404, 'Appointment not found');
  }

  const existingEntry = await QueueEntry.findOne({
    appointmentId: appointment._id,
    patient: patientId,
  })
    .select({ _id: 1 })
    .lean<Pick<QueueEntryDocument, '_id'> | null>();

  if (!isEligibleAppointmentStatus(appointment.status) && !existingEntry) {
    throw new AppError(
      409,
      'Only confirmed appointments can have an active queue entry',
    );
  }

  const doctorActor: QueueDoctorActor = {
    _id: appointment.doctor,
    doctorId: appointment.doctorId,
  };

  const { state, entries } = await withQueueLock(
    doctorActor,
    appointment.date,
    async () => syncQueueEntriesInLock(doctorActor, appointment.date),
  );

  const entry = entries.find(
    (item) =>
      String(item.appointmentId) === String(appointment._id) &&
      String(item.patient) === String(patientId),
  );

  if (!entry) {
    throw new AppError(409, 'Queue entry is not available for this appointment');
  }

  const doctorDocument = await Doctor.findById(appointment.doctor)
    .select({
      _id: 1,
      doctorId: 1,
      name: 1,
      specialization: 1,
      hospital: 1,
      profileImage: 1,
    })
    .lean<DoctorSummaryDocument | null>();

  return buildPatientQueueItem(
    entry,
    entries,
    state,
    appointment,
    toDoctorSummary(doctorDocument ?? undefined),
  );
};

const getDoctorQueue = async (
  doctor: QueueDoctorActor,
  appointmentDate: string,
): Promise<DoctorQueueResponse> => {
  return withQueueLock(doctor, appointmentDate, async () => {
    const { state, entries } = await syncQueueEntriesInLock(
      doctor,
      appointmentDate,
    );
    return buildDoctorQueueResponse(appointmentDate, state, entries);
  });
};

const runDoctorQueueAction = async (
  doctor: QueueDoctorActor,
  entryId: string,
  action: (appointmentDate: string, entryId: string) => Promise<void>,
): Promise<DoctorQueueResponse> => {
  if (!isObjectIdOrHexString(entryId)) {
    throw new AppError(400, 'Invalid queue entry ID');
  }

  const initialEntry = await QueueEntry.findOne({
    _id: entryId,
    doctor: doctor._id,
  })
    .select({ appointmentDate: 1, doctor: 1 })
    .lean<Pick<QueueEntryDocument, '_id' | 'appointmentDate' | 'doctor'> | null>();

  if (
    !initialEntry ||
    !assertDoctorOwnsQueueEntry(initialEntry.doctor, doctor._id)
  ) {
    throw new AppError(404, 'Queue entry not found');
  }

  const appointmentDate = initialEntry.appointmentDate;

  return withQueueLock(doctor, appointmentDate, async () => {
    await syncQueueEntriesInLock(doctor, appointmentDate);
    await action(appointmentDate, entryId);
    const { state, entries } = await syncQueueEntriesInLock(
      doctor,
      appointmentDate,
    );
    return buildDoctorQueueResponse(appointmentDate, state, entries);
  });
};

const startConsultation = async (
  doctor: QueueDoctorActor,
  entryId: string,
): Promise<DoctorQueueResponse> => {
  return runDoctorQueueAction(doctor, entryId, async (appointmentDate, id) => {
    const entry = await QueueEntry.findOne({
      _id: id,
      doctor: doctor._id,
      appointmentDate,
    }).lean<QueueEntryDocument | null>();

    if (!entry || !assertDoctorOwnsQueueEntry(entry.doctor, doctor._id)) {
      throw new AppError(404, 'Queue entry not found');
    }

    if (!canPerformQueueAction(entry.status, 'start')) {
      throw new AppError(
        409,
        `Cannot start consultation for a patient with status ${entry.status}`,
      );
    }

    const state = await QueueState.findOne({
      doctor: doctor._id,
      appointmentDate,
    }).lean<QueueStateDocument | null>();

    if (!state) {
      throw new AppError(500, 'Queue state is unavailable');
    }

    if (state.isPaused) {
      throw new AppError(
        409,
        'Queue is paused. Resume the queue before starting a consultation.',
      );
    }

    const anotherServing = await QueueEntry.findOne({
      doctor: doctor._id,
      appointmentDate,
      status: 'In Consultation',
      _id: { $ne: entry._id },
    })
      .select({ _id: 1 })
      .lean<Pick<QueueEntryDocument, '_id'> | null>();

    if (anotherServing) {
      throw new AppError(
        409,
        'Another patient is already in consultation for this queue',
      );
    }

    const claimedState = await QueueState.findOneAndUpdate(
      {
        doctor: doctor._id,
        appointmentDate,
        $or: [
          { servingEntryId: null },
          { servingEntryId: { $exists: false } },
        ],
      },
      { $set: { servingEntryId: entry._id } },
      { returnDocument: 'after' },
    ).lean<QueueStateDocument | null>();

    if (!claimedState) {
      throw new AppError(
        409,
        'Another patient is already in consultation for this queue',
      );
    }

    try {
      const updated = await QueueEntry.findOneAndUpdate(
        {
          _id: entry._id,
          doctor: doctor._id,
          appointmentDate,
          status: { $in: [...WAITING_QUEUE_STATUSES] },
        },
        {
          $set: {
            status: 'In Consultation',
            startedAt: new Date(),
          },
        },
        { returnDocument: 'after' },
      );

      if (!updated) {
        throw new AppError(
          409,
          'Queue status changed concurrently. Please refresh and try again.',
        );
      }
    } catch (error) {
      await releaseServingEntryIfMatches(doctor, appointmentDate, entry._id);
      if (isDuplicateKeyError(error)) {
        throw new AppError(
          409,
          'Another patient is already in consultation for this queue',
        );
      }
      throw error;
    }

    await Appointment.updateOne(
      {
        _id: entry.appointmentId,
        doctor: doctor._id,
        status: 'Confirmed',
      },
      { $set: { status: 'In-Progress' } },
    );
  });
};

const completeConsultation = async (
  doctor: QueueDoctorActor,
  entryId: string,
): Promise<DoctorQueueResponse> => {
  return runDoctorQueueAction(doctor, entryId, async (appointmentDate, id) => {
    const entry = await QueueEntry.findOne({
      _id: id,
      doctor: doctor._id,
      appointmentDate,
    }).lean<QueueEntryDocument | null>();

    if (!entry || !assertDoctorOwnsQueueEntry(entry.doctor, doctor._id)) {
      throw new AppError(404, 'Queue entry not found');
    }

    if (!canPerformQueueAction(entry.status, 'complete')) {
      throw new AppError(
        409,
        `Cannot complete consultation for a patient with status ${entry.status}`,
      );
    }

    const updated = await QueueEntry.findOneAndUpdate(
      {
        _id: entry._id,
        doctor: doctor._id,
        appointmentDate,
        status: 'In Consultation',
      },
      {
        $set: {
          status: 'Completed',
          completedAt: new Date(),
        },
      },
      { returnDocument: 'after' },
    );

    if (!updated) {
      throw new AppError(
        409,
        'Queue status changed concurrently. Please refresh and try again.',
      );
    }

    await releaseServingEntryIfMatches(doctor, appointmentDate, entry._id);

    await Appointment.updateOne(
      {
        _id: entry.appointmentId,
        doctor: doctor._id,
        status: { $in: ['Confirmed', 'In-Progress'] },
      },
      { $set: { status: 'Completed' } },
    );
  });
};

const skipPatient = async (
  doctor: QueueDoctorActor,
  entryId: string,
): Promise<DoctorQueueResponse> => {
  return runDoctorQueueAction(doctor, entryId, async (appointmentDate, id) => {
    const entry = await QueueEntry.findOne({
      _id: id,
      doctor: doctor._id,
      appointmentDate,
    }).lean<QueueEntryDocument | null>();

    if (!entry || !assertDoctorOwnsQueueEntry(entry.doctor, doctor._id)) {
      throw new AppError(404, 'Queue entry not found');
    }

    if (!canPerformQueueAction(entry.status, 'skip')) {
      throw new AppError(
        409,
        `Cannot skip a patient with status ${entry.status}`,
      );
    }

    const updated = await QueueEntry.findOneAndUpdate(
      {
        _id: entry._id,
        doctor: doctor._id,
        appointmentDate,
        status: entry.status,
      },
      {
        $set: {
          status: 'Cancelled',
          cancelledAt: new Date(),
          cancelledReason: 'Skipped',
        },
      },
      { returnDocument: 'after' },
    );

    if (!updated) {
      throw new AppError(
        409,
        'Queue status changed concurrently. Please refresh and try again.',
      );
    }

    await releaseServingEntryIfMatches(doctor, appointmentDate, entry._id);

    await Appointment.updateOne(
      {
        _id: entry.appointmentId,
        doctor: doctor._id,
        status: { $in: ['Confirmed', 'In-Progress'] },
      },
      { $set: { status: 'Cancelled', cancelledAt: new Date() } },
    );
  });
};

const setQueuePaused = async (
  doctor: QueueDoctorActor,
  appointmentDate: string,
  isPaused: boolean,
): Promise<DoctorQueueResponse> => {
  return withQueueLock(doctor, appointmentDate, async () => {
    await syncQueueEntriesInLock(doctor, appointmentDate);
    await QueueState.updateOne(
      {
        doctor: doctor._id,
        appointmentDate,
      },
      {
        $set: {
          isPaused,
          pausedAt: isPaused ? new Date() : null,
        },
      },
    );
    const { state, entries } = await syncQueueEntriesInLock(
      doctor,
      appointmentDate,
    );
    return buildDoctorQueueResponse(appointmentDate, state, entries);
  });
};

const updateAverageConsultationMinutes = async (
  doctor: QueueDoctorActor,
  appointmentDate: string,
  averageConsultationMinutes: number,
): Promise<DoctorQueueResponse> => {
  return withQueueLock(doctor, appointmentDate, async () => {
    await syncQueueEntriesInLock(doctor, appointmentDate);
    await QueueState.updateOne(
      {
        doctor: doctor._id,
        appointmentDate,
      },
      { $set: { averageConsultationMinutes } },
    );
    const { state, entries } = await syncQueueEntriesInLock(
      doctor,
      appointmentDate,
    );
    return buildDoctorQueueResponse(appointmentDate, state, entries);
  });
};

export const queueService = {
  getPatientQueues,
  getPatientQueueForAppointment,
  getDoctorQueue,
  startConsultation,
  completeConsultation,
  skipPatient,
  pauseQueue: (doctor: QueueDoctorActor, appointmentDate: string) =>
    setQueuePaused(doctor, appointmentDate, true),
  resumeQueue: (doctor: QueueDoctorActor, appointmentDate: string) =>
    setQueuePaused(doctor, appointmentDate, false),
  updateAverageConsultationMinutes,
};
