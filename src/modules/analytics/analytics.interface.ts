import type { DoctorAnalyticsMonthlyStat } from '../doctor/doctor.interface.js';

export interface OperatorConsultationRevenue {
  amount: number;
  currency: string;
  paidPaymentCount: number;
  label: string;
  isActualCollectedRevenue: true;
}

export interface OperatorDoctorRatingStat {
  doctorId: string;
  name: string;
  specialization: string;
  averageRating: number;
  reviewCount: number;
}

export interface OperatorAnalyticsResponse {
  generatedAt: Date;
  consultationRevenue: OperatorConsultationRevenue;
  monthlyAppointments: DoctorAnalyticsMonthlyStat[];
  ratingsByDoctor: OperatorDoctorRatingStat[];
}
