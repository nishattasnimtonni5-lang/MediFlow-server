import { Router } from 'express';
import { requireDoctor } from '../middlewares/requireDoctor.js';
import {
  createPrescription,
  getDoctorPrescription,
  getDoctorPrescriptionPdf,
  getDoctorPrescriptions,
} from './prescription/prescription.controller.js';

const router = Router();

router.use(requireDoctor);

router.post('/', createPrescription);
router.get('/', getDoctorPrescriptions);
router.get('/:id/pdf', getDoctorPrescriptionPdf);
router.get('/:id', getDoctorPrescription);

export const DoctorPrescriptionRoutes = router;
