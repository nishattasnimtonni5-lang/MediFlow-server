import { Router } from 'express';
import {
  getFeaturedDoctors,
  searchDoctors,
} from './doctor/doctor.controller.js';
import { submitDoctorRatingController } from './doctor/doctor-rating.controller.js';
import { requirePatient } from '../middlewares/requirePatient.js';

const router = Router();

router.get('/', searchDoctors);
router.get('/search', searchDoctors);
router.get('/featured', getFeaturedDoctors);
router.post('/:doctorId/ratings', requirePatient, submitDoctorRatingController);

export const DoctorRoutes = router;
