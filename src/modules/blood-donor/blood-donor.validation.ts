import AppError from '../../errors/AppError.js';
import {
  BLOOD_DONOR_AVAILABILITY_STATUSES,
  BLOOD_GROUPS,
  type BloodDonorAvailabilityStatus,
  type BloodDonorRegistrationInput,
  type BloodDonorSearchParams,
  type BloodDonorUpdateInput,
  type BloodGroup,
} from './blood-donor.interface.js';

const MAX_TEXT_LENGTH = 80;
const MAX_CONTACT_LENGTH = 30;
const DEFAULT_PAGE = 1;
const DEFAULT_LIMIT = 12;
const MAX_LIMIT = 50;

const REGISTRATION_KEYS = [
  'bloodGroup',
  'district',
  'cityArea',
  'contactNumber',
  'availabilityStatus',
  'consentGiven',
] as const;

const UPDATE_KEYS = [
  'bloodGroup',
  'district',
  'cityArea',
  'contactNumber',
  'availabilityStatus',
] as const;

const ensureObjectBody = (body: unknown): Record<string, unknown> => {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    throw new AppError(400, 'Request body must be a JSON object');
  }

  return body as Record<string, unknown>;
};

const rejectUnexpectedKeys = (
  body: Record<string, unknown>,
  allowedKeys: readonly string[],
): void => {
  const unexpectedKeys = Object.keys(body).filter(
    (key) => !allowedKeys.includes(key),
  );

  if (unexpectedKeys.length > 0) {
    throw new AppError(400, `Unexpected field(s): ${unexpectedKeys.join(', ')}`);
  }
};

