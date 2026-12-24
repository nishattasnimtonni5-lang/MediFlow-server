import {
  ACTIVE_QUEUE_STATUSES,
  WAITING_QUEUE_STATUSES,
  type QueueAction,
  type QueueStatus,
} from './queue.interface.js';

export interface QueueLogicEntry {
  entryId: string;
  tokenNumber: number;
  status: QueueStatus;
}

export interface QueueMetrics {
  currentServingToken: number | null;
  patientsAhead: number;
  estimatedWaitMinutes: number;
  queuePosition: number | null;
  activeQueueLength: number;
  progressPercent: number;
}

export const ELIGIBLE_APPOINTMENT_STATUS = 'Confirmed';

export const isEligibleAppointmentStatus = (status: unknown): boolean => {
  return status === ELIGIBLE_APPOINTMENT_STATUS;
};

export const isActiveQueueStatus = (status: QueueStatus): boolean => {
  return (ACTIVE_QUEUE_STATUSES as readonly string[]).includes(status);
};

export const isWaitingQueueStatus = (status: QueueStatus): boolean => {
  return (WAITING_QUEUE_STATUSES as readonly string[]).includes(status);
};

const ACTION_TRANSITIONS: Record<
  QueueAction,
  Partial<Record<QueueStatus, QueueStatus>>
> = {
  start: {
    Waiting: 'In Consultation',
    'Almost Your Turn': 'In Consultation',
  },
  complete: {
    'In Consultation': 'Completed',
  },
  skip: {
    Waiting: 'Cancelled',
    'Almost Your Turn': 'Cancelled',
    'In Consultation': 'Cancelled',
  },
  cancel: {
    Waiting: 'Cancelled',
    'Almost Your Turn': 'Cancelled',
    'In Consultation': 'Cancelled',
  },
};

export const getNextQueueStatus = (
  currentStatus: QueueStatus,
  action: QueueAction,
): QueueStatus | null => {
  return ACTION_TRANSITIONS[action][currentStatus] ?? null;
};

export const canPerformQueueAction = (
  currentStatus: QueueStatus,
  action: QueueAction,
): boolean => {
  return getNextQueueStatus(currentStatus, action) !== null;
};

export const assertPatientOwnsAppointment = (
  appointmentPatientId: unknown,
  patientId: unknown,
): boolean => {
  return (
    appointmentPatientId !== null &&
    appointmentPatientId !== undefined &&
    patientId !== null &&
    patientId !== undefined &&
    String(appointmentPatientId) === String(patientId)
  );
};

export const assertDoctorOwnsQueueEntry = (
  entryDoctorId: unknown,
  doctorId: unknown,
): boolean => {
  return (
    entryDoctorId !== null &&
    entryDoctorId !== undefined &&
    doctorId !== null &&
    doctorId !== undefined &&
    String(entryDoctorId) === String(doctorId)
  );
};

export interface EligibleAppointmentPlanInput {
  appointmentId: string;
  patientId: string;
}

export interface PlannedQueueEntry {
  appointmentId: string;
  patientId: string;
  tokenNumber: number;
}

/**
 * Plans sequential tokens for eligible appointments that do not already have a
 * queue entry. Existing entries are skipped so duplicate tokens/entries can
 * never be planned for the same appointment.
 */
export const planMissingQueueEntries = (
  existingAppointmentIds: Iterable<string>,
  eligibleAppointments: EligibleAppointmentPlanInput[],
  lastTokenNumber: number,
): PlannedQueueEntry[] => {
  const seen = new Set<string>(existingAppointmentIds);
  const planned: PlannedQueueEntry[] = [];
  let nextToken = Math.max(0, Math.floor(lastTokenNumber));

  for (const appointment of eligibleAppointments) {
    if (seen.has(appointment.appointmentId)) {
      continue;
    }
    seen.add(appointment.appointmentId);
    nextToken += 1;
    planned.push({
      appointmentId: appointment.appointmentId,
      patientId: appointment.patientId,
      tokenNumber: nextToken,
    });
  }

  return planned;
};

/**
 * Returns status updates that keep exactly the first waiting patient in
 * "Almost Your Turn" and all remaining waiting patients in "Waiting".
 */
export const recalculateAutoStatuses = (
  entries: QueueLogicEntry[],
): Array<{ entryId: string; status: QueueStatus }> => {
  const waiting = entries
    .filter((entry) => isWaitingQueueStatus(entry.status))
    .sort((a, b) => a.tokenNumber - b.tokenNumber);

  const updates: Array<{ entryId: string; status: QueueStatus }> = [];

  waiting.forEach((entry, index) => {
    const nextStatus: QueueStatus =
      index === 0 ? 'Almost Your Turn' : 'Waiting';

    if (entry.status !== nextStatus) {
      updates.push({ entryId: entry.entryId, status: nextStatus });
    }
  });

  return updates;
};

export const estimateWaitMinutes = (
  patientsAhead: number,
  averageConsultationMinutes: number,
): number => {
  const safeAhead = Number.isFinite(patientsAhead)
    ? Math.max(0, Math.floor(patientsAhead))
    : 0;
  const safeDuration = Number.isFinite(averageConsultationMinutes)
    ? Math.max(1, averageConsultationMinutes)
    : 1;
  return safeAhead * safeDuration;
};

export const calculateQueueMetrics = (
  entries: QueueLogicEntry[],
  target: QueueLogicEntry,
  averageConsultationMinutes: number,
): QueueMetrics => {
  const active = entries
    .filter((entry) => isActiveQueueStatus(entry.status))
    .sort((a, b) => a.tokenNumber - b.tokenNumber);

  const serving = active.find((entry) => entry.status === 'In Consultation');
  const waiting = entries
    .filter((entry) => isWaitingQueueStatus(entry.status))
    .sort((a, b) => a.tokenNumber - b.tokenNumber);

  const activeQueueLength = active.length;
  let patientsAhead = 0;
  let queuePosition: number | null = null;

  if (isWaitingQueueStatus(target.status)) {
    patientsAhead = active.filter(
      (entry) => entry.tokenNumber < target.tokenNumber,
    ).length;
    const waitingIndex = waiting.findIndex(
      (entry) => entry.entryId === target.entryId,
    );
    queuePosition = waitingIndex >= 0 ? waitingIndex + 1 : null;
  }

  let estimatedWaitMinutes = 0;
  if (isWaitingQueueStatus(target.status)) {
    estimatedWaitMinutes = estimateWaitMinutes(
      patientsAhead,
      averageConsultationMinutes,
    );
  }

  let progressPercent = 0;
  if (target.status === 'Completed') {
    progressPercent = 100;
  } else if (target.status === 'In Consultation') {
    progressPercent = 90;
  } else if (target.status === 'Almost Your Turn') {
    progressPercent = 75;
  } else if (target.status === 'Waiting') {
    const aheadRatio =
      activeQueueLength > 0
        ? Math.min(1, patientsAhead / activeQueueLength)
        : 1;
    progressPercent = Math.max(5, Math.round((1 - aheadRatio) * 60));
  }

  return {
    currentServingToken: serving ? serving.tokenNumber : null,
    patientsAhead,
    estimatedWaitMinutes,
    queuePosition,
    activeQueueLength,
    progressPercent,
  };
};
