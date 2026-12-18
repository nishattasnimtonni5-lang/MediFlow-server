import { Router } from 'express';
import { requirePatient } from '../middlewares/requirePatient.js';
import {
  cancelAppointment,
  getAppointmentById,
  getAppointments,
} from './appointment/appointment.controller.js';

const router = Router();

router.use(requirePatient);

router.get('/', getAppointments);
router.get('/:id', getAppointmentById);
router.patch('/:id/cancel', cancelAppointment);

export const AppointmentRoutes = router;