export const sanitizePlainText = (
  value: unknown,
  field: string,
  maxLength = MAX_TEXT_LENGTH,
): string => {
  if (typeof value !== 'string') {
    throw new AppError(400, `${field} must be a string`);
  }

  const sanitized = value
    .replace(/[\u0000-\u001F\u007F]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  if (sanitized.length === 0) {
    throw new AppError(400, `${field} is required`);
  }

  if (sanitized.length > maxLength) {
    throw new AppError(
      400,
      `${field} must be at most ${maxLength} characters`,
    );
  }

  if (/[<>]/.test(sanitized)) {
    throw new AppError(400, `${field} contains invalid characters`);
  }

  return sanitized;
};

export const parseBloodGroup = (value: unknown): BloodGroup => {
  if (typeof value !== 'string') {
    throw new AppError(400, `bloodGroup must be one of: ${BLOOD_GROUPS.join(', ')}`);
  }

  const normalized = value.trim().toUpperCase();
  if (!(BLOOD_GROUPS as readonly string[]).includes(normalized)) {
    throw new AppError(400, `bloodGroup must be one of: ${BLOOD_GROUPS.join(', ')}`);
  }

  return normalized as BloodGroup;
};

export const parseAvailabilityStatus = (
  value: unknown,
): BloodDonorAvailabilityStatus => {
  if (typeof value !== 'string') {
    throw new AppError(
      400,
      `availabilityStatus must be one of: ${BLOOD_DONOR_AVAILABILITY_STATUSES.join(', ')}`,
    );
  }

  const normalized = value.trim();
  if (
    !(BLOOD_DONOR_AVAILABILITY_STATUSES as readonly string[]).includes(normalized)
  ) {
    throw new AppError(
      400,
      `availabilityStatus must be one of: ${BLOOD_DONOR_AVAILABILITY_STATUSES.join(', ')}`,
    );
  }

  return normalized as BloodDonorAvailabilityStatus;
};

export const parseContactNumber = (value: unknown): string => {
  if (typeof value !== 'string') {
    throw new AppError(400, 'contactNumber must be a string');
  }

  const trimmed = value.trim();
  if (trimmed.length === 0) {
    throw new AppError(400, 'contactNumber is required');
  }

  if (trimmed.length > MAX_CONTACT_LENGTH) {
    throw new AppError(400, 'contactNumber is too long');
  }

  if (!/^[+\d\s().-]+$/.test(trimmed)) {
    throw new AppError(400, 'contactNumber contains invalid characters');
  }

  const normalized = trimmed.replace(/[\s().-]/g, '');
  if (!/^\+?\d{7,15}$/.test(normalized)) {
    throw new AppError(
      400,
      'contactNumber must contain 7 to 15 digits with an optional leading +',
    );
  }

  return normalized;
};

export const parseBloodDonorRegistration = (
  body: unknown,
): BloodDonorRegistrationInput => {
  const record = ensureObjectBody(body);
  rejectUnexpectedKeys(record, REGISTRATION_KEYS);

  if (record.consentGiven !== true) {
    throw new AppError(
      400,
      'Explicit consent is required to register as a blood donor',
    );
  }

  return {
    bloodGroup: parseBloodGroup(record.bloodGroup),
    district: sanitizePlainText(record.district, 'district'),
    cityArea: sanitizePlainText(record.cityArea, 'cityArea'),
    contactNumber: parseContactNumber(record.contactNumber),
    availabilityStatus: parseAvailabilityStatus(record.availabilityStatus),
  };
};

export const parseBloodDonorUpdate = (
  body: unknown,
): BloodDonorUpdateInput => {
  const record = ensureObjectBody(body);
  rejectUnexpectedKeys(record, UPDATE_KEYS);

  const update: BloodDonorUpdateInput = {};

  if (record.bloodGroup !== undefined) {
    update.bloodGroup = parseBloodGroup(record.bloodGroup);
  }
  if (record.district !== undefined) {
    update.district = sanitizePlainText(record.district, 'district');
  }
  if (record.cityArea !== undefined) {
    update.cityArea = sanitizePlainText(record.cityArea, 'cityArea');
  }
  if (record.contactNumber !== undefined) {
    update.contactNumber = parseContactNumber(record.contactNumber);
  }
  if (record.availabilityStatus !== undefined) {
    update.availabilityStatus = parseAvailabilityStatus(
      record.availabilityStatus,
    );
  }

  if (Object.keys(update).length === 0) {
    throw new AppError(
      400,
      'At least one donor field must be provided to update',
    );
  }

  return update;
};

const getSingleQueryValue = (
  value: unknown,
  field: string,
): string | undefined => {
  if (value === undefined) {
    return undefined;
  }

  if (typeof value !== 'string') {
    throw new AppError(400, `${field} must be a single value`);
  }

  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : undefined;
};

const parseIntegerQuery = (
  value: unknown,
  field: string,
  fallback: number,
  minimum: number,
  maximum?: number,
): number => {
  const raw = getSingleQueryValue(value, field);
  if (raw === undefined) {
    return fallback;
  }

  const parsed = Number(raw);
  if (
    !Number.isInteger(parsed) ||
    parsed < minimum ||
    (maximum !== undefined && parsed > maximum)
  ) {
    const range =
      maximum !== undefined
        ? `between ${minimum} and ${maximum}`
        : `at least ${minimum}`;
    throw new AppError(400, `${field} must be an integer ${range}`);
  }

  return parsed;
};

export const parseBloodDonorSearchQuery = (
  query: Record<string, unknown>,
): BloodDonorSearchParams => {
  const rawBloodGroup = getSingleQueryValue(query.bloodGroup, 'bloodGroup');
  const rawDistrict = getSingleQueryValue(query.district, 'district');
  const rawCityArea = getSingleQueryValue(query.cityArea, 'cityArea');
  const rawAvailability = getSingleQueryValue(
    query.availabilityStatus,
    'availabilityStatus',
  );

  const page = parseIntegerQuery(query.page, 'page', DEFAULT_PAGE, 1);
  const limit = parseIntegerQuery(
    query.limit,
    'limit',
    DEFAULT_LIMIT,
    1,
    MAX_LIMIT,
  );

  return {
    bloodGroup:
      rawBloodGroup !== undefined
        ? parseBloodGroup(rawBloodGroup)
        : undefined,
    district:
      rawDistrict !== undefined
        ? sanitizePlainText(rawDistrict, 'district')
        : undefined,
    cityArea:
      rawCityArea !== undefined
        ? sanitizePlainText(rawCityArea, 'cityArea')
        : undefined,
    availabilityStatus:
      rawAvailability !== undefined
        ? parseAvailabilityStatus(rawAvailability)
        : undefined,
    page,
    limit,
    skip: (page - 1) * limit,
  };
};
