import { Router } from 'express';
import { requireDoctor } from '../middlewares/requireDoctor.js';
import { requirePatient } from '../middlewares/requirePatient.js';
import {
  completeDoctorConsultation,
  getDoctorLiveQueue,
  getMyQueueByAppointment,
  getMyQueues,
  pauseDoctorQueue,
  resumeDoctorQueue,
  skipDoctorQueuePatient,
  startDoctorConsultation,
  updateDoctorQueueSettings,
} from './hospital-queue/queue.controller.js';

const patientQueueRouter = Router();
patientQueueRouter.use(requirePatient);
patientQueueRouter.get('/me', getMyQueues);
patientQueueRouter.get('/me/:appointmentId', getMyQueueByAppointment);

const doctorLiveQueueRouter = Router();
doctorLiveQueueRouter.use(requireDoctor);
doctorLiveQueueRouter.get('/', getDoctorLiveQueue);
doctorLiveQueueRouter.post('/pause', pauseDoctorQueue);
doctorLiveQueueRouter.post('/resume', resumeDoctorQueue);
doctorLiveQueueRouter.patch('/settings', updateDoctorQueueSettings);
doctorLiveQueueRouter.post('/:entryId/start', startDoctorConsultation);
doctorLiveQueueRouter.post('/:entryId/complete', completeDoctorConsultation);
doctorLiveQueueRouter.post('/:entryId/skip', skipDoctorQueuePatient);

export const PatientQueueRoutes = patientQueueRouter;
export const DoctorLiveQueueRoutes = doctorLiveQueueRouter;
