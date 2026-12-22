import { Schema, model } from 'mongoose';
import { SLOT_MODES } from '../slot/slot.interface.js';
import {
  APPOINTMENT_ATTENDANCE_STATUSES,
  APPOINTMENT_STATUSES,
  type IAppointment,
} from './appointment.interface.js';

const appointmentSchema = new Schema<IAppointment>(
  {
    patient: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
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
    slot: {
      type: Schema.Types.ObjectId,
      ref: 'Slot',
      default: null,
    },
    date: {
      type: String,
      required: true,
      trim: true,
    },
    startTime: {
      type: String,
      required: true,
      trim: true,
    },
    endTime: {
      type: String,
      required: true,
      trim: true,
    },
    consultationFee: {
      type: Number,
      required: true,
      min: 0,
    },
    mode: {
      type: String,
      required: true,
      enum: SLOT_MODES,
    },
    status: {
      type: String,
      required: true,
      enum: APPOINTMENT_STATUSES,
      default: 'Pending',
    },
    attendance: {
      type: String,
      required: true,
      enum: APPOINTMENT_ATTENDANCE_STATUSES,
      default: 'Pending',
    },
    attendanceMarkedAt: {
      type: Date,
    },
    cancelledAt: {
      type: Date,
    },
    meetLink: {
      type: String,
      default: null,
    },
    calendarEventId: {
      type: String,
      default: null,
    },
  },
  {
    timestamps: true,
  },
);

appointmentSchema.index({ patient: 1, date: 1, startTime: 1 });
appointmentSchema.index({ doctor: 1, date: 1 });

export const Appointment = model<IAppointment>(
  'Appointment',
  appointmentSchema,
);
