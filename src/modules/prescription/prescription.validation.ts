import { isObjectIdOrHexString } from 'mongoose';

export const PRESCRIPTION_TEXT_LIMITS = {
  medicineName: 200,
  dosage: 100,
  frequency: 100,
  duration: 100,
  instructions: 1000,
} as const;

export type PrescriptionTextField = keyof typeof PRESCRIPTION_TEXT_LIMITS;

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
