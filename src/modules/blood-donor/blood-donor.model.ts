import { Schema, model } from 'mongoose';
import {
  BLOOD_DONOR_AVAILABILITY_STATUSES,
  BLOOD_GROUPS,
  type IBloodDonor,
} from './blood-donor.interface.js';

const bloodDonorSchema = new Schema<IBloodDonor>(
  {
    userId: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    bloodGroup: {
      type: String,
      enum: BLOOD_GROUPS,
      required: true,
      trim: true,
    },
    district: {
      type: String,
      required: true,
      trim: true,
      maxlength: 80,
    },
    cityArea: {
      type: String,
      required: true,
      trim: true,
      maxlength: 80,
    },
    contactNumber: {
      type: String,
      required: true,
      trim: true,
      maxlength: 20,
    },
    availabilityStatus: {
      type: String,
      enum: BLOOD_DONOR_AVAILABILITY_STATUSES,
      default: 'Available',
      required: true,
    },
    isActive: {
      type: Boolean,
      default: true,
      required: true,
    },
    consentGiven: {
      type: Boolean,
      default: false,
      required: true,
    },
    consentAcceptedAt: {
      type: Date,
      required: true,
    },
    optedOutAt: {
      type: Date,
      default: null,
    },
  },
  { timestamps: true },
);

bloodDonorSchema.index({ userId: 1 }, { unique: true });
bloodDonorSchema.index({
  bloodGroup: 1,
  district: 1,
  availabilityStatus: 1,
  isActive: 1,
  consentGiven: 1,
});
bloodDonorSchema.index({
  district: 1,
  availabilityStatus: 1,
  isActive: 1,
});
bloodDonorSchema.index({
  availabilityStatus: 1,
  isActive: 1,
  consentGiven: 1,
});

export const BloodDonor = model<IBloodDonor>(
  'BloodDonor',
  bloodDonorSchema,
);
