import { Schema, model } from 'mongoose';
import { SLOT_MODES, type ISlot } from './slot.interface.js';

const slotSchema = new Schema<ISlot>(
  {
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
    date: {
      type: String,
      required: true,
      trim: true,
    },
    startTime: {
      type: String,
      required: true,
      trim: true,
    },
    endTime: {
      type: String,
      required: true,
      trim: true,
    },
    consultationFee: {
      type: Number,
      required: true,
      min: 0,
    },
    mode: {
      type: String,
      required: true,
      enum: SLOT_MODES,
    },
    isBooked: {
      type: Boolean,
      default: false,
    },
    bookedBy: {
      type: String,
      default: null,
    },
  },
  {
    timestamps: true,
  },
);

slotSchema.index({ doctor: 1, date: 1, startTime: 1 }, { unique: true });
slotSchema.index({ doctor: 1, date: 1 });

export const Slot = model<ISlot>('Slot', slotSchema);
