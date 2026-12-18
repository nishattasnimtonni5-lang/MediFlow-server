import { Router } from 'express';
import { requireAdmin } from '../middlewares/requireAdmin.js';
import {
  getAdminAnalytics,
  getAdminAppointments,
  getAdminDoctorById,
  getAdminDoctors,
  getAdminPatientById,
  getAdminPatients,
  updateAdminDoctorSuspension,
  updateAdminDoctorVerification,
  updateAdminPatientSuspension,
} from './admin/admin.controller.js';

const router = Router();

router.use(requireAdmin);

router.get('/doctors', getAdminDoctors);
router.get('/doctors/:id', getAdminDoctorById);
router.patch('/doctors/:id/verification', updateAdminDoctorVerification);
router.patch('/doctors/:id/suspension', updateAdminDoctorSuspension);

router.get('/patients', getAdminPatients);
router.get('/patients/:id', getAdminPatientById);
router.patch('/patients/:id/suspension', updateAdminPatientSuspension);

router.get('/appointments', getAdminAppointments);
router.get('/analytics', getAdminAnalytics);

export const AdminRoutes = router;
