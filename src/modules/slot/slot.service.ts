import type { Types } from 'mongoose';
import { isObjectIdOrHexString } from 'mongoose';
import AppError from '../../errors/AppError.js';
import { findOverlappingAppointment } from '../appointment/appointment-conflicts.js';
import { Appointment } from '../appointment/appointment.model.js';
import type { IDoctor } from '../doctor/doctor.interface.js';
import type {
  ISlot,
  SlotPayload,
  SlotUpdatePayload,
} from './slot.interface.js';
import { withSlotLocks } from './slot-lock.js';
import { Slot } from './slot.model.js';
import { timeToMinutes } from './slot.validation.js';

type DoctorReference = Pick<IDoctor, 'doctorId'> & { _id: Types.ObjectId };

const MAX_UPDATE_ATTEMPTS = 3;

const isDuplicateKeyError = (error: unknown): boolean => {
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    (error as { code?: unknown }).code === 11000
  );
};

const assertNoOverlap = async (
  doctor: Types.ObjectId,
  date: string,
  startTime: string,
  endTime: string,
  excludeSlotId?: Types.ObjectId,
): Promise<void> => {
  const conflict = await Slot.findOne({
    doctor,
    date,
    startTime: { $lt: endTime },
    endTime: { $gt: startTime },
    ...(excludeSlotId ? { _id: { $ne: excludeSlotId } } : {}),
  })
    .select({ startTime: 1, endTime: 1 })
    .lean<{ startTime: string; endTime: string }>();

  if (!conflict) {
    return;
  }

  if (conflict.startTime === startTime && conflict.endTime === endTime) {
    throw new AppError(
      409,
      'A slot already exists for this doctor at the same date and time',
    );
  }

  throw new AppError(
    409,
    `Slot overlaps with an existing slot (${conflict.startTime}-${conflict.endTime})`,
  );
};

const assertNoAppointmentConflict = async (
  doctor: Types.ObjectId,
  date: string,
  startTime: string,
  endTime: string,
): Promise<void> => {
  const conflict = await findOverlappingAppointment({
    doctor,
    date,
    startTime,
    endTime,
  });

  if (conflict) {
    throw new AppError(
      409,
      'This slot overlaps an existing appointment for this doctor. Please choose another time.',
    );
  }
};

const assertSlotHasNoLinkedAppointment = async (
  slotId: Types.ObjectId,
  action: 'update' | 'delete',
): Promise<void> => {
  // Fallback bookings historically stored `slot` as a hex string, while the
  // care server stores it as an ObjectId. Match both forms so schedule changes
  // cannot bypass the link check.
  const linkedAppointment = await Appointment.collection.findOne({
    $or: [{ slot: slotId }, { slot: slotId.toHexString() }],
    status: { $ne: 'Cancelled' },
  });

  if (linkedAppointment) {
    throw new AppError(
      409,
      action === 'update'
        ? 'This slot is linked to an appointment and its schedule cannot be changed.'
        : 'This slot is linked to an appointment and cannot be deleted.',
    );
  }
};

const assertValidTimeRange = (startTime: string, endTime: string): void => {
  if (timeToMinutes(endTime) <= timeToMinutes(startTime)) {
    throw new AppError(400, 'endTime must be after startTime');
  }
};

const getSlotsByDoctor = async (
  doctor: Types.ObjectId,
  date?: string,
): Promise<ISlot[]> => {
  const filter: { doctor: Types.ObjectId; date?: string } = { doctor };

  if (date) {
    filter.date = date;
  }

  return Slot.find(filter)
    .sort({ date: 1, startTime: 1 })
    .lean<ISlot[]>();
};

const getSlotByIdForDoctor = async (
  slotId: string,
  doctor: Types.ObjectId,
): Promise<ISlot> => {
  if (!isObjectIdOrHexString(slotId)) {
    throw new AppError(400, 'Invalid slot ID');
  }

  const slot = await Slot.findOne({
    _id: slotId,
    doctor,
  }).lean<ISlot>();

  if (!slot) {
    throw new AppError(404, 'Slot not found');
  }

  return slot;
};

