import { isObjectIdOrHexString } from 'mongoose';
import type { Types } from 'mongoose';
import AppError from '../../errors/AppError.js';
import { Appointment } from '../appointment/appointment.model.js';
import { Prescription } from './prescription.model.js';
import type {
  IPrescription,
  PrescriptionPayload,
} from './prescription.interface.js';

type DoctorReference = {
  _id: Types.ObjectId;
  doctorId: string;
};

interface AppointmentReference {
  _id: Types.ObjectId;
  patient: Types.ObjectId;
}

const DUPLICATE_PRESCRIPTION_MESSAGE =
  'A prescription for this medicine already exists for this appointment';

const isDuplicateKeyError = (error: unknown): boolean => {
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    (error as { code?: unknown }).code === 11000
  );
};

const findDuplicatePrescription = async (
  appointmentId: Types.ObjectId,
  medicineName: string,
): Promise<boolean> => {
  const duplicate = await Prescription.findOne({
    appointment: appointmentId,
    medicineName,
  })
    .collation({ locale: 'en', strength: 2 })
    .select({ _id: 1 })
    .lean<{ _id: Types.ObjectId }>();

  return Boolean(duplicate);
};

const createPrescription = async (
  doctor: DoctorReference,
  payload: PrescriptionPayload,
): Promise<IPrescription> => {
  if (!isObjectIdOrHexString(payload.appointmentId)) {
    throw new AppError(400, 'Invalid appointment ID');
  }

  const appointment = await Appointment.findOne({
    _id: payload.appointmentId,
    doctor: doctor._id,
  })
    .select({ patient: 1 })
    .lean<AppointmentReference>();

  if (!appointment) {
    throw new AppError(404, 'Appointment not found');
  }

  if (
    await findDuplicatePrescription(appointment._id, payload.medicineName)
  ) {
    throw new AppError(409, DUPLICATE_PRESCRIPTION_MESSAGE);
  }

  try {
    const prescription = await Prescription.create({
      appointment: appointment._id,
      doctor: doctor._id,
      doctorId: doctor.doctorId,
      patient: appointment.patient,
      medicineName: payload.medicineName,
      dosage: payload.dosage,
      frequency: payload.frequency,
      duration: payload.duration,
      instructions: payload.instructions,
    });

    return prescription.toObject();
  } catch (error) {
    if (isDuplicateKeyError(error)) {
      throw new AppError(409, DUPLICATE_PRESCRIPTION_MESSAGE);
    }

    throw error;
  }
};

const getPrescriptionsByDoctor = async (
  doctorId: Types.ObjectId,
): Promise<IPrescription[]> => {
  return Prescription.find({ doctor: doctorId })
    .sort({ createdAt: -1, _id: -1 })
    .lean<IPrescription[]>();
};

const getPrescriptionsByPatient = async (
  patientId: Types.ObjectId,
): Promise<IPrescription[]> => {
  return Prescription.find({ patient: patientId })
    .sort({ createdAt: -1, _id: -1 })
    .lean<IPrescription[]>();
};

export const prescriptionService = {
  createPrescription,
  getPrescriptionsByDoctor,
  getPrescriptionsByPatient,
};
