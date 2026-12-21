import type { Types } from 'mongoose';
import { Doctor } from '../doctor/doctor.model.js';
import { doctorService } from '../doctor/doctor.service.js';
import { Payment } from '../payment/payment.model.js';
import type { AppointmentStatus } from '../appointment/appointment.interface.js';
import type {
  OperatorAnalyticsResponse,
  OperatorDoctorRatingStat,
} from './analytics.interface.js';

interface RevenueAggregationRow {
  amount: number;
  currency: string;
  paidPaymentCount: number;
}

interface DoctorRatingAggregationRow {
  doctorId: string;
  name: string;
  specialization: string;
  averageRating: number;
  reviewCount: number;
}

const EMPTY_REVENUE: RevenueAggregationRow = {
  amount: 0,
  currency: 'usd',
  paidPaymentCount: 0,
};

// Only appointments that were actually fulfilled count toward collected revenue.
const REVENUE_APPOINTMENT_STATUSES: AppointmentStatus[] = [
  'Confirmed',
  'In-Progress',
  'Completed',
];

/**
 * Collected consultation revenue for one doctor.
 *
 * Only payments in `paid` status are counted (so pending, failed, and
 * refunded payments are excluded), and the linked appointment must be
 * Confirmed, In-Progress, or Completed. Every other appointment status
 * (AwaitingPayment, Pending, Cancelled) is excluded after joining to the
 * Appointment collection. `Payment.amountTotal` is stored in the smallest
 * currency unit (cents), so it is divided by 100 in the `$project` stage.
 */
const getConsultationRevenue = async (
  doctorId: Types.ObjectId,
): Promise<RevenueAggregationRow> => {
  const rows = await Payment.aggregate<RevenueAggregationRow>([
    {
      $match: {
        doctor: doctorId,
        status: 'paid',
      },
    },
    {
      $lookup: {
        from: 'appointments',
        localField: 'appointment',
        foreignField: '_id',
        as: 'appointmentDoc',
      },
    },
    { $unwind: '$appointmentDoc' },
    {
      $match: {
        'appointmentDoc.status': { $in: REVENUE_APPOINTMENT_STATUSES },
      },
    },
    {
      $group: {
        _id: null,
        totalMinorUnits: { $sum: '$amountTotal' },
        paidPaymentCount: { $sum: 1 },
        currency: { $first: '$currency' },
      },
    },
    {
      $project: {
        _id: 0,
        amount: {
          $round: [{ $divide: ['$totalMinorUnits', 100] }, 2],
        },
        currency: 1,
        paidPaymentCount: 1,
      },
    },
  ]);

  return rows[0] ?? EMPTY_REVENUE;
};

/**
 * Average patient ratings grouped by doctor across all doctors.
 *
 * Ratings are denormalized on the Doctor document (`rating` is the
 * current average patient rating and `reviewCount` the number of ratings),
 * because the backend has no separate Review collection. Only public
 * directory-style fields are projected; contact/account fields are omitted.
 */
const getRatingsByDoctor = async (): Promise<OperatorDoctorRatingStat[]> => {
  const rows = await Doctor.aggregate<DoctorRatingAggregationRow>([
    {
      $group: {
        _id: {
          doctorId: '$doctorId',
          name: '$name',
          specialization: '$specialization',
        },
        averageRating: { $avg: '$rating' },
        reviewCount: { $sum: '$reviewCount' },
      },
    },
    {
      $project: {
        _id: 0,
        doctorId: '$_id.doctorId',
        name: '$_id.name',
        specialization: '$_id.specialization',
        averageRating: { $round: ['$averageRating', 2] },
        reviewCount: 1,
      },
    },
    { $sort: { averageRating: -1, reviewCount: -1, doctorId: 1 } },
  ]);

  return rows;
};

const getOperatorAnalytics = async (
  doctorId: Types.ObjectId,
): Promise<OperatorAnalyticsResponse> => {
  const [appointmentAnalytics, revenue, ratingsByDoctor] = await Promise.all([
    doctorService.getAnalytics(doctorId),
    getConsultationRevenue(doctorId),
    getRatingsByDoctor(),
  ]);

  return {
    generatedAt: new Date(),
    consultationRevenue: {
      amount: revenue.amount,
      currency: revenue.currency.toUpperCase(),
      paidPaymentCount: revenue.paidPaymentCount,
      label:
        'Collected consultation revenue from paid payments for confirmed, in-progress, or completed appointments',
      isActualCollectedRevenue: true,
    },
    monthlyAppointments: appointmentAnalytics.appointmentStatistics.monthly,
    ratingsByDoctor,
  };
};

export const analyticsService = {
  getOperatorAnalytics,
};
