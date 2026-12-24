
import { Schema, model } from 'mongoose';
import {
  DOCTOR_AVAILABILITY_STATUSES,
  type IDoctor,
} from './doctor.interface.js';

const doctorSchema = new Schema<IDoctor>(
  {
    doctorId: {
      type: String,
      required: true,
      unique: true,
      trim: true,
    },
    email: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true,
    },
    userId: {
      type: String,
      default: '',
      trim: true,
    },
    name: {
      type: String,
      required: true,
      trim: true,
    },
    specialization: {
      type: String,
      required: true,
      trim: true,
    },
    qualification: {
      type: String,
      required: true,
      trim: true,
    },
    experienceYears: {
      type: Number,
      required: true,
      min: 0,
    },
    hospital: {
      type: String,
      required: true,
      trim: true,
    },
    city: {
      type: String,
      default: '',
      trim: true,
    },
    consultationFee: {
      type: Number,
      required: true,
      min: 0,
    },
    profileImage: {
      type: String,
      default: '',
      trim: true,
    },
    bio: {
      type: String,
      default: '',
      trim: true,
    },
    rating: {
      type: Number,
      default: 0,
      min: 0,
      max: 5,
    },
    reviewCount: {
      type: Number,
      default: 0,
      min: 0,
    },
    isVerified: {
      type: Boolean,
      default: false,
    },
    isFeatured: {
      type: Boolean,
      default: false,
    },
    isClaimed: {
      type: Boolean,
      default: false,
    },
    isSuspended: {
      type: Boolean,
      default: false,
    },
    availabilityStatus: {
      type: String,
      enum: DOCTOR_AVAILABILITY_STATUSES,
      default: 'Offline',
      required: true,
    },
    availabilityUpdatedAt: {
      type: Date,
    },
  },
  {
    timestamps: true,
  },
);

export const Doctor = model<IDoctor>('Doctor', doctorSchema);
