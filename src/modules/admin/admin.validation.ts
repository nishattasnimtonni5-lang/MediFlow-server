import { isObjectIdOrHexString } from 'mongoose';
import AppError from '../../errors/AppError.js';
import {
  APPOINTMENT_STATUSES,
  type AppointmentStatus,
} from '../appointment/appointment.interface.js';
import {
  isValidAppointmentDate,
  isValidAppointmentStatus,
} from '../appointment/appointment.validation.js';

export const MAX_SEARCH_LENGTH = 100;

export const isValidRecordId = (value: unknown): value is string =>
  typeof value === 'string' && isObjectIdOrHexString(value);

export const getRecordId = (value: unknown, label: string): string => {
  if (!isValidRecordId(value)) {
    throw new AppError(400, `Invalid ${label} ID`);
  }
  return value;
};

export const parseOptionalSearch = (value: unknown): string | undefined => {
  if (value === undefined) {
    return undefined;
  }

  if (typeof value !== 'string') {
    throw new AppError(400, 'search must be a string');
  }

  const trimmed = value.trim();
  if (!trimmed) {
    return undefined;
  }

  if (trimmed.length > MAX_SEARCH_LENGTH) {
    throw new AppError(
      400,
      `search must be at most ${MAX_SEARCH_LENGTH} characters`,
    );
  }

  return trimmed;
};

export const parseOptionalBooleanQuery = (
  value: unknown,
  field: string,
): boolean | undefined => {
  if (value === undefined) {
    return undefined;
  }

  if (typeof value !== 'string') {
    throw new AppError(400, `${field} must be true or false`);
  }

  const normalized = value.trim().toLowerCase();
  if (normalized === 'true') {
    return true;
  }
  if (normalized === 'false') {
    return false;
  }

  throw new AppError(400, `${field} must be true or false`);
};

export const parseOptionalDateQuery = (value: unknown): string | undefined => {
  if (value === undefined) {
    return undefined;
  }

  if (typeof value !== 'string' || !isValidAppointmentDate(value.trim())) {
    throw new AppError(400, 'date must be a valid date in YYYY-MM-DD format');
  }

  return value.trim();
};

export const parseOptionalStatusQuery = (
  value: unknown,
): AppointmentStatus | undefined => {
  if (value === undefined) {
    return undefined;
  }

  if (typeof value !== 'string' || !isValidAppointmentStatus(value.trim())) {
    throw new AppError(
      400,
      `status must be one of: ${APPOINTMENT_STATUSES.join(', ')}`,
    );
  }

  return value.trim() as AppointmentStatus;
};

export const readStrictBody = (
  body: unknown,
  allowedKeys: readonly string[],
): Record<string, unknown> => {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    throw new AppError(400, 'Request body must be a JSON object');
  }

  const record = body as Record<string, unknown>;
  const unexpectedKeys = Object.keys(record).filter(
    (key) => !allowedKeys.includes(key),
  );

  if (unexpectedKeys.length > 0) {
    throw new AppError(400, `Unexpected field(s): ${unexpectedKeys.join(', ')}`);
  }

  return record;
};

export const getRequiredBooleanField = (
  body: Record<string, unknown>,
  field: string,
): boolean => {
  const value = body[field];

  if (typeof value !== 'boolean') {
    throw new AppError(400, `${field} must be a boolean`);
  }

  return value;
};
