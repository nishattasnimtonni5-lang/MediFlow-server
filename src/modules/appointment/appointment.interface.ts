import type { Types } from 'mongoose';
import type { SlotMode } from '../slot/slot.interface.js';

export const APPOINTMENT_STATUSES = [
  'AwaitingPayment',
  'Pending',
  'Confirmed',
  'In-Progress',
  'Completed',
  'Cancelled',
] as const;

export type AppointmentStatus = (typeof APPOINTMENT_STATUSES)[number];

export const APPOINTMENT_ATTENDANCE_STATUSES = [
  'Pending',
  'Present',
  'Absent',
] as const;

export type AppointmentAttendanceStatus =
  (typeof APPOINTMENT_ATTENDANCE_STATUSES)[number];

export type AppointmentAttendanceMark = Exclude<
  AppointmentAttendanceStatus,
  'Pending'
>;

export interface IAppointment {
  patient: Types.ObjectId;
  doctor: Types.ObjectId;
  doctorId: string;
  slot?: Types.ObjectId | null;
  date: string;
  startTime: string;
  endTime: string;
  consultationFee: number;
  mode: SlotMode;
  status: AppointmentStatus;
  attendance: AppointmentAttendanceStatus;
  attendanceMarkedAt?: Date;
  cancelledAt?: Date;
  meetLink?: string | null;
  calendarEventId?: string | null;
  createdAt?: Date;
  updatedAt?: Date;
}

export interface AppointmentDoctorSummary {
  _id: Types.ObjectId;
  doctorId: string;
  name: string;
  specialization: string;
  qualification: string;
  hospital: string;
  profileImage: string;
}

export type AppointmentResponse = Omit<IAppointment, 'doctor' | 'calendarEventId'> & {
  doctor: AppointmentDoctorSummary | null;
};

export interface AppointmentPatientSummary {
  _id: Types.ObjectId;
  name: string;
}

export type DoctorQueueAppointmentResponse = Omit<
  IAppointment,
  'patient' | 'doctor' | 'calendarEventId'
> & {
  patient: AppointmentPatientSummary | null;
};
