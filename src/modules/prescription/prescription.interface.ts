import type { Types } from 'mongoose';

export interface IPrescription {
  appointment: Types.ObjectId;
  doctor: Types.ObjectId;
  doctorId: string;
  patient: Types.ObjectId;
  medicineName: string;
  dosage: string;
  frequency: string;
  duration: string;
  instructions: string;
  createdAt?: Date;
  updatedAt?: Date;
}

export interface PrescriptionPayload {
  appointmentId: string;
  medicineName: string;
  dosage: string;
  frequency: string;
  duration: string;
  instructions: string;
}
