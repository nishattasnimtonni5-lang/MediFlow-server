import { Schema, model } from 'mongoose';
import {
  QUEUE_STATUSES,
  type IQueueEntry,
  type IQueueState,
} from './queue.interface.js';

const queueStateSchema = new Schema<IQueueState>(
  {
    doctor: {
      type: Schema.Types.ObjectId,
      ref: 'Doctor',
      required: true,
    },
    doctorId: {
      type: String,
      required: true,
      trim: true,
    },
    appointmentDate: {
      type: String,
      required: true,
      trim: true,
    },
    isPaused: {
      type: Boolean,
      required: true,
      default: false,
    },
    pausedAt: {
      type: Date,
      default: null,
    },
    averageConsultationMinutes: {
      type: Number,
      required: true,
      min: 1,
      max: 240,
      default: 10,
    },
    lastTokenNumber: {
      type: Number,
      required: true,
      min: 0,
      default: 0,
    },
    servingEntryId: {
      type: Schema.Types.ObjectId,
      ref: 'QueueEntry',
      default: null,
    },
    syncLockId: {
      type: String,
      default: null,
    },
    syncLockExpiresAt: {
      type: Date,
      default: null,
    },
  },
  { timestamps: true },
);

queueStateSchema.index(
  { doctor: 1, appointmentDate: 1 },
  { unique: true, name: 'unique_queue_state_doctor_date' },
);
queueStateSchema.index(
  { doctorId: 1, appointmentDate: 1 },
  { name: 'queue_state_doctor_code_date' },
);

const queueEntrySchema = new Schema<IQueueEntry>(
  {
    doctor: {
      type: Schema.Types.ObjectId,
      ref: 'Doctor',
      required: true,
    },
    doctorId: {
      type: String,
      required: true,
      trim: true,
    },
    doctorName: {
      type: String,
      trim: true,
    },
    appointmentId: {
      type: Schema.Types.ObjectId,
      ref: 'Appointment',
      required: true,
    },
    patient: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    appointmentDate: {
      type: String,
      required: true,
      trim: true,
    },
    tokenNumber: {
      type: Number,
      required: true,
      min: 1,
    },
    status: {
      type: String,
      required: true,
      enum: QUEUE_STATUSES,
      default: 'Waiting',
    },
    startedAt: {
      type: Date,
      default: null,
    },
    completedAt: {
      type: Date,
      default: null,
    },
    cancelledAt: {
      type: Date,
      default: null,
    },
    cancelledReason: {
      type: String,
      default: null,
      trim: true,
    },
  },
  { timestamps: true },
);

// One queue entry per appointment.
queueEntrySchema.index(
  { appointmentId: 1 },
  { unique: true, name: 'unique_queue_entry_appointment' },
);
// Sequential tokens are unique for each doctor/date queue.
queueEntrySchema.index(
  { doctor: 1, appointmentDate: 1, tokenNumber: 1 },
  { unique: true, name: 'unique_queue_token_doctor_date' },
);
// Supports doctor queue ordering and status filter queries.
queueEntrySchema.index(
  { doctor: 1, appointmentDate: 1, status: 1 },
  { name: 'queue_doctor_date_status' },
);
queueEntrySchema.index(
  { doctorId: 1, appointmentDate: 1 },
  { name: 'queue_doctor_code_date' },
);
queueEntrySchema.index(
  { patient: 1, appointmentDate: 1 },
  { name: 'queue_patient_date' },
);
queueEntrySchema.index({ status: 1 }, { name: 'queue_status' });
// Hard database guarantee: at most one patient in consultation per doctor/date.
queueEntrySchema.index(
  { doctor: 1, appointmentDate: 1 },
  {
    unique: true,
    partialFilterExpression: { status: 'In Consultation' },
    name: 'one_in_consultation_per_doctor_date',
  },
);

export const QueueState = model<IQueueState>('QueueState', queueStateSchema);
export const QueueEntry = model<IQueueEntry>('QueueEntry', queueEntrySchema);
