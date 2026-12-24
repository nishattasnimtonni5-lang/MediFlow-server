import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import AppError from '../../errors/AppError.js';
import {
  parseBloodDonorRegistration,
  parseBloodDonorSearchQuery,
  parseBloodDonorUpdate,
  parseContactNumber,
} from './blood-donor.validation.js';

const validRegistrationBody = {
  bloodGroup: 'o+',
  district: '  Dhaka  ',
  cityArea: 'Dhanmondi  27',
  contactNumber: '+880 1712-345678',
  availabilityStatus: 'Available',
  consentGiven: true,
};

const assertAppError = (fn: () => unknown, statusCode: number, message: RegExp) => {
  assert.throws(fn, (error: unknown) => {
    assert.ok(error instanceof AppError);
    assert.equal(error.statusCode, statusCode);
    assert.match(error.message, message);
    return true;
  });
};

describe('blood donor validation', () => {
  it('normalizes registration fields and requires explicit consent', () => {
    const parsed = parseBloodDonorRegistration(validRegistrationBody);

    assert.deepEqual(parsed, {
      bloodGroup: 'O+',
      district: 'Dhaka',
      cityArea: 'Dhanmondi 27',
      contactNumber: '+8801712345678',
      availabilityStatus: 'Available',
    });

    assertAppError(
      () =>
        parseBloodDonorRegistration({
          ...validRegistrationBody,
          consentGiven: false,
        }),
      400,
      /consent/i,
    );

    const { consentGiven: _ignored, ...withoutConsent } = validRegistrationBody;
    assertAppError(
      () => parseBloodDonorRegistration(withoutConsent),
      400,
      /consent/i,
    );
  });

  it('rejects invalid registration input and unexpected ownership fields', () => {
    assertAppError(
      () =>
        parseBloodDonorRegistration({
          ...validRegistrationBody,
          bloodGroup: 'C+',
        }),
      400,
      /bloodGroup/,
    );
    assertAppError(
      () =>
        parseBloodDonorRegistration({
          ...validRegistrationBody,
          contactNumber: 'not-a-number',
        }),
      400,
      /contactNumber/,
    );
    assertAppError(
      () =>
        parseBloodDonorRegistration({
          ...validRegistrationBody,
          district: '<script>alert(1)</script>',
        }),
      400,
      /invalid characters/,
    );
    assertAppError(
      () =>
        parseBloodDonorRegistration({
          ...validRegistrationBody,
          userId: '000000000000000000000000',
        }),
      400,
      /Unexpected field/,
    );
  });

  it('normalizes phone formats and rejects unsafe lengths', () => {
    assert.equal(parseContactNumber('(017) 1234-5678'), '01712345678');
    assert.equal(parseContactNumber('+880 1812 345678'), '+8801812345678');
    assertAppError(() => parseContactNumber('123'), 400, /7 to 15 digits/);
    assertAppError(() => parseContactNumber('1234567890123456'), 400, /7 to 15 digits/);
  });

  it('validates partial updates and blocks ownership/status tampering', () => {
    assert.deepEqual(
      parseBloodDonorUpdate({
        availabilityStatus: 'Unavailable',
        cityArea: '  Banani ',
      }),
      {
        availabilityStatus: 'Unavailable',
        cityArea: 'Banani',
      },
    );

    assertAppError(() => parseBloodDonorUpdate({}), 400, /At least one/);
    assertAppError(
      () => parseBloodDonorUpdate({ isActive: false }),
      400,
      /Unexpected field/,
    );
    assertAppError(
      () => parseBloodDonorUpdate({ userId: '000000000000000000000000' }),
      400,
      /Unexpected field/,
    );
  });

  it('parses search filters with pagination defaults and validation', () => {
    assert.deepEqual(
      parseBloodDonorSearchQuery({
        bloodGroup: 'ab-',
        district: ' Khulna ',
        cityArea: ' Sonadanga ',
        availabilityStatus: 'Available',
        page: '2',
        limit: '10',
      }),
      {
        bloodGroup: 'AB-',
        district: 'Khulna',
        cityArea: 'Sonadanga',
        availabilityStatus: 'Available',
        page: 2,
        limit: 10,
        skip: 10,
      },
    );

    assert.deepEqual(parseBloodDonorSearchQuery({}), {
      bloodGroup: undefined,
      district: undefined,
      cityArea: undefined,
      availabilityStatus: undefined,
      page: 1,
      limit: 12,
      skip: 0,
    });

    assertAppError(
      () => parseBloodDonorSearchQuery({ bloodGroup: ['A+', 'B+'] }),
      400,
      /single value/,
    );
    assertAppError(
      () => parseBloodDonorSearchQuery({ page: '0' }),
      400,
      /page/,
    );
    assertAppError(
      () => parseBloodDonorSearchQuery({ limit: '51' }),
      400,
      /limit/,
    );
    assertAppError(
      () => parseBloodDonorSearchQuery({ district: '<b>Dhaka</b>' }),
      400,
      /invalid characters/,
    );
  });
});
