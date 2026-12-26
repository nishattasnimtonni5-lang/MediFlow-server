import mongoose, { type Types } from 'mongoose';
import AppError from '../../errors/AppError.js';
import { Appointment } from '../appointment/appointment.model.js';
import { Doctor } from './doctor.model.js';
import type { IDoctor } from './doctor.interface.js';
import { DoctorRating } from './doctor-rating.model.js';

export interface DoctorRatingResult {
  rating: number;
  reviewCount: number;
  yourRating: number;
}

export function calculateUpdatedRating(
  currentRating: number,
  currentReviewCount: number,
  newRating: number,
): Pick<DoctorRatingResult, 'rating' | 'reviewCount'> {
  const reviewCount = currentReviewCount + 1;
  return {
    rating: (currentRating * currentReviewCount + newRating) / reviewCount,
    reviewCount,
  };
}

export async function submitDoctorRating(
  doctorId: string,
  patientId: Types.ObjectId,
  rating: number,
): Promise<DoctorRatingResult> {
  const dbSession = await mongoose.startSession();
  let result!: DoctorRatingResult;

  try {
    await dbSession.withTransaction(async () => {
      const doctor = await Doctor.findOne({
        doctorId,
        isVerified: true,
        isSuspended: { $ne: true },
      })
        .select({ rating: 1, reviewCount: 1 })
        .session(dbSession)
        .lean<Pick<IDoctor, 'rating' | 'reviewCount'> & { _id: Types.ObjectId }>();

      if (!doctor) {
        throw new AppError(404, 'Doctor not found');
      }

      const appointments = await Appointment.find({
        doctor: doctor._id,
        patient: patientId,
        status: 'Completed',
        attendance: { $ne: 'Absent' },
      })
        .select({ _id: 1 })
        .sort({ date: -1, startTime: -1, _id: -1 })
        .session(dbSession)
        .lean<Array<{ _id: Types.ObjectId }>>();

      if (appointments.length === 0) {
        throw new AppError(
          403,
          'A completed appointment is required before rating this doctor',
        );
      }

      const previousRatings = await DoctorRating.find({
        doctor: doctor._id,
        patient: patientId,
      })
        .select({ appointment: 1 })
        .session(dbSession)
        .lean<Array<{ appointment: Types.ObjectId }>>();
      const ratedAppointmentIds = new Set(
        previousRatings.map((review) => String(review.appointment)),
      );
      const appointment = appointments.find(
        (candidate) => !ratedAppointmentIds.has(String(candidate._id)),
      );

      if (!appointment) {
        throw new AppError(
          409,
          'You have already rated all completed appointments with this doctor',
        );
      }

      await new DoctorRating({
        doctor: doctor._id,
        patient: patientId,
        appointment: appointment._id,
        rating,
      }).save({ session: dbSession });

      const updatedRating = calculateUpdatedRating(
        Number.isFinite(doctor.rating) ? doctor.rating : 0,
        Number.isInteger(doctor.reviewCount) && doctor.reviewCount >= 0
          ? doctor.reviewCount
          : 0,
        rating,
      );
      const update = await Doctor.updateOne(
        { _id: doctor._id },
        { $set: updatedRating },
        { session: dbSession },
      );

      if (update.matchedCount !== 1) {
        throw new AppError(404, 'Doctor not found');
      }

      result = { ...updatedRating, yourRating: rating };
    });

    return result;
  } catch (error) {
    if (
      error !== null &&
      typeof error === 'object' &&
      'code' in error &&
      error.code === 11000
    ) {
      throw new AppError(409, 'This appointment has already been rated');
    }
    throw error;
  } finally {
    await dbSession.endSession();
  }
}
