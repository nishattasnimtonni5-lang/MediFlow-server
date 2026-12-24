import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  assertDoctorOwnsQueueEntry,
  assertPatientOwnsAppointment,
  calculateQueueMetrics,
  canPerformQueueAction,
  estimateWaitMinutes,
  getNextQueueStatus,
  isEligibleAppointmentStatus,
  planMissingQueueEntries,
  recalculateAutoStatuses,
  type QueueLogicEntry,
} from './queue.logic.js';

const entry = (
  entryId: string,
  tokenNumber: number,
  status: QueueLogicEntry['status'],
): QueueLogicEntry => ({ entryId, tokenNumber, status });

describe('hospital queue logic', () => {
  it('plans unique sequential tokens per doctor/date queue', () => {
    const planned = planMissingQueueEntries(
      [],
      [
        { appointmentId: 'appt-1', patientId: 'patient-1' },
        { appointmentId: 'appt-2', patientId: 'patient-2' },
        { appointmentId: 'appt-3', patientId: 'patient-3' },
      ],
      0,
    );

    assert.deepEqual(
      planned.map((item) => item.tokenNumber),
      [1, 2, 3],
    );

    const afterExisting = planMissingQueueEntries(
      ['appt-1', 'appt-2'],
      [
        { appointmentId: 'appt-1', patientId: 'patient-1' },
        { appointmentId: 'appt-3', patientId: 'patient-3' },
      ],
      2,
    );

    assert.deepEqual(afterExisting, [
      { appointmentId: 'appt-3', patientId: 'patient-3', tokenNumber: 3 },
    ]);
  });

  it('prevents duplicate queue entries for the same appointment', () => {
    const planned = planMissingQueueEntries(
      ['appt-1'],
      [
        { appointmentId: 'appt-1', patientId: 'patient-1' },
        { appointmentId: 'appt-2', patientId: 'patient-2' },
        { appointmentId: 'appt-2', patientId: 'patient-2' },
      ],
      1,
    );

    assert.equal(planned.length, 1);
    assert.equal(planned[0].appointmentId, 'appt-2');
    assert.equal(planned[0].tokenNumber, 2);
  });

  it('only treats Confirmed appointments as eligible for the queue', () => {
    assert.equal(isEligibleAppointmentStatus('Confirmed'), true);
    assert.equal(isEligibleAppointmentStatus('Pending'), false);
    assert.equal(isEligibleAppointmentStatus('AwaitingPayment'), false);
    assert.equal(isEligibleAppointmentStatus('Cancelled'), false);
    assert.equal(isEligibleAppointmentStatus('In-Progress'), false);
    assert.equal(isEligibleAppointmentStatus('Completed'), false);
  });

  it('calculates patients ahead and wait time for multiple patients', () => {
    const entries = [
      entry('e1', 1, 'In Consultation'),
      entry('e2', 2, 'Almost Your Turn'),
      entry('e3', 3, 'Waiting'),
    ];

    const nextPatientMetrics = calculateQueueMetrics(entries, entries[1], 10);
    assert.equal(nextPatientMetrics.currentServingToken, 1);
    assert.equal(nextPatientMetrics.patientsAhead, 1);
    assert.equal(nextPatientMetrics.estimatedWaitMinutes, 10);
    assert.equal(nextPatientMetrics.queuePosition, 1);
    assert.equal(nextPatientMetrics.activeQueueLength, 3);
    assert.equal(nextPatientMetrics.progressPercent, 75);

    const thirdPatientMetrics = calculateQueueMetrics(entries, entries[2], 10);
    assert.equal(thirdPatientMetrics.patientsAhead, 2);
    assert.equal(thirdPatientMetrics.estimatedWaitMinutes, 20);
    assert.equal(thirdPatientMetrics.queuePosition, 2);
    assert.ok(thirdPatientMetrics.progressPercent < 75);

    const servingMetrics = calculateQueueMetrics(entries, entries[0], 10);
    assert.equal(servingMetrics.currentServingToken, 1);
    assert.equal(servingMetrics.patientsAhead, 0);
    assert.equal(servingMetrics.estimatedWaitMinutes, 0);
    assert.equal(servingMetrics.progressPercent, 90);
  });

  it('allows start and complete transitions only from valid statuses', () => {
    assert.equal(canPerformQueueAction('Waiting', 'start'), true);
    assert.equal(canPerformQueueAction('Almost Your Turn', 'start'), true);
    assert.equal(canPerformQueueAction('In Consultation', 'start'), false);
    assert.equal(canPerformQueueAction('Completed', 'start'), false);
    assert.equal(canPerformQueueAction('Cancelled', 'start'), false);
    assert.equal(getNextQueueStatus('Waiting', 'start'), 'In Consultation');

    assert.equal(canPerformQueueAction('In Consultation', 'complete'), true);
    assert.equal(canPerformQueueAction('Waiting', 'complete'), false);
    assert.equal(canPerformQueueAction('Completed', 'complete'), false);
    assert.equal(getNextQueueStatus('In Consultation', 'complete'), 'Completed');
  });

  it('supports skip transitions and rejects invalid states', () => {
    assert.equal(getNextQueueStatus('Waiting', 'skip'), 'Cancelled');
    assert.equal(getNextQueueStatus('Almost Your Turn', 'skip'), 'Cancelled');
    assert.equal(getNextQueueStatus('In Consultation', 'skip'), 'Cancelled');
    assert.equal(canPerformQueueAction('Completed', 'skip'), false);
    assert.equal(canPerformQueueAction('Cancelled', 'skip'), false);
  });

  it('recalculates Almost Your Turn and wait estimates after status changes', () => {
    const before = [
      entry('e1', 1, 'In Consultation'),
      entry('e2', 2, 'Waiting'),
      entry('e3', 3, 'Waiting'),
    ];

    const beforeMetrics = calculateQueueMetrics(before, before[2], 12);
    assert.equal(beforeMetrics.patientsAhead, 2);
    assert.equal(beforeMetrics.estimatedWaitMinutes, 24);
    assert.equal(beforeMetrics.queuePosition, 2);

    const updates = recalculateAutoStatuses(before);
    assert.deepEqual(updates, [
      { entryId: 'e2', status: 'Almost Your Turn' },
    ]);

    const afterComplete = [
      entry('e1', 1, 'Completed'),
      entry('e2', 2, 'Waiting'),
      entry('e3', 3, 'Waiting'),
    ];
    const afterUpdates = recalculateAutoStatuses(afterComplete);
    assert.deepEqual(afterUpdates, [
      { entryId: 'e2', status: 'Almost Your Turn' },
    ]);

    const promoted = [
      entry('e1', 1, 'Completed'),
      entry('e2', 2, 'Almost Your Turn'),
      entry('e3', 3, 'Waiting'),
    ];
    const afterMetrics = calculateQueueMetrics(promoted, promoted[2], 12);
    assert.equal(afterMetrics.currentServingToken, null);
    assert.equal(afterMetrics.patientsAhead, 1);
    assert.equal(afterMetrics.estimatedWaitMinutes, 12);
    assert.equal(afterMetrics.queuePosition, 2);
  });

  it('returns no status update when the waiting order is already correct', () => {
    const entries = [
      entry('e1', 1, 'Almost Your Turn'),
      entry('e2', 2, 'Waiting'),
      entry('e3', 3, 'Completed'),
    ];

    assert.deepEqual(recalculateAutoStatuses(entries), []);
  });

  it('estimates wait time using the configured consultation duration', () => {
    assert.equal(estimateWaitMinutes(0, 10), 0);
    assert.equal(estimateWaitMinutes(3, 10), 30);
    assert.equal(estimateWaitMinutes(2, 15), 30);
  });

  it('enforces patient and doctor ownership checks', () => {
    assert.equal(
      assertPatientOwnsAppointment('patient-1', 'patient-1'),
      true,
    );
    assert.equal(
      assertPatientOwnsAppointment('patient-1', 'patient-2'),
      false,
    );
    assert.equal(assertPatientOwnsAppointment(null, 'patient-1'), false);

    assert.equal(assertDoctorOwnsQueueEntry('doctor-1', 'doctor-1'), true);
    assert.equal(assertDoctorOwnsQueueEntry('doctor-1', 'doctor-2'), false);
    assert.equal(assertDoctorOwnsQueueEntry(undefined, 'doctor-1'), false);
  });

  it('reports full progress for completed and zero for cancelled entries', () => {
    const entries = [
      entry('e1', 1, 'Completed'),
      entry('e2', 2, 'Cancelled'),
      entry('e3', 3, 'Waiting'),
    ];

    assert.equal(calculateQueueMetrics(entries, entries[0], 10).progressPercent, 100);
    assert.equal(calculateQueueMetrics(entries, entries[1], 10).progressPercent, 0);
    assert.equal(calculateQueueMetrics(entries, entries[1], 10).patientsAhead, 0);
    assert.equal(calculateQueueMetrics(entries, entries[1], 10).estimatedWaitMinutes, 0);
  });
});
