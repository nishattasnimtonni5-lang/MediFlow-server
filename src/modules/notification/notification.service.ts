import mongoose, { Types } from 'mongoose';
import { Appointment } from '../appointment/appointment.model.js';
import { Doctor } from '../doctor/doctor.model.js';
import { QueueEntry } from '../hospital-queue/queue.model.js';
import type {
  NotificationFeed,
  NotificationItem,
  NotificationKind,
} from './notification.interface.js';
import { NotificationRead } from './notification.model.js';

interface NotificationUser {
  _id: Types.ObjectId;
  role: string;
}

interface AppointmentDocument {
  _id: Types.ObjectId;
  patient: Types.ObjectId;
  doctor: Types.ObjectId;
  doctorId: string;
  date: string;
  startTime: string;
  endTime: string;
  mode: string;
  status: string;
  createdAt?: Date;
  updatedAt?: Date;
}

interface QueueEntryDocument {
  _id: Types.ObjectId;
  doctor: Types.ObjectId;
  doctorId: string;
  doctorName?: string;
  appointmentId: Types.ObjectId;
  patient: Types.ObjectId;
  appointmentDate: string;
  tokenNumber: number;
  status: string;
  createdAt?: Date;
  updatedAt?: Date;
}

interface DoctorSummaryDocument {
  _id: Types.ObjectId;
  name?: string;
  specialization?: string;
  createdAt?: Date;
}

interface UserSummaryDocument {
  _id: Types.ObjectId;
  name?: string;
}

const RECENT_DAYS = 7;
const DAY_MS = 24 * 60 * 60 * 1000;
const DEFAULT_UNREAD_WINDOW_MS = DAY_MS;
const MAX_NOTIFICATIONS = 20;
const ACTIVE_QUEUE_STATUSES = [
  'Waiting',
  'Almost Your Turn',
  'In Consultation',
] as const;
const PATIENT_ACTIVE_APPOINTMENT_STATUSES = [
  'AwaitingPayment',
  'Confirmed',
  'In-Progress',
] as const;

const recentCutoff = (): Date => new Date(Date.now() - RECENT_DAYS * DAY_MS);

const toIso = (value?: Date | string | null): string => {
  if (!value) {
    return new Date(0).toISOString();
  }
  const date = value instanceof Date ? value : new Date(value);
  return Number.isFinite(date.getTime())
    ? date.toISOString()
    : new Date(0).toISOString();
};

const toTime = (value?: Date | string | null): number =>
  new Date(toIso(value)).getTime();

const formatWhen = (date: string, startTime: string): string =>
  `${date} at ${startTime}`;

const getDoctorNames = async (
  doctorIds: Types.ObjectId[],
): Promise<Map<string, string>> => {
  if (doctorIds.length === 0) {
    return new Map();
  }

  const doctors = await Doctor.find({ _id: { $in: doctorIds } })
    .select({ name: 1 })
    .lean<Array<Pick<DoctorSummaryDocument, '_id' | 'name'>>>();

  return new Map(
    doctors.map((doctor) => [
      String(doctor._id),
      doctor.name?.trim() || 'your doctor',
    ]),
  );
};

const getUserNames = async (
  userIds: Types.ObjectId[],
): Promise<Map<string, string>> => {
  if (userIds.length === 0) {
    return new Map();
  }

  const users = (await mongoose.connection
    .collection('user')
    .find({ _id: { $in: userIds } }, { projection: { name: 1 } })
    .toArray()) as unknown as UserSummaryDocument[];

  return new Map(
    users.map((user) => [
      String(user._id),
      user.name?.trim() || 'A patient',
    ]),
  );
};

const createItem = ({
  id,
  kind,
  title,
  message,
  href,
  createdAt,
}: Omit<NotificationItem, 'read'> & { read?: boolean }): NotificationItem => ({
  id,
  kind,
  title,
  message,
  href,
  createdAt,
  read: false,
});

