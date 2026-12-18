import { Router } from 'express';
import { requireDoctor } from '../middlewares/requireDoctor.js';
import {
  createSlot,
  deleteSlot,
  getSlotById,
  getSlots,
  updateSlot,
} from './slot/slot.controller.js';

const router = Router();

router.use(requireDoctor);

router.post('/', createSlot);
router.get('/', getSlots);
router.get('/:id', getSlotById);
router.patch('/:id', updateSlot);
router.put('/:id', updateSlot);
router.delete('/:id', deleteSlot);

export const SlotRoutes = router;
