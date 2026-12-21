import { Router } from 'express';
import {
  getFeaturedDoctors,
  searchDoctors,
} from './doctor/doctor.controller.js';

const router = Router();

router.get('/', searchDoctors);
router.get('/search', searchDoctors);
router.get('/featured', getFeaturedDoctors);

export const DoctorRoutes = router;
