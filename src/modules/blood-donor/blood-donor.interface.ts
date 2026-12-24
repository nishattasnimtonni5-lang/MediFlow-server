import type { Types } from 'mongoose';

export const BLOOD_GROUPS = [
  'A+',
  'A-',
  'B+',
  'B-',
  'AB+',
  'AB-',
  'O+',
  'O-',
] as const;

export type BloodGroup = (typeof BLOOD_GROUPS)[number];

export const BLOOD_DONOR_AVAILABILITY_STATUSES = [
  'Available',
  'Unavailable',
] as const;

export type BloodDonorAvailabilityStatus =
  (typeof BLOOD_DONOR_AVAILABILITY_STATUSES)[number];

export interface IBloodDonor {
  userId: Types.ObjectId;
  bloodGroup: BloodGroup;
  district: string;
  cityArea: string;
  contactNumber: string;
  availabilityStatus: BloodDonorAvailabilityStatus;
  isActive: boolean;
  consentGiven: boolean;
  consentAcceptedAt: Date;
  optedOutAt?: Date | null;
  createdAt?: Date;
  updatedAt?: Date;
}

export interface BloodDonorProfileResponse {
  _id: string;
  bloodGroup: BloodGroup;
  district: string;
  cityArea: string;
  contactNumber: string;
  availabilityStatus: BloodDonorAvailabilityStatus;
  isActive: boolean;
  consentGiven: boolean;
  consentAcceptedAt: string;
  optedOutAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface BloodDonorSearchDonor {
  _id: string;
  bloodGroup: BloodGroup;
  district: string;
  cityArea: string;
  availabilityStatus: 'Available';
  contactNumber: string;
}

export interface BloodDonorSearchParams {
  bloodGroup?: BloodGroup;
  district?: string;
  cityArea?: string;
  availabilityStatus?: BloodDonorAvailabilityStatus;
  page: number;
  limit: number;
  skip: number;
}

export interface BloodDonorPagination {
  page: number;
  limit: number;
  skip: number;
  total: number;
  totalPages: number;
  hasNextPage: boolean;
  hasPreviousPage: boolean;
}

export interface BloodDonorSearchResponse {
  donors: BloodDonorSearchDonor[];
  pagination: BloodDonorPagination;
}

export interface BloodDonorRegistrationInput {
  bloodGroup: BloodGroup;
  district: string;
  cityArea: string;
  contactNumber: string;
  availabilityStatus: BloodDonorAvailabilityStatus;
}

export interface BloodDonorUpdateInput {
  bloodGroup?: BloodGroup;
  district?: string;
  cityArea?: string;
  contactNumber?: string;
  availabilityStatus?: BloodDonorAvailabilityStatus;
}
