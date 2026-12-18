import { Router } from 'express';
import { requirePatient } from '../middlewares/requirePatient.js';
import { getPatientPrescriptions } from './prescription/prescription.controller.js';

const router = Router();

router.use(requirePatient);

router.get('/', getPatientPrescriptions);

export const PrescriptionRoutes = router;
