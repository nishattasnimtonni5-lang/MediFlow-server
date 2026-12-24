import type { Types } from 'mongoose';
import type { AppointmentStatus } from '../appointment/appointment.interface.js';

export const DOCTOR_AVAILABILITY_STATUSES = [
  'Available',
  'Busy',
  'Offline',
] as const;

export type DoctorAvailabilityStatus =
  (typeof DOCTOR_AVAILABILITY_STATUSES)[number];

export type PublicDoctor = Pick<
  IDoctor,
  | 'doctorId'
  | 'name'
  | 'specialization'
  | 'qualification'
  | 'experienceYears'
  | 'hospital'
  | 'city'
  | 'consultationFee'
  | 'profileImage'
  | 'bio'
  | 'rating'
  | 'reviewCount'
  | 'isVerified'
  | 'isFeatured'
  | 'availabilityStatus'
> & { _id: Types.ObjectId };

export type DoctorSearchSortField =
  | 'rating'
  | 'consultationFee'
  | 'experienceYears'
  | 'name'
  | 'createdAt';

export interface DoctorSearchParams {
  department?: string;
  minFee?: number;
  maxFee?: number;
  location?: string;
  sortBy: DoctorSearchSortField;
  sortOrder: 'asc' | 'desc';
  page: number;
  limit: number;
  skip: number;
}

export interface DoctorSearchPagination {
  page: number;
  limit: number;
  skip: number;
  total: number;
  totalPages: number;
  hasNextPage: boolean;
  hasPreviousPage: boolean;
}

export interface DoctorSearchResponse {
  doctors: PublicDoctor[];
  pagination: DoctorSearchPagination;
}

export interface IDoctor {
  doctorId: string;
  email: string;
  userId: string;
  name: string;
  specialization: string;
  qualification: string;
  experienceYears: number;
  hospital: string;
  city: string;
  consultationFee: number;
  profileImage?: string;
  bio?: string;
  rating: number;
  reviewCount: number;
  isVerified: boolean;
  isFeatured: boolean;
  isClaimed: boolean;
  isSuspended?: boolean;
  availabilityStatus: DoctorAvailabilityStatus;
  availabilityUpdatedAt?: Date;
  createdAt?: Date;
  updatedAt?: Date;
}

export type DoctorAppointmentStatusCounts = Record<AppointmentStatus, number>;

export interface DoctorAnalyticsDailyStat {
  date: string;
  total: number;
}

export interface DoctorAnalyticsWeeklyStat {
  year: number;
  week: number;
  total: number;
}

export interface DoctorAnalyticsMonthlyStat {
  month: string;
  total: number;
}

export interface DoctorAnalyticsResponse {
  generatedAt: Date;
  patients: {
    totalUnique: number;
  };
  appointments: {
    total: number;
    byStatus: DoctorAppointmentStatusCounts;
    potentialRevenue: {
      amount: number;
      label: string;
      isActualCollectedRevenue: false;
    };
  };
  appointmentStatistics: {
    daily: DoctorAnalyticsDailyStat[];
    weekly: DoctorAnalyticsWeeklyStat[];
    monthly: DoctorAnalyticsMonthlyStat[];
  };
}
