import { Schema, model } from 'mongoose';
import { PAYMENT_STATUSES, type IPayment } from './payment.interface.js';

const paymentSchema = new Schema<IPayment>(
  {
    appointment: {
      type: Schema.Types.ObjectId,
      ref: 'Appointment',
      required: true,
    },
    patient: {
      type: Schema.Types.ObjectId,
      required: true,
      index: true,
    },
    doctor: {
      type: Schema.Types.ObjectId,
      required: true,
    },
    stripeSessionId: {
      type: String,
      required: true,
      unique: true,
      trim: true,
    },
    stripePaymentIntentId: {
      type: String,
      trim: true,
    },
    amountTotal: {
      type: Number,
      required: true,
      min: 0,
    },
    currency: {
      type: String,
      required: true,
      lowercase: true,
      trim: true,
    },
    status: {
      type: String,
      required: true,
      enum: PAYMENT_STATUSES,
      default: 'pending',
    },
    paidAt: {
      type: Date,
    },
    failedAt: {
      type: Date,
    },
    metadata: {
      type: Schema.Types.Mixed,
      default: {},
    },
  },
  { timestamps: true },
);

// Idempotency guard: only one payment record per appointment
paymentSchema.index({ appointment: 1 }, { unique: true });

export const Payment = model<IPayment>('Payment', paymentSchema);
