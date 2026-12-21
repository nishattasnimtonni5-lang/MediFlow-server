import { Schema, model } from 'mongoose';
import type {
  IPrescription,
  IPrescriptionMedicine,
} from './prescription.interface.js';

const prescriptionMedicineSchema = new Schema<IPrescriptionMedicine>(
  {
    name: {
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
    _id: false,
  },
);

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
    diagnosis: {
      type: String,
      trim: true,
      maxlength: 2000,
      default: '',
    },
    medicines: {
      type: [prescriptionMedicineSchema],
      default: [],
    },
    advice: {
      type: String,
      trim: true,
      maxlength: 2000,
      default: '',
    },
    followUpDate: {
      type: String,
      trim: true,
      default: '',
    },
    // Legacy single-medicine fields retained for existing records.
    medicineName: {
      type: String,
      trim: true,
      maxlength: 200,
    },
    dosage: {
      type: String,
      trim: true,
      maxlength: 100,
    },
    frequency: {
      type: String,
      trim: true,
      maxlength: 100,
    },
    duration: {
      type: String,
      trim: true,
      maxlength: 100,
    },
    instructions: {
      type: String,
      trim: true,
      maxlength: 1000,
    },
  },
  {
    timestamps: true,
  },
);

prescriptionSchema.index({ appointment: 1, createdAt: -1 });
prescriptionSchema.index({ doctor: 1, createdAt: -1 });
prescriptionSchema.index({ patient: 1, createdAt: -1 });

export const Prescription = model<IPrescription>(
  'Prescription',
  prescriptionSchema,
);
