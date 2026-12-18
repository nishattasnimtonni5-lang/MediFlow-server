import { Schema, model } from 'mongoose';
import type { IPrescription } from './prescription.interface.js';

const prescriptionSchema = new Schema<IPrescription>(
  {
    appointment: {
      type: Schema.Types.ObjectId,
      ref: 'Appointment',
      required: true,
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
    },
    patient: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    medicineName: {
      type: String,
      required: true,
      trim: true,
      maxlength: 200,
    },
    dosage: {
      type: String,
      required: true,
      trim: true,
      maxlength: 100,
    },
    frequency: {
      type: String,
      required: true,
      trim: true,
      maxlength: 100,
    },
    duration: {
      type: String,
      required: true,
      trim: true,
      maxlength: 100,
    },
    instructions: {
      type: String,
      required: true,
      trim: true,
      maxlength: 1000,
    },
  },
  {
    timestamps: true,
  },
);

prescriptionSchema.index(
  { appointment: 1, medicineName: 1 },
  {
    unique: true,
    collation: { locale: 'en', strength: 2 },
  },
);
prescriptionSchema.index({ doctor: 1, createdAt: -1 });
prescriptionSchema.index({ patient: 1, createdAt: -1 });

export const Prescription = model<IPrescription>(
  'Prescription',
  prescriptionSchema,
);
