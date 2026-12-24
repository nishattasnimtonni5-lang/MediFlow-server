import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import AppError from '../../errors/AppError.js';
import {
  formatLocalDate,
  isValidQueueDate,
  isValidQueueEntryId,
  parseAverageConsultationMinutes,
  parseOptionalSettingsBody,
  parseQueueDateQuery,
  parseQueueEntryId,
} from './queue.validation.js';

const assertAppError = (
  fn: () => unknown,
  statusCode: number,
  message: RegExp,
) => {
  assert.throws(fn, (error: unknown) => {
    assert.ok(error instanceof AppError);
    assert.equal(error.statusCode, statusCode);
    assert.match(error.message, message);
    return true;
  });
};

describe('hospital queue validation', () => {
  it('validates calendar dates in YYYY-MM-DD format', () => {
    assert.equal(isValidQueueDate('2026-12-24'), true);
    assert.equal(isValidQueueDate('2024-02-29'), true);
    assert.equal(isValidQueueDate('2025-02-29'), false);
    assert.equal(isValidQueueDate('24-12-2026'), false);
    assert.equal(isValidQueueDate('2026-13-01'), false);
    assert.equal(isValidQueueDate(20261224), false);
  });

  it('uses the fallback date and rejects malformed query dates', () => {
    assert.equal(parseQueueDateQuery(undefined, '2026-12-24'), '2026-12-24');
    assert.equal(parseQueueDateQuery(' 2026-12-25 ', '2026-12-24'), '2026-12-25');
    assertAppError(
      () => parseQueueDateQuery('not-a-date', '2026-12-24'),
      400,
      /YYYY-MM-DD/,
    );
    assertAppError(
      () => parseQueueDateQuery(['2026-12-24'], '2026-12-24'),
      400,
      /YYYY-MM-DD/,
    );
  });

  it('validates queue entry ids', () => {
    const validId = '65f1c2a3b4c5d6e7f8091a2b';
    assert.equal(isValidQueueEntryId(validId), true);
    assert.equal(isValidQueueEntryId('invalid'), false);
    assert.equal(parseQueueEntryId(validId), validId);
    assertAppError(
      () => parseQueueEntryId('invalid'),
      400,
      /Invalid queue entry ID/,
    );
  });

  it('validates configurable average consultation duration', () => {
    assert.equal(parseAverageConsultationMinutes(10), 10);
    assert.equal(parseAverageConsultationMinutes(1), 1);
    assert.equal(parseAverageConsultationMinutes(240), 240);
    assertAppError(
      () => parseAverageConsultationMinutes(0),
      400,
      /between 1 and 240/,
    );
    assertAppError(
      () => parseAverageConsultationMinutes(12.5),
      400,
      /between 1 and 240/,
    );
    assertAppError(
      () => parseAverageConsultationMinutes('10'),
      400,
      /between 1 and 240/,
    );
  });

  it('parses settings bodies and rejects unexpected fields', () => {
    assert.deepEqual(
      parseOptionalSettingsBody({ averageConsultationMinutes: 15 }),
      { averageConsultationMinutes: 15 },
    );
    assertAppError(
      () => parseOptionalSettingsBody({ averageConsultationMinutes: 15, token: 1 }),
      400,
      /Unexpected field/,
    );
    assertAppError(
      () => parseOptionalSettingsBody(null),
      400,
      /JSON object/,
    );
  });

  it('formats local dates as YYYY-MM-DD', () => {
    assert.equal(formatLocalDate(new Date(2026, 0, 5, 9, 30)), '2026-01-05');
    assert.equal(formatLocalDate(new Date(2026, 11, 24, 23, 59)), '2026-12-24');
  });
});
