import type { AppointmentStatus } from '../appointment/appointment.interface.js';

export interface IDoctor {
  doctorId: string;
  email: string;
  userId: string;
  name: string;
  specialization: string;
  qualification: string;
  experienceYears: number;
  hospital: string;
  consultationFee: number;
  profileImage?: string;
  bio?: string;
  rating: number;
  reviewCount: number;
  isVerified: boolean;
  isFeatured: boolean;
  isClaimed: boolean;
  isSuspended?: boolean;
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
