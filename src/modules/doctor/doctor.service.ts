import type { Types } from 'mongoose';
import { Appointment } from '../appointment/appointment.model.js';
import {
  APPOINTMENT_STATUSES,
  type AppointmentStatus,
} from '../appointment/appointment.interface.js';
import type {
  DoctorAnalyticsResponse,
  DoctorAppointmentStatusCounts,
  IDoctor,
} from './doctor.interface.js';
import { Doctor } from './doctor.model.js';

interface DoctorAppointmentAnalyticsFacets {
  totals: Array<{
    totalAppointments: number;
    totalConsultationFees: number;
  }>;
  byStatus: Array<{
    _id: AppointmentStatus;
    count: number;
  }>;
  patients: Array<{
    totalUnique: number;
  }>;
  daily: Array<{
    _id: string;
    total: number;
  }>;
  weekly: Array<{
    _id: {
      year: number;
      week: number;
    };
    total: number;
  }>;
  monthly: Array<{
    _id: string;
    total: number;
  }>;
}

const getFeaturedDoctors = async (limit = 6): Promise<IDoctor[]> => {
  return Doctor.find({
    isVerified: true,
    isFeatured: true,
  })
    .sort({ rating: -1, reviewCount: -1, createdAt: -1 })
    .limit(limit)
    .lean<IDoctor[]>();
};

const createEmptyStatusCounts = (): DoctorAppointmentStatusCounts => {
  const counts = {} as DoctorAppointmentStatusCounts;

  for (const status of APPOINTMENT_STATUSES) {
    counts[status] = 0;
  }

  return counts;
};

const getAnalytics = async (
  doctorId: Types.ObjectId,
): Promise<DoctorAnalyticsResponse> => {
  const [facets] = await Appointment.aggregate<DoctorAppointmentAnalyticsFacets>([
    {
      $match: {
        doctor: doctorId,
      },
    },
    {
      $facet: {
        totals: [
          {
            $group: {
              _id: null,
              totalAppointments: { $sum: 1 },
              totalConsultationFees: { $sum: '$consultationFee' },
            },
          },
        ],
        byStatus: [
          {
            $group: {
              _id: '$status',
              count: { $sum: 1 },
            },
          },
        ],
        patients: [
          { $match: { patient: { $ne: null } } },
          { $group: { _id: '$patient' } },
          { $count: 'totalUnique' },
        ],
        daily: [
          { $match: { date: { $type: 'string' } } },
          {
            $group: {
              _id: '$date',
              total: { $sum: 1 },
            },
          },
          { $sort: { _id: 1 } },
        ],
        weekly: [
          { $match: { date: { $type: 'string' } } },
          {
            $addFields: {
              appointmentDate: {
                $dateFromString: {
                  dateString: '$date',
                  onError: null,
                },
              },
            },
          },
          { $match: { appointmentDate: { $ne: null } } },
          {
            $group: {
              _id: {
                year: { $isoWeekYear: '$appointmentDate' },
                week: { $isoWeek: '$appointmentDate' },
              },
              total: { $sum: 1 },
            },
          },
          { $sort: { '_id.year': 1, '_id.week': 1 } },
        ],
        monthly: [
          { $match: { date: { $type: 'string' } } },
          {
            $addFields: {
              appointmentDate: {
                $dateFromString: {
                  dateString: '$date',
                  onError: null,
                },
              },
            },
          },
          { $match: { appointmentDate: { $ne: null } } },
          {
            $group: {
              _id: {
                $dateToString: {
                  format: '%Y-%m',
                  date: '$appointmentDate',
                },
              },
              total: { $sum: 1 },
            },
          },
          { $sort: { _id: 1 } },
        ],
      },
    },
  ]);

  const totals = facets?.totals[0] ?? {
    totalAppointments: 0,
    totalConsultationFees: 0,
  };

  const appointmentsByStatus = createEmptyStatusCounts();
  for (const row of facets?.byStatus ?? []) {
    if ((APPOINTMENT_STATUSES as readonly string[]).includes(row._id)) {
      appointmentsByStatus[row._id] = row.count;
    }
  }

  const totalUniquePatients = facets?.patients[0]?.totalUnique ?? 0;

  const daily = (facets?.daily ?? []).map((row) => ({
    date: row._id,
    total: row.total,
  }));

  const weekly = (facets?.weekly ?? []).map((row) => ({
    year: row._id.year,
    week: row._id.week,
    total: row.total,
  }));

  const monthly = (facets?.monthly ?? []).map((row) => ({
    month: row._id,
    total: row.total,
  }));

  return {
    generatedAt: new Date(),
    patients: {
      totalUnique: totalUniquePatients,
    },
    appointments: {
      total: totals.totalAppointments,
      byStatus: appointmentsByStatus,
      potentialRevenue: {
        amount: totals.totalConsultationFees,
        label:
          'Potential consultation-fee total from appointments — not actual collected revenue',
        isActualCollectedRevenue: false,
      },
    },
    appointmentStatistics: {
      daily,
      weekly,
      monthly,
    },
  };
};

export const doctorService = {
  getFeaturedDoctors,
  getAnalytics,
};
