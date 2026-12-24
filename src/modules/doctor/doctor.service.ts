import type { QueryFilter, SortOrder, Types } from 'mongoose';
import AppError from '../../errors/AppError.js';
import { Appointment } from '../appointment/appointment.model.js';
import {
  APPOINTMENT_STATUSES,
  type AppointmentStatus,
} from '../appointment/appointment.interface.js';
import {
  DOCTOR_AVAILABILITY_STATUSES,
  type DoctorAvailabilityStatus,
} from './doctor.interface.js';
import type {
  DoctorAnalyticsResponse,
  DoctorAppointmentStatusCounts,
  DoctorSearchParams,
  DoctorSearchResponse,
  IDoctor,
  PublicDoctor,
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

const PUBLIC_DOCTOR_FIELDS =
  'doctorId name specialization qualification experienceYears hospital city consultationFee profileImage bio rating reviewCount isVerified isFeatured availabilityStatus';

const escapeRegex = (value: string): string => {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
};

const searchDoctors = async (
  params: DoctorSearchParams,
): Promise<DoctorSearchResponse> => {
  const filter: Record<string, unknown> = {
    isVerified: true,
    isSuspended: { $ne: true },
    doctorId: { $nin: ['', null] },
  };

  if (params.department) {
    filter.specialization = {
      $regex: escapeRegex(params.department),
      $options: 'i',
    };
  }

  if (params.location) {
    const locationRegex = {
      $regex: escapeRegex(params.location),
      $options: 'i',
    };
    filter.$or = [
      { city: locationRegex },
      { hospital: locationRegex },
    ];
  }

  if (params.minFee !== undefined || params.maxFee !== undefined) {
    const feeFilter: Record<string, number> = {};
    if (params.minFee !== undefined) {
      feeFilter.$gte = params.minFee;
    }
    if (params.maxFee !== undefined) {
      feeFilter.$lte = params.maxFee;
    }
    filter.consultationFee = feeFilter;
  }

  const direction: SortOrder = params.sortOrder === 'asc' ? 1 : -1;
  const sort: Record<string, SortOrder> = {
    [params.sortBy]: direction,
  };
  if (params.sortBy !== 'name') {
    sort.name = 1;
  }
  sort._id = 1;

  const [doctors, total] = await Promise.all([
    Doctor.find(filter as QueryFilter<IDoctor>)
      .sort(sort)
      .skip(params.skip)
      .limit(params.limit)
      .select(PUBLIC_DOCTOR_FIELDS)
      .lean<PublicDoctor[]>(),
    Doctor.countDocuments(filter as QueryFilter<IDoctor>),
  ]);

  const totalPages = total === 0 ? 0 : Math.ceil(total / params.limit);

  return {
    doctors,
    pagination: {
      page: params.page,
      limit: params.limit,
      skip: params.skip,
      total,
      totalPages,
      hasNextPage: params.skip + doctors.length < total,
      hasPreviousPage: params.skip > 0,
    },
  };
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

const getVerifiedSpecializations = async (): Promise<string[]> => {
  const raw: unknown[] = await Doctor.distinct('specialization', {
    isVerified: true,
    isSuspended: { $ne: true },
    doctorId: { $nin: ['', null] },
    specialization: { $type: 'string', $ne: '' },
  });

  const unique = new Map<string, string>();
  for (const value of raw) {
    if (typeof value !== 'string') {
      continue;
    }
    const trimmed = value.trim();
    if (!trimmed || trimmed.length > 100) {
      continue;
    }
    const key = trimmed.toLowerCase();
    if (!unique.has(key)) {
      unique.set(key, trimmed);
    }
  }

  return [...unique.values()].sort((a, b) => a.localeCompare(b));
};

const getVerifiedDoctorsByDepartment = async (
  department: string,
  limit = 3,
): Promise<PublicDoctor[]> => {
  const trimmed = department.trim();
  if (!trimmed) {
    return [];
  }

  const safeLimit = Math.min(Math.max(Math.trunc(limit), 1), 5);
  const filter: Record<string, unknown> = {
    isVerified: true,
    isSuspended: { $ne: true },
    doctorId: { $nin: ['', null] },
    specialization: {
      $regex: `^${escapeRegex(trimmed)}$`,
      $options: 'i',
    },
  };

  return Doctor.find(filter as QueryFilter<IDoctor>)
    .sort({
      rating: -1,
      reviewCount: -1,
      experienceYears: -1,
      name: 1,
      _id: 1,
    })
    .limit(safeLimit)
    .select(PUBLIC_DOCTOR_FIELDS)
    .lean<PublicDoctor[]>();
};

const updateAvailabilityStatus = async (
  doctorId: Types.ObjectId,
  status: DoctorAvailabilityStatus,
): Promise<IDoctor> => {
  const updated = await Doctor.findByIdAndUpdate(
    doctorId,
    {
      $set: {
        availabilityStatus: status,
        availabilityUpdatedAt: new Date(),
      },
    },
    { new: true, runValidators: true },
  ).lean<IDoctor>();

  if (!updated) {
    throw new AppError(404, 'Doctor not found');
  }

  return updated;
};

export const doctorService = {
  getFeaturedDoctors,
  searchDoctors,
  getAnalytics,
  getVerifiedSpecializations,
  getVerifiedDoctorsByDepartment,
  updateAvailabilityStatus,
};
