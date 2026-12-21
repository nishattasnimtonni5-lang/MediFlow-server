import type { Types } from 'mongoose';
import AppError from '../../errors/AppError.js';
import type { IDoctor } from '../doctor/doctor.interface.js';
import { Doctor } from '../doctor/doctor.model.js';
import type {
  ISavedSpecialist,
  RemoveSavedSpecialistResponse,
  SavedSpecialistDoctor,
  SavedSpecialistResponse,
} from './wishlist.interface.js';
import { SavedSpecialist } from './wishlist.model.js';

type SavedSpecialistDocument = ISavedSpecialist & {
  _id: Types.ObjectId;
};

type DoctorDocument = IDoctor & { _id: Types.ObjectId };

const normalizeText = (value: unknown): string =>
  typeof value === 'string' ? value.trim() : '';

const toOptionalText = (value: unknown): string | null => {
  const text = normalizeText(value);
  return text.length > 0 ? text : null;
};

const toNumber = (value: unknown): number =>
  typeof value === 'number' && Number.isFinite(value) ? value : 0;

const toWishlistDoctor = (doctor: DoctorDocument): SavedSpecialistDoctor => ({
  id: String(doctor._id),
  doctorId: normalizeText(doctor.doctorId),
  name: normalizeText(doctor.name),
  specialization: normalizeText(doctor.specialization),
  qualification: normalizeText(doctor.qualification),
  experienceYears: toNumber(doctor.experienceYears),
  hospital: normalizeText(doctor.hospital),
  city: null,
  consultationFee: toNumber(doctor.consultationFee),
  profileImage: toOptionalText(doctor.profileImage),
  bio: toOptionalText(doctor.bio),
  phone: null,
  rating: toNumber(doctor.rating),
  reviewCount: toNumber(doctor.reviewCount),
  isVerified: doctor.isVerified === true,
  isFeatured: doctor.isFeatured === true,
});

const getSavedSpecialists = async (
  patientId: Types.ObjectId,
): Promise<SavedSpecialistResponse[]> => {
  const saved = await SavedSpecialist.find({ patient: patientId })
    .sort({ createdAt: -1 })
    .lean<SavedSpecialistDocument[]>();

  if (saved.length === 0) {
    return [];
  }

  const doctorObjectIds = saved.map((item) => item.doctor);
  const doctors = await Doctor.find({
    _id: { $in: doctorObjectIds },
    isVerified: true,
    isSuspended: { $ne: true },
  }).lean<DoctorDocument[]>();

  const doctorsById = new Map(
    doctors.map((doctor) => [String(doctor._id), doctor]),
  );

  return saved.flatMap((item) => {
    const doctor = doctorsById.get(String(item.doctor));
    if (!doctor) {
      return [];
    }

    return [
      {
        _id: String(item._id),
        doctorId: item.doctorId,
        savedAt: (item.createdAt ?? new Date()).toISOString(),
        doctor: toWishlistDoctor(doctor),
      },
    ];
  });
};

const addSavedSpecialist = async (
  patientId: Types.ObjectId,
  rawDoctorId: unknown,
): Promise<SavedSpecialistResponse> => {
  const doctorId = normalizeText(rawDoctorId);
  if (!doctorId) {
    throw new AppError(400, 'doctorId is required');
  }
  if (doctorId.length > 120) {
    throw new AppError(400, 'Invalid doctorId');
  }

  const doctor = await Doctor.findOne({
    doctorId,
    isVerified: true,
    isSuspended: { $ne: true },
  }).lean<DoctorDocument | null>();

  if (!doctor) {
    throw new AppError(404, 'Specialist not found or is not accepting bookings');
  }

  try {
    const saved = await SavedSpecialist.create({
      patient: patientId,
      doctor: doctor._id,
      doctorId: doctor.doctorId,
    });

    return {
      _id: String(saved._id),
      doctorId: doctor.doctorId,
      savedAt: (saved.createdAt ?? new Date()).toISOString(),
      doctor: toWishlistDoctor(doctor),
    };
  } catch (error) {
    const code = (error as { code?: number }).code;
    if (code === 11000) {
      const existing = await SavedSpecialist.findOne({
        patient: patientId,
        doctorId: doctor.doctorId,
      }).lean<SavedSpecialistDocument | null>();

      if (existing) {
        return {
          _id: String(existing._id),
          doctorId: existing.doctorId,
          savedAt: (existing.createdAt ?? new Date()).toISOString(),
          doctor: toWishlistDoctor(doctor),
        };
      }
    }
    throw error;
  }
};

const removeSavedSpecialist = async (
  patientId: Types.ObjectId,
  rawDoctorId: unknown,
): Promise<RemoveSavedSpecialistResponse> => {
  const doctorId = normalizeText(rawDoctorId);
  if (!doctorId) {
    throw new AppError(400, 'doctorId is required');
  }

  const result = await SavedSpecialist.deleteOne({
    patient: patientId,
    doctorId,
  });

  return { doctorId, removed: result.deletedCount > 0 };
};

export const wishlistService = {
  getSavedSpecialists,
  addSavedSpecialist,
  removeSavedSpecialist,
};
