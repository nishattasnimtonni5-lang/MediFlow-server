import { isObjectIdOrHexString } from 'mongoose';

export const PRESCRIPTION_TEXT_LIMITS = {
  diagnosis: 2000,
  advice: 2000,
  medicineName: 200,
  dosage: 100,
  frequency: 100,
  duration: 100,
  instructions: 1000,
} as const;

export type PrescriptionTextField = keyof typeof PRESCRIPTION_TEXT_LIMITS;

export const PRESCRIPTION_MAX_MEDICINES = 20;

export const isValidPrescriptionAppointmentId = (
  value: unknown,
): value is string => {
  return typeof value === 'string' && isObjectIdOrHexString(value);
};

export const isValidPrescriptionText = (
  value: unknown,
  maxLength: number,
): value is string => {
  if (typeof value !== 'string') {
    return false;
  }

  const trimmed = value.trim();
  return trimmed.length > 0 && trimmed.length <= maxLength;
};

export const isValidPrescriptionDate = (value: unknown): value is string => {
  if (typeof value !== 'string') {
    return false;
  }

  const trimmed = value.trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
    return false;
  }

  const [year, month, day] = trimmed.split('-').map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));

  return (
    date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day
  );
};
