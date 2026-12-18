import type { Request, RequestHandler } from 'express';
import AppError from '../../errors/AppError.js';
import { getRequestDoctor } from '../../middlewares/requireDoctor.js';
import { getRequestPatient } from '../../middlewares/requirePatient.js';
import catchAsync from '../../utils/catchAsync.js';
import sendResponse from '../../utils/sendResponse.js';
import { prescriptionService } from './prescription.service.js';
import type { PrescriptionPayload } from './prescription.interface.js';
import {
  PRESCRIPTION_TEXT_LIMITS,
  isValidPrescriptionAppointmentId,
  isValidPrescriptionText,
  type PrescriptionTextField,
} from './prescription.validation.js';

const readBody = (body: unknown): Record<string, unknown> => {
  return body && typeof body === 'object' && !Array.isArray(body)
    ? (body as Record<string, unknown>)
    : {};
};

const getAppointmentId = (body: Record<string, unknown>): string => {
  const appointmentId = body.appointmentId;

  if (!isValidPrescriptionAppointmentId(appointmentId)) {
    throw new AppError(400, 'appointmentId must be a valid appointment ID');
  }

  return appointmentId;
};

const getRequiredText = (
  body: Record<string, unknown>,
  field: PrescriptionTextField,
): string => {
  const value = body[field];
  const maxLength = PRESCRIPTION_TEXT_LIMITS[field];

  if (!isValidPrescriptionText(value, maxLength)) {
    throw new AppError(
      400,
      `${field} must be a non-empty string of at most ${maxLength} characters`,
    );
  }

  return value.trim();
};

export const createPrescription: RequestHandler = catchAsync(
  async (req, res) => {
    const doctor = getRequestDoctor(req);
    const body = readBody(req.body);

    const payload: PrescriptionPayload = {
      appointmentId: getAppointmentId(body),
      medicineName: getRequiredText(body, 'medicineName'),
      dosage: getRequiredText(body, 'dosage'),
      frequency: getRequiredText(body, 'frequency'),
      duration: getRequiredText(body, 'duration'),
      instructions: getRequiredText(body, 'instructions'),
    };

    const prescription = await prescriptionService.createPrescription(
      doctor,
      payload,
    );

    sendResponse(res, {
      statusCode: 201,
      success: true,
      message: 'Prescription created successfully',
      data: prescription,
    });
  },
);

export const getDoctorPrescriptions: RequestHandler = catchAsync(
  async (req, res) => {
    const doctor = getRequestDoctor(req);
    const prescriptions =
      await prescriptionService.getPrescriptionsByDoctor(doctor._id);

    sendResponse(res, {
      statusCode: 200,
      success: true,
      message: 'Prescriptions retrieved successfully',
      data: prescriptions,
    });
  },
);

export const getPatientPrescriptions: RequestHandler = catchAsync(
  async (req, res) => {
    const patient = getRequestPatient(req);
    const prescriptions =
      await prescriptionService.getPrescriptionsByPatient(patient._id);

    sendResponse(res, {
      statusCode: 200,
      success: true,
      message: 'Prescriptions retrieved successfully',
      data: prescriptions,
    });
  },
);
