import { Schema, model } from 'mongoose';
import type { Types } from 'mongoose';

export interface ISlotLock {
  doctor: Types.ObjectId;
  date: string;
  owner: string;
  expiresAt: Date;
}

const slotLockSchema = new Schema<ISlotLock>({
  doctor: {
    type: Schema.Types.ObjectId,
    ref: 'Doctor',
    required: true,
  },
  date: {
    type: String,
    required: true,
    trim: true,
  },
  owner: {
    type: String,
    required: true,
  },
  expiresAt: {
    type: Date,
    required: true,
  },
});

slotLockSchema.index({ doctor: 1, date: 1 }, { unique: true });
slotLockSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

export const SlotLock = model<ISlotLock>('SlotLock', slotLockSchema);
