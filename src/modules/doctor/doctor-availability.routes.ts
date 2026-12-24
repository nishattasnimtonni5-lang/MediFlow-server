import { Router } from 'express';
import { requireDoctor } from '../../middlewares/requireDoctor.js';
import {
  getAvailabilityStatus,
  updateAvailabilityStatus,
} from './doctor-availability.controller.js';

const router = Router();
router.use(requireDoctor);

/** GET /api/v1/doctor/availability — returns current status */
router.get('/', getAvailabilityStatus);

/** PATCH /api/v1/doctor/availability — updates status */
router.patch('/', updateAvailabilityStatus);

export const DoctorAvailabilityRoutes = router;
