import { Schema, model } from 'mongoose';
import type { ISavedSpecialist } from './wishlist.interface.js';

const savedSpecialistSchema = new Schema<ISavedSpecialist>(
  {
    patient: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    doctor: {
      type: Schema.Types.ObjectId,
      ref: 'Doctor',
      required: true,
    },
    doctorId: {
      type: String,
      required: true,
      trim: true,
      index: true,
    },
  },
  { timestamps: true },
);

savedSpecialistSchema.index({ patient: 1, doctorId: 1 }, { unique: true });

export const SavedSpecialist = model<ISavedSpecialist>(
  'SavedSpecialist',
  savedSpecialistSchema,
);
