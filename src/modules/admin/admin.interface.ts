import type { Types } from 'mongoose';
import type { IAppointment, AppointmentStatus } from '../appointment/appointment.interface.js';
import type { IDoctor } from '../doctor/doctor.interface.js';

export interface AdminDoctorFilters {
  search?: string;
  isVerified?: boolean;
  isSuspended?: boolean;
}

export interface AdminPatientFilters {
  search?: string;
  isSuspended?: boolean;
}

export interface AdminAppointmentFilters {
  date?: string;
  status?: AppointmentStatus;
}

export interface LinkedUserAccount {
  _id: Types.ObjectId;
  name: string;
  email: string;
  role: string;
  emailVerified: boolean;
  isSuspended: boolean;
  createdAt?: Date;
  updatedAt?: Date;
}

export type AdminDoctorResponse = Omit<IDoctor, 'isSuspended'> & {
  _id: Types.ObjectId;
  isSuspended: boolean;
};

export type AdminDoctorDetailResponse = AdminDoctorResponse & {
  account: LinkedUserAccount | null;
};

export interface AdminPatientResponse {
  _id: Types.ObjectId;
  name: string;
  email: string;
  emailVerified: boolean;
  role: 'patient';
  image: string | null;
  isSuspended: boolean;
  createdAt?: Date;
  updatedAt?: Date;
}

export interface AdminAppointmentDoctorSummary {
  _id: Types.ObjectId;
  doctorId: string;
  name: string;
  specialization: string;
  hospital: string;
  isVerified: boolean;
  isSuspended: boolean;
}

export interface AdminAppointmentPatientSummary {
  _id: Types.ObjectId;
  name: string;
  email: string;
}

export type AdminAppointmentResponse = Omit<
  IAppointment,
  'patient' | 'doctor'
> & {
  _id: Types.ObjectId;
  doctor: AdminAppointmentDoctorSummary | null;
  patient: AdminAppointmentPatientSummary | null;
};

export type AdminAppointmentStatusCounts = Record<AppointmentStatus, number>;

export interface AdminAppointmentDailyStat {
  date: string;
  total: number;
}

export interface AdminAppointmentWeeklyStat {
  year: number;
  week: number;
  total: number;
}

export interface AdminAppointmentMonthlyStat {
  month: string;
  total: number;
}

export interface AdminSpecializationStat {
  specialization: string;
  doctorCount: number;
  appointmentCount: number;
}

export interface AdminAnalyticsResponse {
  generatedAt: Date;
  patients: {
    totalRegistered: number;
  };
  doctors: {
    totalRegistered: number;
    verified: number;
    suspended: number;
  };
  appointments: {
    total: number;
    byStatus: AdminAppointmentStatusCounts;
    potentialRevenue: {
      amount: number;
      label: string;
      isActualCollectedPayments: false;
    };
  };
  popularSpecializations: AdminSpecializationStat[];
  appointmentStatistics: {
    daily: AdminAppointmentDailyStat[];
    weekly: AdminAppointmentWeeklyStat[];
    monthly: AdminAppointmentMonthlyStat[];
  };
}
