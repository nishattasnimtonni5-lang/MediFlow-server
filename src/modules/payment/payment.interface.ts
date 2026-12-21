import type { Types } from 'mongoose';

export const PAYMENT_STATUSES = [
  'pending',
  'paid',
  'failed',
  'refunded',
] as const;
export type PaymentStatus = (typeof PAYMENT_STATUSES)[number];

export interface IPayment {
  appointment: Types.ObjectId;
  patient: Types.ObjectId;
  doctor: Types.ObjectId;
  stripeSessionId: string;
  stripePaymentIntentId?: string;
  amountTotal: number;        // in smallest currency unit (cents/paise)
  currency: string;
  status: PaymentStatus;
  paidAt?: Date;
  failedAt?: Date;
  metadata?: Record<string, string>;
  createdAt?: Date;
  updatedAt?: Date;
}

export interface InvoiceDoctorDetails {
  doctorId: string;
  name: string;
  specialization: string;
  qualification: string;
  hospital: string;
  email: string;
}

export interface InvoiceData {
  invoiceNumber: string;
  invoiceDate: Date;
  paymentId: string;
  appointmentId: string;
  appointmentDate: string;
  startTime: string;
  endTime: string;
  mode: string;
  appointmentStatus: string;
  consultationFee: number;
  totalPaid: number;
  currency: string;
  paymentStatus: string;
  paymentMethod: string;
  paidAt: Date;
  stripeSessionId: string;
  stripePaymentIntentId?: string;
  patient: {
    id: string;
    name: string;
    email: string;
    phone?: string;
  };
  doctor: InvoiceDoctorDetails | null;
  doctorId: string;
}