const patientAppointmentItems = (
  appointments: AppointmentDocument[],
  doctorNames: Map<string, string>,
): NotificationItem[] => {
  const items: NotificationItem[] = [];

  for (const appointment of appointments) {
    const doctorName =
      doctorNames.get(String(appointment.doctor)) || 'your doctor';
    const when = formatWhen(appointment.date, appointment.startTime);
    const createdAt = toIso(appointment.updatedAt ?? appointment.createdAt);
    const id = `appointment:${String(appointment._id)}:${appointment.status}`;

    switch (appointment.status) {
      case 'AwaitingPayment':
        items.push(
          createItem({
            id,
            kind: 'appointment',
            title: 'Payment pending',
            message: `Your appointment with ${doctorName} on ${when} is waiting for payment.`,
            href: '/dashboard/patient/appointments',
            createdAt,
          }),
        );
        break;
      case 'Confirmed':
        items.push(
          createItem({
            id,
            kind: 'appointment',
            title: 'Appointment confirmed',
            message: `${doctorName} confirmed your appointment for ${when}.`,
            href: '/dashboard/patient/appointments',
            createdAt,
          }),
        );
        break;
      case 'In-Progress':
        items.push(
          createItem({
            id,
            kind: 'appointment',
            title: 'Consultation in progress',
            message: `${doctorName} has started your consultation.`,
            href: '/dashboard/patient/queue',
            createdAt,
          }),
        );
        break;
      case 'Completed':
        items.push(
          createItem({
            id,
            kind: 'appointment',
            title: 'Consultation completed',
            message: `Your consultation with ${doctorName} is complete.`,
            href: '/dashboard/patient/appointments',
            createdAt,
          }),
        );
        break;
      case 'Cancelled':
        items.push(
          createItem({
            id,
            kind: 'appointment',
            title: 'Appointment cancelled',
            message: `Your appointment with ${doctorName} on ${when} was cancelled.`,
            href: '/dashboard/patient/appointments',
            createdAt,
          }),
        );
        break;
      default:
        break;
    }
  }

  return items;
};

const patientQueueItems = (
  entries: QueueEntryDocument[],
  doctorNames: Map<string, string>,
): NotificationItem[] => {
  const items: NotificationItem[] = [];

  for (const entry of entries) {
    const doctorName =
      entry.doctorName?.trim() ||
      doctorNames.get(String(entry.doctor)) ||
      'your doctor';
    const createdAt = toIso(entry.updatedAt ?? entry.createdAt);
    const id = `queue:${String(entry._id)}:${entry.status}`;

    if (entry.status === 'Waiting') {
      items.push(
        createItem({
          id,
          kind: 'queue',
          title: `Your serial number is #${entry.tokenNumber}`,
          message: `You are #${entry.tokenNumber} in ${doctorName}'s queue for ${entry.appointmentDate}.`,
          href: '/dashboard/patient/queue',
          createdAt,
        }),
      );
    } else if (entry.status === 'Almost Your Turn') {
      items.push(
        createItem({
          id,
          kind: 'queue',
          title: 'Almost your turn',
          message: `Serial #${entry.tokenNumber} — please be ready for ${doctorName}.`,
          href: '/dashboard/patient/queue',
          createdAt,
        }),
      );
    } else if (entry.status === 'In Consultation') {
      items.push(
        createItem({
          id,
          kind: 'queue',
          title: 'Consultation started',
          message: `Serial #${entry.tokenNumber} — ${doctorName} has started your consultation.`,
          href: '/dashboard/patient/queue',
          createdAt,
        }),
      );
    }
  }

  return items;
};

const doctorAppointmentItems = (
  appointments: AppointmentDocument[],
  patientNames: Map<string, string>,
): NotificationItem[] => {
  const items: NotificationItem[] = [];

  for (const appointment of appointments) {
    const patientName =
      patientNames.get(String(appointment.patient)) || 'A patient';
    const when = formatWhen(appointment.date, appointment.startTime);
    const createdAt = toIso(appointment.updatedAt ?? appointment.createdAt);
    const id = `doctor-appointment:${String(appointment._id)}:${appointment.status}`;

    switch (appointment.status) {
      case 'AwaitingPayment':
        items.push(
          createItem({
            id,
            kind: 'appointment',
            title: 'New appointment request',
            message: `${patientName} started booking ${when}. Payment is pending.`,
            href: '/dashboard/operator/patients',
            createdAt,
          }),
        );
        break;
      case 'Confirmed':
        items.push(
          createItem({
            id,
            kind: 'appointment',
            title: 'New confirmed appointment',
            message: `${patientName} booked ${when} (${appointment.mode}).`,
            href: '/dashboard/operator/queue',
            createdAt,
          }),
        );
        break;
      case 'In-Progress':
        items.push(
          createItem({
            id,
            kind: 'appointment',
            title: 'Consultation in progress',
            message: `You are currently seeing ${patientName}.`,
            href: '/dashboard/operator/queue',
            createdAt,
          }),
        );
        break;
      case 'Cancelled':
        items.push(
          createItem({
            id,
            kind: 'appointment',
            title: 'Appointment cancelled',
            message: `${patientName} cancelled the appointment on ${when}.`,
            href: '/dashboard/operator/patients',
            createdAt,
          }),
        );
        break;
      default:
        break;
    }
  }

  return items;
};

