import { Router } from 'express';
import { requirePatient } from '../middlewares/requirePatient.js';
import {
  getMySavedSpecialists,
  removeSavedSpecialist,
  saveSpecialist,
} from './wishlist/wishlist.controller.js';

const router = Router();

router.use(requirePatient);

router.get('/', getMySavedSpecialists);
router.post('/', saveSpecialist);
router.delete('/:doctorId', removeSavedSpecialist);

export const WishlistRoutes = router;
