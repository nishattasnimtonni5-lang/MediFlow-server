import { Schema, model, type Types } from 'mongoose';

export interface IDoctorRating {
  doctor: Types.ObjectId;
  patient: Types.ObjectId;
  appointment: Types.ObjectId;
  rating: number;
  createdAt?: Date;
  updatedAt?: Date;
}

const doctorRatingSchema = new Schema<IDoctorRating>(
  {
    doctor: {
      type: Schema.Types.ObjectId,
      ref: 'Doctor',
      required: true,
    },
    patient: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    appointment: {
      type: Schema.Types.ObjectId,
      ref: 'Appointment',
      required: true,
      unique: true,
    },
    rating: {
      type: Number,
      required: true,
      min: 1,
      max: 5,
      validate: Number.isInteger,
    },
  },
  { timestamps: true },
);

doctorRatingSchema.index({ doctor: 1, patient: 1 });

export const DoctorRating = model<IDoctorRating>(
  'DoctorRating',
  doctorRatingSchema,
);
