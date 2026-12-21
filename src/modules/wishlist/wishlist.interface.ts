import type { Types } from 'mongoose';

export interface ISavedSpecialist {
  patient: Types.ObjectId;
  doctor: Types.ObjectId;
  doctorId: string;
  createdAt?: Date;
  updatedAt?: Date;
}

export interface SavedSpecialistDoctor {
  id: string;
  doctorId: string;
  name: string;
  specialization: string;
  qualification: string;
  experienceYears: number;
  hospital: string;
  city: string | null;
  consultationFee: number;
  profileImage: string | null;
  bio: string | null;
  phone: string | null;
  rating: number;
  reviewCount: number;
  isVerified: boolean;
  isFeatured: boolean;
}

export interface SavedSpecialistResponse {
  _id: string;
  doctorId: string;
  savedAt: string;
  doctor: SavedSpecialistDoctor;
}

export interface RemoveSavedSpecialistResponse {
  doctorId: string;
  removed: boolean;
}
