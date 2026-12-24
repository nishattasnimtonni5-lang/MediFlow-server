import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { QUEUE_STATUSES } from './queue.interface.js';
import { QueueEntry, QueueState } from './queue.model.js';

const findIndex = (
  model: typeof QueueEntry | typeof QueueState,
  name: string,
): [Record<string, unknown>, Record<string, unknown>] => {
  const indexes = model.schema.indexes() as Array<
    [Record<string, unknown>, Record<string, unknown>]
  >;
  const found = indexes.find(([, options]) => options.name === name);
  assert.ok(found, `index ${name} should be defined`);
  return found;
};

describe('hospital queue schema indexes', () => {
  it('enforces unique appointment and token ownership indexes', () => {
    const [appointmentFields, appointmentOptions] = findIndex(
      QueueEntry,
      'unique_queue_entry_appointment',
    );
    assert.deepEqual(appointmentFields, { appointmentId: 1 });
    assert.equal(appointmentOptions.unique, true);

    const [tokenFields, tokenOptions] = findIndex(
      QueueEntry,
      'unique_queue_token_doctor_date',
    );
    assert.deepEqual(tokenFields, {
      doctor: 1,
      appointmentDate: 1,
      tokenNumber: 1,
    });
    assert.equal(tokenOptions.unique, true);
  });

  it('indexes doctorId, appointmentDate, statuses and patient queues', () => {
    const [statusFields] = findIndex(QueueEntry, 'queue_doctor_date_status');
    assert.deepEqual(statusFields, {
      doctor: 1,
      appointmentDate: 1,
      status: 1,
    });

    const [doctorCodeFields] = findIndex(QueueEntry, 'queue_doctor_code_date');
    assert.deepEqual(doctorCodeFields, {
      doctorId: 1,
      appointmentDate: 1,
    });

    const [patientFields] = findIndex(QueueEntry, 'queue_patient_date');
    assert.deepEqual(patientFields, { patient: 1, appointmentDate: 1 });

    const [statusOnlyFields] = findIndex(QueueEntry, 'queue_status');
    assert.deepEqual(statusOnlyFields, { status: 1 });
  });

  it('enforces a single In Consultation patient per doctor and date', () => {
    const [fields, options] = findIndex(
      QueueEntry,
      'one_in_consultation_per_doctor_date',
    );
    assert.deepEqual(fields, { doctor: 1, appointmentDate: 1 });
    assert.equal(options.unique, true);
    assert.deepEqual(options.partialFilterExpression, {
      status: 'In Consultation',
    });
  });

  it('defines queue state uniqueness and status enum values', () => {
    const [stateFields, stateOptions] = findIndex(
      QueueState,
      'unique_queue_state_doctor_date',
    );
    assert.deepEqual(stateFields, { doctor: 1, appointmentDate: 1 });
    assert.equal(stateOptions.unique, true);

    const statusPath = QueueEntry.schema.path('status');
    assert.deepEqual(statusPath.options.enum, [...QUEUE_STATUSES]);
  });
});
