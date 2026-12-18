import { Router } from 'express';
import { getFeaturedDoctors } from './doctor/doctor.controller.js';

const router = Router();

router.get('/featured', getFeaturedDoctors);

export const DoctorRoutes = router;
