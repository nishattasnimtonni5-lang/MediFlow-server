import { Router } from 'express';
import { requireDoctor } from '../middlewares/requireDoctor.js';
import {
  createPrescription,
  getDoctorPrescriptions,
} from './prescription/prescription.controller.js';

const router = Router();

router.use(requireDoctor);

router.post('/', createPrescription);
router.get('/', getDoctorPrescriptions);

export const DoctorPrescriptionRoutes = router;
