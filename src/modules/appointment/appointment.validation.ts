import { isObjectIdOrHexString } from 'mongoose';
import {
  APPOINTMENT_STATUSES,
  type AppointmentAttendanceMark,
  type AppointmentStatus,
} from './appointment.interface.js';

export const isValidAppointmentId = (value: unknown): value is string => {
  return typeof value === 'string' && isObjectIdOrHexString(value);
};

export const isValidAppointmentDate = (value: unknown): value is string => {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return false;
  }

  const [year, month, day] = value.split('-').map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));

  return (
    date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day
  );
};

export const isValidAppointmentStatus = (
  value: unknown,
): value is AppointmentStatus => {
  return (
    typeof value === 'string' &&
    (APPOINTMENT_STATUSES as readonly string[]).includes(value)
  );
};

export const isValidAttendanceMark = (
  value: unknown,
): value is AppointmentAttendanceMark => {
  return value === 'Present' || value === 'Absent';
};
