import { Router } from 'express';
import { ItemRoutes } from '../modules/item.routes.js';
import { DoctorRoutes } from '../modules/doctor.routes.js';
import { SlotRoutes } from '../modules/slot.routes.js';
import { AppointmentRoutes } from '../modules/appointment.routes.js';
import { DoctorQueueRoutes } from '../modules/doctor-queue.routes.js';
import { DoctorAnalyticsRoutes } from '../modules/doctor-analytics.routes.js';
import { PrescriptionRoutes } from '../modules/prescription.routes.js';
import { DoctorPrescriptionRoutes } from '../modules/doctor-prescription.routes.js';
import { AdminRoutes } from '../modules/admin.routes.js';
import UploadRoutes from '../modules/upload/upload.route.js';
import { PaymentRoutes } from '../modules/payment.routes.js';
import { WishlistRoutes } from '../modules/wishlist.routes.js';
import { AiRoutes } from '../modules/ai/ai.routes.js';
import { MeetRoutes } from '../modules/meet.routes.js';
import { DoctorAvailabilityRoutes } from '../modules/doctor/doctor-availability.routes.js';
import { BloodDonorRoutes } from '../modules/blood-donor.routes.js';
import { NotificationRoutes } from '../modules/notification.routes.js';
import {
  DoctorLiveQueueRoutes,
  PatientQueueRoutes,
} from '../modules/hospital-queue.routes.js';

const router = Router();
const moduleRoutes = [
  {
    path: '/items',
    route: ItemRoutes,
  },
  {
    path: '/doctors',
    route: DoctorRoutes,
  },
  {
    path: '/slots',
    route: SlotRoutes,
  },
  {
    path: '/appointments',
    route: AppointmentRoutes,
  },
  {
    path: '/doctor/queue',
    route: DoctorQueueRoutes,
  },
  {
    path: '/doctor/analytics',
    route: DoctorAnalyticsRoutes,
  },
  {
    path: '/prescriptions',
    route: PrescriptionRoutes,
  },
  {
    path: '/doctor/prescriptions',
    route: DoctorPrescriptionRoutes,
  },
  {
    path: '/admin',
    route: AdminRoutes,
  },
  {
    path: '/upload',
    route: UploadRoutes,
  },
  {
    path: '/payments',
    route: PaymentRoutes,
  },
  {
    path: '/wishlist',
    route: WishlistRoutes,
  },
  {
    path: '/ai',
    route: AiRoutes,
  },
  {
    path: '/meet',
    route: MeetRoutes,
  },
  {
    path: '/doctor/availability',
    route: DoctorAvailabilityRoutes,
  },
  {
    path: '/blood-donors',
    route: BloodDonorRoutes,
  },
  {
    path: '/queue',
    route: PatientQueueRoutes,
  },
  {
    path: '/doctor/live-queue',
    route: DoctorLiveQueueRoutes,
  },
  {
    path: '/notifications',
    route: NotificationRoutes,
  },
];
moduleRoutes.forEach((route) => {
  router.use(route.path, route.route);
});
export default router;