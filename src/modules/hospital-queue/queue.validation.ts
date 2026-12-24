import { isObjectIdOrHexString } from 'mongoose';
import AppError from '../../errors/AppError.js';

const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

export const isValidQueueDate = (value: unknown): value is string => {
  if (typeof value !== 'string' || !DATE_PATTERN.test(value)) {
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

export const isValidQueueEntryId = (value: unknown): value is string => {
  return typeof value === 'string' && isObjectIdOrHexString(value);
};

export const parseQueueDateQuery = (value: unknown, fallback: string): string => {
  if (value === undefined) {
    return fallback;
  }

  if (typeof value !== 'string' || !isValidQueueDate(value.trim())) {
    throw new AppError(400, 'date must be a valid date in YYYY-MM-DD format');
  }

  return value.trim();
};

export const parseQueueEntryId = (value: unknown): string => {
  if (!isValidQueueEntryId(value)) {
    throw new AppError(400, 'Invalid queue entry ID');
  }
  return value;
};

export const parseAverageConsultationMinutes = (value: unknown): number => {
  if (typeof value !== 'number' || !Number.isInteger(value)) {
    throw new AppError(
      400,
      'averageConsultationMinutes must be an integer between 1 and 240',
    );
  }

  if (value < 1 || value > 240) {
    throw new AppError(
      400,
      'averageConsultationMinutes must be an integer between 1 and 240',
    );
  }

  return value;
};

export const parseOptionalSettingsBody = (
  body: unknown,
): { averageConsultationMinutes: number } => {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    throw new AppError(400, 'Request body must be a JSON object');
  }

  const record = body as Record<string, unknown>;
  const unexpected = Object.keys(record).filter(
    (key) => key !== 'averageConsultationMinutes',
  );

  if (unexpected.length > 0) {
    throw new AppError(400, `Unexpected field(s): ${unexpected.join(', ')}`);
  }

  return {
    averageConsultationMinutes: parseAverageConsultationMinutes(
      record.averageConsultationMinutes,
    ),
  };
};

export const formatLocalDate = (date: Date = new Date()): string => {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
};
