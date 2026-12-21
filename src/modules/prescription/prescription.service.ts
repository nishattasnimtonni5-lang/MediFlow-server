import mongoose, { isObjectIdOrHexString } from 'mongoose';
import type { Types } from 'mongoose';
import AppError from '../../errors/AppError.js';
import { Appointment } from '../appointment/appointment.model.js';
import type { IAppointment } from '../appointment/appointment.interface.js';
import { Doctor } from '../doctor/doctor.model.js';
import type { IDoctor } from '../doctor/doctor.interface.js';
import { Prescription } from './prescription.model.js';
import type {
  IPrescription,
  IPrescriptionMedicine,
  PrescriptionAppointmentDetails,
  PrescriptionDoctorDetails,
  PrescriptionPatientDetails,
  PrescriptionPayload,
  PrescriptionResponse,
} from './prescription.interface.js';

type StoredPrescription = Omit<
  IPrescription,
  'appointment' | 'doctor' | 'patient'
> & {
  _id: Types.ObjectId;
  appointment: Types.ObjectId;
  doctor: Types.ObjectId;
  patient: Types.ObjectId;
};

type DoctorReference = {
  _id: Types.ObjectId;
  doctorId: string;
};

interface AppointmentReference {
  _id: Types.ObjectId;
  patient: Types.ObjectId;
  date: string;
  startTime: string;
  endTime: string;
  mode: string;
  status: string;
}

interface PatientUserDocument {
  _id: Types.ObjectId;
  name?: string;
  email?: string;
}

type DoctorDetailsDocument = Pick<
  IDoctor,
  | 'doctorId'
  | 'name'
  | 'specialization'
  | 'qualification'
  | 'hospital'
  | 'profileImage'
  | 'email'
> & { _id: Types.ObjectId };

type AppointmentDetailsDocument = Pick<
  IAppointment,
  'date' | 'startTime' | 'endTime' | 'mode' | 'status'
> & { _id: Types.ObjectId };

let legacyIndexCleanupPromise: Promise<void> | null = null;

const getMongoErrorCode = (error: unknown): number | undefined => {
  if (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    typeof (error as { code?: unknown }).code === 'number'
  ) {
    return (error as { code: number }).code;
  }
  return undefined;
};

const isDuplicateKeyError = (error: unknown): boolean =>
  getMongoErrorCode(error) === 11000;

/**
 * The previous single-medicine schema had a unique index on
 * { appointment, medicineName }. Multi-medicine prescriptions no longer use
 * that constraint, so remove the stale index once per process.
 */
const ensureLegacyMedicineIndexRemoved = async (): Promise<void> => {
  if (!legacyIndexCleanupPromise) {
    legacyIndexCleanupPromise = (async () => {
      try {
        const indexes = await Prescription.collection.indexes();
        const legacyIndex = indexes.find(
          (index) => index.name === 'appointment_1_medicineName_1',
        );
        if (legacyIndex?.name) {
          await Prescription.collection.dropIndex(legacyIndex.name);
        }
      } catch (error) {
        const code = getMongoErrorCode(error);
        if (code === 26 || code === 27) {
          // Collection or index does not exist yet.
          return;
        }
        legacyIndexCleanupPromise = null;
        console.warn(
          '[prescription] Unable to drop legacy medicine unique index:',
          error instanceof Error ? error.message : error,
        );
      }
    })();
  }

  return legacyIndexCleanupPromise;
};

