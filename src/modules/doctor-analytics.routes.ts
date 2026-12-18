import { Router } from 'express';
import { requireDoctor } from '../middlewares/requireDoctor.js';
import { getDoctorAnalytics } from './doctor/doctor.controller.js';

const router = Router();

router.use(requireDoctor);

router.get('/', getDoctorAnalytics);

export const DoctorAnalyticsRoutes = router;