const createSlot = async (
  doctor: DoctorReference,
  payload: SlotPayload,
): Promise<ISlot> => {
  assertValidTimeRange(payload.startTime, payload.endTime);

  return withSlotLocks(doctor._id, [payload.date], async () => {
    await assertNoOverlap(
      doctor._id,
      payload.date,
      payload.startTime,
      payload.endTime,
    );
    await assertNoAppointmentConflict(
      doctor._id,
      payload.date,
      payload.startTime,
      payload.endTime,
    );

    try {
      const slot = await Slot.create({
        doctor: doctor._id,
        doctorId: doctor.doctorId,
        ...payload,
      });
      return slot.toObject();
    } catch (error) {
      if (isDuplicateKeyError(error)) {
        throw new AppError(
          409,
          'A slot already exists for this doctor at the same date and start time',
        );
      }
      throw error;
    }
  });
};

const updateSlotForDoctor = async (
  slotId: string,
  doctor: Types.ObjectId,
  updates: SlotUpdatePayload,
): Promise<ISlot> => {
  if (!isObjectIdOrHexString(slotId)) {
    throw new AppError(400, 'Invalid slot ID');
  }

  for (let attempt = 0; attempt < MAX_UPDATE_ATTEMPTS; attempt++) {
    const current = await Slot.findOne({
      _id: slotId,
      doctor,
    })
      .select({ date: 1 })
      .lean<{ date: string }>();

    if (!current) {
      throw new AppError(404, 'Slot not found');
    }

    const lockDates = [current.date];
    if (updates.date !== undefined) {
      lockDates.push(updates.date);
    }

    const outcome = await withSlotLocks(doctor, lockDates, async () => {
      const slot = await Slot.findOne({
        _id: slotId,
        doctor,
      });

      if (!slot) {
        throw new AppError(404, 'Slot not found');
      }

      if (!lockDates.includes(slot.date)) {
        return { retry: true as const };
      }

      const scheduleChanged =
        updates.date !== undefined ||
        updates.startTime !== undefined ||
        updates.endTime !== undefined;

      if (scheduleChanged) {
        await assertSlotHasNoLinkedAppointment(slot._id, 'update');

        const nextDate = updates.date ?? slot.date;
        const nextStartTime = updates.startTime ?? slot.startTime;
        const nextEndTime = updates.endTime ?? slot.endTime;

        assertValidTimeRange(nextStartTime, nextEndTime);
        await assertNoOverlap(
          doctor,
          nextDate,
          nextStartTime,
          nextEndTime,
          slot._id,
        );
        await assertNoAppointmentConflict(
          doctor,
          nextDate,
          nextStartTime,
          nextEndTime,
        );
      }

      if (updates.date !== undefined) slot.date = updates.date;
      if (updates.startTime !== undefined) slot.startTime = updates.startTime;
      if (updates.endTime !== undefined) slot.endTime = updates.endTime;
      if (updates.consultationFee !== undefined) {
        slot.consultationFee = updates.consultationFee;
      }
      if (updates.mode !== undefined) slot.mode = updates.mode;

      try {
        await slot.save();
        return { retry: false as const, slot: slot.toObject() };
      } catch (error) {
        if (isDuplicateKeyError(error)) {
          throw new AppError(
            409,
            'A slot already exists for this doctor at the same date and start time',
          );
        }
        throw error;
      }
    });

    if (!outcome.retry) {
      return outcome.slot;
    }
  }

  throw new AppError(409, 'Slot was updated concurrently. Please try again');
};

const deleteSlotForDoctor = async (
  slotId: string,
  doctor: Types.ObjectId,
): Promise<ISlot> => {
  if (!isObjectIdOrHexString(slotId)) {
    throw new AppError(400, 'Invalid slot ID');
  }

  const current = await Slot.findOne({
    _id: slotId,
    doctor,
  })
    .select({ date: 1 })
    .lean<{ date: string }>();

  if (!current) {
    throw new AppError(404, 'Slot not found');
  }

  return withSlotLocks(doctor, [current.date], async () => {
    const slot = await Slot.findOne({
      _id: slotId,
      doctor,
    });

    if (!slot) {
      throw new AppError(404, 'Slot not found');
    }

    await assertSlotHasNoLinkedAppointment(slot._id, 'delete');
    await assertNoAppointmentConflict(
      doctor,
      slot.date,
      slot.startTime,
      slot.endTime,
    );

    await slot.deleteOne();
    return slot.toObject();
  });
};

export const slotService = {
  getSlotsByDoctor,
  getSlotByIdForDoctor,
  createSlot,
  updateSlotForDoctor,
  deleteSlotForDoctor,
};