const resolveMedicines = (
  prescription: IPrescription,
): IPrescriptionMedicine[] => {
  const rawMedicines = Array.isArray(prescription.medicines)
    ? prescription.medicines
    : [];
  const normalized: IPrescriptionMedicine[] = [];

  for (const medicine of rawMedicines) {
    const name =
      typeof medicine?.name === 'string' ? medicine.name.trim() : '';
    if (!name) {
      continue;
    }

    normalized.push({
      name,
      dosage: typeof medicine?.dosage === 'string' ? medicine.dosage.trim() : '',
      frequency:
        typeof medicine?.frequency === 'string'
          ? medicine.frequency.trim()
          : '',
      duration:
        typeof medicine?.duration === 'string' ? medicine.duration.trim() : '',
      instructions:
        typeof medicine?.instructions === 'string'
          ? medicine.instructions.trim()
          : '',
    });
  }

  if (normalized.length > 0) {
    return normalized;
  }

  if (typeof prescription.medicineName === 'string' && prescription.medicineName.trim()) {
    return [
      {
        name: prescription.medicineName.trim(),
        dosage: (prescription.dosage ?? '').trim(),
        frequency: (prescription.frequency ?? '').trim(),
        duration: (prescription.duration ?? '').trim(),
        instructions: (prescription.instructions ?? '').trim(),
      },
    ];
  }

  return [];
};

const enrichPrescriptions = async (
  documents: StoredPrescription[],
): Promise<PrescriptionResponse[]> => {
  if (documents.length === 0) {
    return [];
  }

  const doctorIds = [
    ...new Map(
      documents.map((document) => [String(document.doctor), document.doctor]),
    ).values(),
  ];
  const patientIds = [
    ...new Map(
      documents.map((document) => [String(document.patient), document.patient]),
    ).values(),
  ];
  const appointmentIds = [
    ...new Map(
      documents.map((document) => [
        String(document.appointment),
        document.appointment,
      ]),
    ).values(),
  ];

  const [doctors, users, appointments] = await Promise.all([
    Doctor.find({ _id: { $in: doctorIds } })
      .select({
        doctorId: 1,
        name: 1,
        specialization: 1,
        qualification: 1,
        hospital: 1,
        profileImage: 1,
        email: 1,
      })
      .lean<DoctorDetailsDocument[]>(),
    mongoose.connection
      .collection('user')
      .find<PatientUserDocument>(
        { _id: { $in: patientIds } },
        { projection: { _id: 1, name: 1, email: 1 } },
      )
      .toArray(),
    Appointment.find({ _id: { $in: appointmentIds } })
      .select({ date: 1, startTime: 1, endTime: 1, mode: 1, status: 1 })
      .lean<AppointmentDetailsDocument[]>(),
  ]);

  const doctorsById = new Map<string, PrescriptionDoctorDetails>(
    doctors.map((doctor) => [
      String(doctor._id),
      {
        _id: String(doctor._id),
        doctorId: doctor.doctorId,
        name: doctor.name,
        specialization: doctor.specialization,
        qualification: doctor.qualification,
        hospital: doctor.hospital,
        profileImage: doctor.profileImage ?? '',
        email: doctor.email ?? '',
      },
    ]),
  );

  const patientsById = new Map<string, PrescriptionPatientDetails>(
    users.map((user) => [
      String(user._id),
      {
        _id: String(user._id),
        name: user.name ?? '',
        email: user.email ?? '',
      },
    ]),
  );

  const appointmentsById = new Map<string, PrescriptionAppointmentDetails>(
    appointments.map((appointment) => [
      String(appointment._id),
      {
        _id: String(appointment._id),
        date: appointment.date,
        startTime: appointment.startTime,
        endTime: appointment.endTime,
        mode: appointment.mode,
        status: appointment.status,
      },
    ]),
  );

  return documents.map((document) => {
    const medicines = resolveMedicines(document);
    const primary = medicines[0];

    return {
      _id: String(document._id),
      appointment: String(document.appointment),
      doctor: String(document.doctor),
      doctorId: document.doctorId,
      patient: String(document.patient),
      diagnosis: (document.diagnosis ?? '').trim(),
      medicines,
      advice: (document.advice ?? '').trim(),
      followUpDate: document.followUpDate?.trim() || null,
      medicineName: primary?.name ?? document.medicineName ?? '',
      dosage: primary?.dosage ?? document.dosage ?? '',
      frequency: primary?.frequency ?? document.frequency ?? '',
      duration: primary?.duration ?? document.duration ?? '',
      instructions: primary?.instructions ?? document.instructions ?? '',
      createdAt: document.createdAt,
      updatedAt: document.updatedAt,
      doctorDetails: doctorsById.get(String(document.doctor)) ?? null,
      patientDetails: patientsById.get(String(document.patient)) ?? null,
      appointmentDetails:
        appointmentsById.get(String(document.appointment)) ?? null,
    };
  });
};

