import { Router } from 'express';
import { requireAuth } from '../middlewares/requireAuth.js';
import {
  getMyBloodDonorProfile,
  optOutOfBloodDonation,
  registerBloodDonor,
  searchBloodDonors,
  updateMyBloodDonorProfile,
} from './blood-donor/blood-donor.controller.js';

const router = Router();

router.use(requireAuth);

router.get('/me', getMyBloodDonorProfile);
router.post('/me', registerBloodDonor);
router.patch('/me', updateMyBloodDonorProfile);
router.delete('/me', optOutOfBloodDonation);

router.get('/', searchBloodDonors);
router.get('/search', searchBloodDonors);

export const BloodDonorRoutes = router;
