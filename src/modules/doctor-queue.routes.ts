import { Router } from 'express';
import { requireDoctor } from '../middlewares/requireDoctor.js';
import {
  getDoctorQueue,
  markQueueAppointmentAttendance,
  updateQueueAppointmentStatus,
} from './appointment/appointment.controller.js';

const router = Router();

router.use(requireDoctor);

router.get('/', getDoctorQueue);
router.patch('/:id/status', updateQueueAppointmentStatus);
router.patch('/:id/attendance', markQueueAppointmentAttendance);

export const DoctorQueueRoutes = router;