const createPrescription = async (
  doctor: DoctorReference,
  payload: PrescriptionPayload,
): Promise<PrescriptionResponse> => {
  if (!isObjectIdOrHexString(payload.appointmentId)) {
    throw new AppError(400, 'Invalid appointment ID');
  }

  const appointment = await Appointment.findOne({
    _id: payload.appointmentId,
    doctor: doctor._id,
  })
    .select({ patient: 1, date: 1, startTime: 1, endTime: 1, mode: 1, status: 1 })
    .lean<AppointmentReference>();

  if (!appointment) {
    throw new AppError(404, 'Appointment not found');
  }

  await ensureLegacyMedicineIndexRemoved();

  const primary = payload.medicines[0];

  try {
    const prescription = await Prescription.create({
      appointment: appointment._id,
      doctor: doctor._id,
      doctorId: doctor.doctorId,
      patient: appointment.patient,
      diagnosis: payload.diagnosis,
      medicines: payload.medicines,
      advice: payload.advice,
      followUpDate: payload.followUpDate ?? '',
      medicineName: primary.name,
      dosage: primary.dosage,
      frequency: primary.frequency,
      duration: primary.duration,
      instructions: primary.instructions,
    });

    const [result] = await enrichPrescriptions([
      prescription.toObject() as StoredPrescription,
    ]);
    return result;
  } catch (error) {
    if (isDuplicateKeyError(error)) {
      throw new AppError(
        409,
        'Unable to save the prescription because of a conflicting record. Please try again.',
      );
    }
    throw error;
  }
};

const getPrescriptionsByDoctor = async (
  doctorId: Types.ObjectId,
): Promise<PrescriptionResponse[]> => {
  const prescriptions = await Prescription.find({ doctor: doctorId })
    .sort({ createdAt: -1, _id: -1 })
    .lean<StoredPrescription[]>();

  return enrichPrescriptions(prescriptions);
};

const getPrescriptionsByPatient = async (
  patientId: Types.ObjectId,
): Promise<PrescriptionResponse[]> => {
  const prescriptions = await Prescription.find({ patient: patientId })
    .sort({ createdAt: -1, _id: -1 })
    .lean<StoredPrescription[]>();

  return enrichPrescriptions(prescriptions);
};

const getPrescriptionByIdForDoctor = async (
  doctorId: Types.ObjectId,
  prescriptionId: string,
): Promise<PrescriptionResponse> => {
  if (!isObjectIdOrHexString(prescriptionId)) {
    throw new AppError(400, 'Invalid prescription ID');
  }

  const prescription = await Prescription.findOne({
    _id: prescriptionId,
    doctor: doctorId,
  }).lean<StoredPrescription>();

  if (!prescription) {
    throw new AppError(404, 'Prescription not found');
  }

  const [result] = await enrichPrescriptions([prescription]);
  return result;
};

const getPrescriptionByIdForPatient = async (
  patientId: Types.ObjectId,
  prescriptionId: string,
): Promise<PrescriptionResponse> => {
  if (!isObjectIdOrHexString(prescriptionId)) {
    throw new AppError(400, 'Invalid prescription ID');
  }

  const prescription = await Prescription.findOne({
    _id: prescriptionId,
    patient: patientId,
  }).lean<StoredPrescription>();

  if (!prescription) {
    throw new AppError(404, 'Prescription not found');
  }

  const [result] = await enrichPrescriptions([prescription]);
  return result;
};

export const prescriptionService = {
  createPrescription,
  getPrescriptionsByDoctor,
  getPrescriptionsByPatient,
  getPrescriptionByIdForDoctor,
  getPrescriptionByIdForPatient,
};