const adminItems = async (): Promise<NotificationItem[]> => {
  const items: NotificationItem[] = [];

  const appointments = await Appointment.find({
    updatedAt: { $gte: recentCutoff() },
  })
    .sort({ updatedAt: -1 })
    .limit(10)
    .lean<AppointmentDocument[]>();

  for (const appointment of appointments) {
    items.push(
      createItem({
        id: `admin-appointment:${String(appointment._id)}:${appointment.status}`,
        kind: 'appointment',
        title: 'Appointment activity',
        message: `An appointment on ${formatWhen(appointment.date, appointment.startTime)} is now ${appointment.status}.`,
        href: '/dashboard/admin/appointments',
        createdAt: toIso(appointment.updatedAt ?? appointment.createdAt),
      }),
    );
  }

  const pendingDoctors = await Doctor.find({
    isVerified: false,
    isSuspended: { $ne: true },
  })
    .sort({ createdAt: -1 })
    .limit(10)
    .lean<DoctorSummaryDocument[]>();

  for (const doctor of pendingDoctors) {
    items.push(
      createItem({
        id: `admin-doctor:${String(doctor._id)}`,
        kind: 'verification',
        title: 'Doctor verification pending',
        message: `${doctor.name || 'A doctor'}${doctor.specialization ? ` (${doctor.specialization})` : ''} is waiting for verification.`,
        href: '/dashboard/admin/verification',
        createdAt: toIso(doctor.createdAt),
      }),
    );
  }

  return items;
};

const collectItems = async (
  user: NotificationUser,
): Promise<NotificationItem[]> => {
  if (user.role === 'patient') {
    const [appointments, queueEntries] = await Promise.all([
      Appointment.find({
        patient: user._id,
        $or: [
          { updatedAt: { $gte: recentCutoff() } },
          { status: { $in: PATIENT_ACTIVE_APPOINTMENT_STATUSES } },
        ],
      })
        .sort({ updatedAt: -1 })
        .limit(15)
        .lean<AppointmentDocument[]>(),
      QueueEntry.find({
        patient: user._id,
        status: { $in: ACTIVE_QUEUE_STATUSES },
      })
        .sort({ updatedAt: -1 })
        .limit(10)
        .lean<QueueEntryDocument[]>(),
    ]);

    const doctorIds = [
      ...new Map(
        [...appointments, ...queueEntries].map((item) => [
          String(item.doctor),
          item.doctor,
        ]),
      ).values(),
    ];
    const doctorNames = await getDoctorNames(doctorIds);

    return [
      ...patientAppointmentItems(appointments, doctorNames),
      ...patientQueueItems(queueEntries, doctorNames),
    ];
  }

  if (user.role === 'doctor') {
    const doctor = await Doctor.findOne({ userId: String(user._id) })
      .select({ _id: 1, name: 1 })
      .lean<Pick<DoctorSummaryDocument, '_id' | 'name'> | null>();

    if (!doctor) {
      return [];
    }

    const appointments = await Appointment.find({
      doctor: doctor._id,
      $or: [
        { updatedAt: { $gte: recentCutoff() } },
        { status: { $in: PATIENT_ACTIVE_APPOINTMENT_STATUSES } },
      ],
    })
      .sort({ updatedAt: -1 })
      .limit(20)
      .lean<AppointmentDocument[]>();

    const patientNames = await getUserNames([
      ...new Map(
        appointments.map((appointment) => [
          String(appointment.patient),
          appointment.patient,
        ]),
      ).values(),
    ]);

    return doctorAppointmentItems(appointments, patientNames);
  }

  if (user.role === 'admin') {
    return adminItems();
  }

  return [];
};

export const getNotificationsForUser = async (
  user: NotificationUser,
): Promise<NotificationFeed> => {
  const [items, readState] = await Promise.all([
    collectItems(user),
    NotificationRead.findOne({ user: user._id })
      .select({ lastReadAt: 1 })
      .lean<{ lastReadAt?: Date } | null>(),
  ]);

  const lastReadAt = readState?.lastReadAt
    ? new Date(readState.lastReadAt).getTime()
    : Date.now() - DEFAULT_UNREAD_WINDOW_MS;

  const sorted = [...items].sort(
    (a, b) => toTime(b.createdAt) - toTime(a.createdAt),
  );

  const unreadCount = sorted.filter(
    (item) => toTime(item.createdAt) > lastReadAt,
  ).length;

  return {
    items: sorted.slice(0, MAX_NOTIFICATIONS).map((item) => ({
      ...item,
      read: toTime(item.createdAt) <= lastReadAt,
    })),
    unreadCount,
    generatedAt: new Date().toISOString(),
  };
};

export const markNotificationsRead = async (
  userId: Types.ObjectId,
): Promise<void> => {
  await NotificationRead.findOneAndUpdate(
    { user: userId },
    { $set: { lastReadAt: new Date() } },
    { upsert: true, setDefaultsOnInsert: true },
  );
};

export type { NotificationKind };
