import { Router } from 'express';
import { requirePatient } from '../middlewares/requirePatient.js';
import {
  getPatientPrescription,
  getPatientPrescriptionPdf,
  getPatientPrescriptions,
} from './prescription/prescription.controller.js';

const router = Router();

router.use(requirePatient);

router.get('/', getPatientPrescriptions);
router.get('/:id/pdf', getPatientPrescriptionPdf);
router.get('/:id', getPatientPrescription);

export const PrescriptionRoutes = router;
