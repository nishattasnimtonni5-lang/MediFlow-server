import type { Types } from 'mongoose';

export const PRESCRIPTION_MAX_MEDICINES = 20;

export interface IPrescriptionMedicine {
  name: string;
  dosage: string;
  frequency: string;
  duration: string;
  instructions: string;
}

export interface IPrescription {
  appointment: Types.ObjectId;
  doctor: Types.ObjectId;
  doctorId: string;
  patient: Types.ObjectId;
  diagnosis?: string;
  medicines?: IPrescriptionMedicine[];
  advice?: string;
  followUpDate?: string;
  /**
   * Legacy flat medicine fields from records created before multi-medicine
   * prescriptions were supported. They remain optional so old documents still
   * load and are kept in sync with the first medicine on new records.
   */
  medicineName?: string;
  dosage?: string;
  frequency?: string;
  duration?: string;
  instructions?: string;
  createdAt?: Date;
  updatedAt?: Date;
}

export interface PrescriptionPayload {
  appointmentId: string;
  diagnosis: string;
  medicines: IPrescriptionMedicine[];
  advice: string;
  followUpDate?: string;
}

export interface PrescriptionDoctorDetails {
  _id: string;
  doctorId: string;
  name: string;
  specialization: string;
  qualification: string;
  hospital: string;
  profileImage: string;
  email: string;
}

export interface PrescriptionPatientDetails {
  _id: string;
  name: string;
  email: string;
}

export interface PrescriptionAppointmentDetails {
  _id: string;
  date: string;
  startTime: string;
  endTime: string;
  mode: string;
  status: string;
}

export interface PrescriptionResponse {
  _id: string;
  appointment: string;
  doctor: string;
  doctorId: string;
  patient: string;
  diagnosis: string;
  medicines: IPrescriptionMedicine[];
  advice: string;
  followUpDate: string | null;
  medicineName: string;
  dosage: string;
  frequency: string;
  duration: string;
  instructions: string;
  createdAt?: Date;
  updatedAt?: Date;
  doctorDetails: PrescriptionDoctorDetails | null;
  patientDetails: PrescriptionPatientDetails | null;
  appointmentDetails: PrescriptionAppointmentDetails | null;
}
