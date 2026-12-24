import type { RequestHandler } from 'express';
import AppError from '../../errors/AppError.js';
import { getRequestDoctor } from '../../middlewares/requireDoctor.js';
import { getRequestPatient } from '../../middlewares/requirePatient.js';
import catchAsync from '../../utils/catchAsync.js';
import sendResponse from '../../utils/sendResponse.js';
import { queueService } from './queue.service.js';
import {
  formatLocalDate,
  parseOptionalSettingsBody,
  parseQueueDateQuery,
  parseQueueEntryId,
} from './queue.validation.js';

const getAppointmentIdParam = (params: Record<string, unknown>): string => {
  const appointmentId = params.appointmentId;
  if (typeof appointmentId !== 'string' || !appointmentId.trim()) {
    throw new AppError(400, 'Invalid appointment ID');
  }
  return appointmentId.trim();
};

export const getMyQueues: RequestHandler = catchAsync(async (req, res) => {
  const patient = getRequestPatient(req);
  const data = await queueService.getPatientQueues(patient._id);

  sendResponse(res, {
    statusCode: 200,
    success: true,
    message: 'Patient queue information retrieved successfully',
    data,
  });
});

export const getMyQueueByAppointment: RequestHandler = catchAsync(
  async (req, res) => {
    const patient = getRequestPatient(req);
    const data = await queueService.getPatientQueueForAppointment(
      patient._id,
      getAppointmentIdParam(req.params),
    );

    sendResponse(res, {
      statusCode: 200,
      success: true,
      message: 'Queue information retrieved successfully',
      data,
    });
  },
);

export const getDoctorLiveQueue: RequestHandler = catchAsync(async (req, res) => {
  const doctor = getRequestDoctor(req);
  const date = parseQueueDateQuery(req.query.date, formatLocalDate());
  const data = await queueService.getDoctorQueue(doctor, date);

  sendResponse(res, {
    statusCode: 200,
    success: true,
    message: 'Doctor queue retrieved successfully',
    data,
  });
});

export const startDoctorConsultation: RequestHandler = catchAsync(
  async (req, res) => {
    const doctor = getRequestDoctor(req);
    const entryId = parseQueueEntryId(req.params.entryId);
    const data = await queueService.startConsultation(doctor, entryId);

    sendResponse(res, {
      statusCode: 200,
      success: true,
      message: 'Consultation started successfully',
      data,
    });
  },
);

export const completeDoctorConsultation: RequestHandler = catchAsync(
  async (req, res) => {
    const doctor = getRequestDoctor(req);
    const entryId = parseQueueEntryId(req.params.entryId);
    const data = await queueService.completeConsultation(doctor, entryId);

    sendResponse(res, {
      statusCode: 200,
      success: true,
      message: 'Consultation completed successfully',
      data,
    });
  },
);

export const skipDoctorQueuePatient: RequestHandler = catchAsync(
  async (req, res) => {
    const doctor = getRequestDoctor(req);
    const entryId = parseQueueEntryId(req.params.entryId);
    const data = await queueService.skipPatient(doctor, entryId);

    sendResponse(res, {
      statusCode: 200,
      success: true,
      message: 'Patient skipped successfully',
      data,
    });
  },
);

export const pauseDoctorQueue: RequestHandler = catchAsync(async (req, res) => {
  const doctor = getRequestDoctor(req);
  const date = parseQueueDateQuery(req.query.date, formatLocalDate());
  const data = await queueService.pauseQueue(doctor, date);

  sendResponse(res, {
    statusCode: 200,
    success: true,
    message: 'Queue paused successfully',
    data,
  });
});

export const resumeDoctorQueue: RequestHandler = catchAsync(async (req, res) => {
  const doctor = getRequestDoctor(req);
  const date = parseQueueDateQuery(req.query.date, formatLocalDate());
  const data = await queueService.resumeQueue(doctor, date);

  sendResponse(res, {
    statusCode: 200,
    success: true,
    message: 'Queue resumed successfully',
    data,
  });
});

export const updateDoctorQueueSettings: RequestHandler = catchAsync(
  async (req, res) => {
    const doctor = getRequestDoctor(req);
    const date = parseQueueDateQuery(req.query.date, formatLocalDate());
    const settings = parseOptionalSettingsBody(req.body);
    const data = await queueService.updateAverageConsultationMinutes(
      doctor,
      date,
      settings.averageConsultationMinutes,
    );

    sendResponse(res, {
      statusCode: 200,
      success: true,
      message: 'Queue settings updated successfully',
      data,
    });
  },
);
