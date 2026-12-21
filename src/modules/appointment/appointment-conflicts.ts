import type { ClientSession, Types } from 'mongoose';
import { Appointment } from './appointment.model.js';
import type { AppointmentStatus } from './appointment.interface.js';

/**
 * Appointment states that still occupy a doctor/date/time range. Completed and
 * Cancelled appointments do not block new bookings or slot changes.
 */
export const ACTIVE_BOOKING_STATUSES = [
  'AwaitingPayment',
  'Pending',
  'Confirmed',
  'In-Progress',
] as const satisfies readonly AppointmentStatus[];

export interface AppointmentOverlapQuery {
  doctor: Types.ObjectId;
  date: string;
  startTime: string;
  endTime: string;
}

export interface FindAppointmentOverlapOptions extends AppointmentOverlapQuery {
  excludeAppointmentId?: Types.ObjectId;
  statuses?: readonly AppointmentStatus[];
  session?: ClientSession;
}

export interface OverlappingAppointment {
  _id: Types.ObjectId;
  patient: Types.ObjectId;
  doctor: Types.ObjectId;
  slot?: Types.ObjectId | null;
  date: string;
  startTime: string;
  endTime: string;
  status: AppointmentStatus;
}

const buildOverlapFilter = ({
  doctor,
  date,
  startTime,
  endTime,
  excludeAppointmentId,
  statuses = ACTIVE_BOOKING_STATUSES,
}: FindAppointmentOverlapOptions): Record<string, unknown> => {
  return {
    doctor,
    date,
    status: { $in: statuses },
    startTime: { $lt: endTime },
    endTime: { $gt: startTime },
    ...(excludeAppointmentId ? { _id: { $ne: excludeAppointmentId } } : {}),
  };
};

const OVERLAP_PROJECTION = {
  _id: 1,
  patient: 1,
  doctor: 1,
  slot: 1,
  date: 1,
  startTime: 1,
  endTime: 1,
  status: 1,
} as const;

export const findOverlappingAppointment = async (
  options: FindAppointmentOverlapOptions,
): Promise<OverlappingAppointment | null> => {
  return Appointment.findOne(buildOverlapFilter(options))
    .select(OVERLAP_PROJECTION)
    .session(options.session ?? null)
    .lean<OverlappingAppointment>();
};

export const findOverlappingAppointments = async (
  options: FindAppointmentOverlapOptions,
): Promise<OverlappingAppointment[]> => {
  return Appointment.find(buildOverlapFilter(options))
    .select(OVERLAP_PROJECTION)
    .session(options.session ?? null)
    .lean<OverlappingAppointment[]>();
};
