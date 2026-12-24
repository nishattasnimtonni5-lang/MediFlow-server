import type { Types } from 'mongoose';

export const QUEUE_STATUSES = [
  'Waiting',
  'Almost Your Turn',
  'In Consultation',
  'Completed',
  'Cancelled',
] as const;

export type QueueStatus = (typeof QUEUE_STATUSES)[number];

export const ACTIVE_QUEUE_STATUSES = [
  'Waiting',
  'Almost Your Turn',
  'In Consultation',
] as const;

export type ActiveQueueStatus = (typeof ACTIVE_QUEUE_STATUSES)[number];

export const WAITING_QUEUE_STATUSES = [
  'Waiting',
  'Almost Your Turn',
] as const;

export type WaitingQueueStatus = (typeof WAITING_QUEUE_STATUSES)[number];

export type QueueAction = 'start' | 'complete' | 'skip' | 'cancel';

export type QueueCancelReason =
  | 'Skipped'
  | 'Appointment no longer eligible'
  | 'Cancelled';

export interface IQueueState {
  doctor: Types.ObjectId;
  doctorId: string;
  appointmentDate: string;
  isPaused: boolean;
  pausedAt?: Date | null;
  averageConsultationMinutes: number;
  lastTokenNumber: number;
  servingEntryId?: Types.ObjectId | null;
  syncLockId?: string | null;
  syncLockExpiresAt?: Date | null;
  createdAt?: Date;
  updatedAt?: Date;
}

export interface IQueueEntry {
  doctor: Types.ObjectId;
  doctorId: string;
  doctorName?: string;
  appointmentId: Types.ObjectId;
  patient: Types.ObjectId;
  appointmentDate: string;
  tokenNumber: number;
  status: QueueStatus;
  startedAt?: Date | null;
  completedAt?: Date | null;
  cancelledAt?: Date | null;
  cancelledReason?: string | null;
  createdAt?: Date;
  updatedAt?: Date;
}

export interface QueueDoctorSummary {
  _id: string;
  doctorId: string;
  name: string;
  specialization: string;
  hospital: string;
  profileImage: string;
}

export interface PatientQueueItem {
  entryId: string;
  appointmentId: string;
  tokenNumber: number;
  currentServingToken: number | null;
  patientsAhead: number;
  estimatedWaitMinutes: number;
  status: QueueStatus;
  queuePosition: number | null;
  activeQueueLength: number;
  progressPercent: number;
  doctor: QueueDoctorSummary | null;
  appointmentDate: string;
  startTime: string;
  endTime: string;
  mode: string;
  isPaused: boolean;
  averageConsultationMinutes: number;
  cancelledReason: string | null;
  lastUpdatedAt: string;
}

export interface PatientQueueListResponse {
  items: PatientQueueItem[];
  generatedAt: string;
  pollIntervalMs: number;
}

export interface QueueDoctorPatientView {
  entryId: string;
  appointmentId: string;
  tokenNumber: number;
  patientName: string;
  status: QueueStatus;
  startTime: string;
  endTime: string;
  mode: string;
  startedAt: string | null;
  completedAt: string | null;
  cancelledAt: string | null;
  cancelledReason: string | null;
}

export interface DoctorQueueResponse {
  date: string;
  isPaused: boolean;
  pausedAt: string | null;
  averageConsultationMinutes: number;
  currentServing: QueueDoctorPatientView | null;
  nextPatient: QueueDoctorPatientView | null;
  waiting: QueueDoctorPatientView[];
  completed: QueueDoctorPatientView[];
  cancelled: QueueDoctorPatientView[];
  stats: {
    total: number;
    waiting: number;
    completed: number;
    cancelled: number;
    servingToken: number | null;
  };
  lastUpdatedAt: string;
}
