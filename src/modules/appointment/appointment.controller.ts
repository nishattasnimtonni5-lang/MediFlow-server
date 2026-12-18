import type { Request, RequestHandler } from 'express';
import AppError from '../../errors/AppError.js';
import { getRequestDoctor } from '../../middlewares/requireDoctor.js';
import { getRequestPatient } from '../../middlewares/requirePatient.js';
import catchAsync from '../../utils/catchAsync.js';
import sendResponse from '../../utils/sendResponse.js';
import {
  appointmentService,
  type AppointmentQueueFilters,
} from './appointment.service.js';
import { APPOINTMENT_STATUSES } from './appointment.interface.js';
import {
  isValidAppointmentDate,
  isValidAppointmentId,
  isValidAppointmentStatus,
  isValidAttendanceMark,
} from './appointment.validation.js';

const getAppointmentId = (req: Request): string => {
  const id = req.params.id;
  if (typeof id !== 'string' || !isValidAppointmentId(id)) {
    throw new AppError(400, 'Invalid appointment ID');
  }
  return id;
};

const readBody = (body: unknown): Record<string, unknown> => {
  return body && typeof body === 'object' && !Array.isArray(body)
    ? (body as Record<string, unknown>)
    : {};
};

const getDoctorQueueFilters = (req: Request): AppointmentQueueFilters => {
  const filters: AppointmentQueueFilters = {};
  const date = req.query.date;
  const status = req.query.status;

  if (date !== undefined) {
    if (typeof date !== 'string' || !isValidAppointmentDate(date.trim())) {
      throw new AppError(400, 'date must be a valid date in YYYY-MM-DD format');
    }
    filters.date = date.trim();
  }

  if (status !== undefined) {
    if (
      typeof status !== 'string' ||
      !isValidAppointmentStatus(status.trim())
    ) {
      throw new AppError(
        400,
        `status must be one of: ${APPOINTMENT_STATUSES.join(', ')}`,
      );
    }
    filters.status = status.trim() as AppointmentQueueFilters['status'];
  }

  return filters;
};

export const getAppointments: RequestHandler = catchAsync(async (req, res) => {
  const patient = getRequestPatient(req);
  const appointments = await appointmentService.getAppointmentsByPatient(
    patient._id,
  );

  sendResponse(res, {
    statusCode: 200,
    success: true,
    message: 'Appointments retrieved successfully',
    data: appointments,
  });
});

export const getAppointmentById: RequestHandler = catchAsync(
  async (req, res) => {
    const patient = getRequestPatient(req);
    const appointment = await appointmentService.getAppointmentByIdForPatient(
      getAppointmentId(req),
      patient._id,
    );

    sendResponse(res, {
      statusCode: 200,
      success: true,
      message: 'Appointment retrieved successfully',
      data: appointment,
    });
  },
);

export const cancelAppointment: RequestHandler = catchAsync(
  async (req, res) => {
    const patient = getRequestPatient(req);
    const appointment =
      await appointmentService.cancelPendingAppointmentForPatient(
        getAppointmentId(req),
        patient._id,
      );

    sendResponse(res, {
      statusCode: 200,
      success: true,
      message: 'Appointment cancelled successfully',
      data: appointment,
    });
  },
);

export const getDoctorQueue: RequestHandler = catchAsync(async (req, res) => {
  const doctor = getRequestDoctor(req);
  const filters = getDoctorQueueFilters(req);
  const appointments = await appointmentService.getDoctorQueue(
    doctor._id,
    filters,
  );

  sendResponse(res, {
    statusCode: 200,
    success: true,
    message: 'Appointment queue retrieved successfully',
    data: appointments,
  });
});

export const updateQueueAppointmentStatus: RequestHandler = catchAsync(
  async (req, res) => {
    const doctor = getRequestDoctor(req);
    const body = readBody(req.body);
    const status =
      typeof body.status === 'string' ? body.status.trim() : body.status;

    if (!isValidAppointmentStatus(status)) {
      throw new AppError(
        400,
        `status must be one of: ${APPOINTMENT_STATUSES.join(', ')}`,
      );
    }

    const appointment =
      await appointmentService.updateAppointmentStatusForDoctor(
        getAppointmentId(req),
        doctor._id,
        status,
      );

    sendResponse(res, {
      statusCode: 200,
      success: true,
      message: 'Appointment status updated successfully',
      data: appointment,
    });
  },
);

export const markQueueAppointmentAttendance: RequestHandler = catchAsync(
  async (req, res) => {
    const doctor = getRequestDoctor(req);
    const body = readBody(req.body);
    const attendance =
      typeof body.attendance === 'string'
        ? body.attendance.trim()
        : body.attendance;

    if (!isValidAttendanceMark(attendance)) {
      throw new AppError(400, 'attendance must be either Present or Absent');
    }

    const appointment =
      await appointmentService.markAppointmentAttendanceForDoctor(
        getAppointmentId(req),
        doctor._id,
        attendance,
      );

    sendResponse(res, {
      statusCode: 200,
      success: true,
      message: 'Appointment attendance marked successfully',
      data: appointment,
    });
  },
);
