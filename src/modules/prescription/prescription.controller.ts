import type { Request, RequestHandler, Response } from 'express';
import { isObjectIdOrHexString } from 'mongoose';
import AppError from '../../errors/AppError.js';
import { getRequestDoctor } from '../../middlewares/requireDoctor.js';
import { getRequestPatient } from '../../middlewares/requirePatient.js';
import catchAsync from '../../utils/catchAsync.js';
import sendResponse from '../../utils/sendResponse.js';
import { prescriptionService } from './prescription.service.js';
import { buildPrescriptionPdf } from './prescription.pdf.js';
import type {
  IPrescriptionMedicine,
  PrescriptionPayload,
  PrescriptionResponse,
} from './prescription.interface.js';
import {
  PRESCRIPTION_MAX_MEDICINES,
  PRESCRIPTION_TEXT_LIMITS,
  isValidPrescriptionAppointmentId,
  isValidPrescriptionDate,
  isValidPrescriptionText,
  type PrescriptionTextField,
} from './prescription.validation.js';

type MedicineField = keyof IPrescriptionMedicine;

const MEDICINE_FIELD_LIMITS: Record<MedicineField, number> = {
  name: PRESCRIPTION_TEXT_LIMITS.medicineName,
  dosage: PRESCRIPTION_TEXT_LIMITS.dosage,
  frequency: PRESCRIPTION_TEXT_LIMITS.frequency,
  duration: PRESCRIPTION_TEXT_LIMITS.duration,
  instructions: PRESCRIPTION_TEXT_LIMITS.instructions,
};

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

const getPrescriptionId = (req: Request): string => {
  const id = req.params.id;
  if (typeof id !== 'string' || !isObjectIdOrHexString(id)) {
    throw new AppError(400, 'Invalid prescription ID');
  }
  return id;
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

const getRequiredDiagnosisOrAdvice = (
  body: Record<string, unknown>,
  field: 'diagnosis' | 'advice',
): string => getRequiredText(body, field);

const getOptionalDiagnosisOrAdvice = (
  body: Record<string, unknown>,
  field: 'diagnosis' | 'advice',
): string => {
  const value = body[field];
  const maxLength = PRESCRIPTION_TEXT_LIMITS[field];

  if (value === undefined || value === null) {
    return '';
  }

  if (typeof value !== 'string') {
    throw new AppError(
      400,
      `${field} must be a string of at most ${maxLength} characters`,
    );
  }

  const trimmed = value.trim();
  if (trimmed.length > maxLength) {
    throw new AppError(
      400,
      `${field} must be at most ${maxLength} characters`,
    );
  }

  return trimmed;
};

const getMedicineText = (
  record: Record<string, unknown>,
  field: MedicineField,
  prefix: string,
): string => {
  const value = record[field];
  const maxLength = MEDICINE_FIELD_LIMITS[field];

  if (!isValidPrescriptionText(value, maxLength)) {
    throw new AppError(
      400,
      `${prefix}${field} must be a non-empty string of at most ${maxLength} characters`,
    );
  }

  return value.trim();
};

const parseMedicines = (
  body: Record<string, unknown>,
): IPrescriptionMedicine[] => {
  const rawMedicines = body.medicines;

  if (Array.isArray(rawMedicines)) {
    if (rawMedicines.length === 0) {
      throw new AppError(400, 'At least one medicine is required');
    }

    if (rawMedicines.length > PRESCRIPTION_MAX_MEDICINES) {
      throw new AppError(
        400,
        `A prescription can contain at most ${PRESCRIPTION_MAX_MEDICINES} medicines`,
      );
    }

    return rawMedicines.map((item, index) => {
      if (!item || typeof item !== 'object' || Array.isArray(item)) {
        throw new AppError(
          400,
          `medicines[${index}] must be a medicine object`,
        );
      }

      const record = item as Record<string, unknown>;
      const prefix = `medicines[${index}].`;
      return {
        name: getMedicineText(record, 'name', prefix),
        dosage: getMedicineText(record, 'dosage', prefix),
        frequency: getMedicineText(record, 'frequency', prefix),
        duration: getMedicineText(record, 'duration', prefix),
        instructions: getMedicineText(record, 'instructions', prefix),
      };
    });
  }

  // Backward compatibility for older single-medicine payloads.
  if (body.medicineName !== undefined) {
    return [
      {
        name: getRequiredText(body, 'medicineName'),
        dosage: getRequiredText(body, 'dosage'),
        frequency: getRequiredText(body, 'frequency'),
        duration: getRequiredText(body, 'duration'),
        instructions: getRequiredText(body, 'instructions'),
      },
    ];
  }

  throw new AppError(
    400,
    'medicines must be a non-empty array of medicine objects',
  );
};

const parseFollowUpDate = (value: unknown): string | undefined => {
  if (value === undefined || value === null) {
    return undefined;
  }

  if (typeof value !== 'string') {
    throw new AppError(
      400,
      'followUpDate must be a valid date in YYYY-MM-DD format',
    );
  }

  const trimmed = value.trim();
  if (!trimmed) {
    return undefined;
  }

  if (!isValidPrescriptionDate(trimmed)) {
    throw new AppError(
      400,
      'followUpDate must be a valid date in YYYY-MM-DD format',
    );
  }

  return trimmed;
};

const wantsPdfDownload = (value: unknown): boolean => {
  if (typeof value !== 'string') {
    return false;
  }

  return ['1', 'true', 'yes'].includes(value.trim().toLowerCase());
};

const sendPrescriptionPdf = (
  res: Response,
  prescription: PrescriptionResponse,
  download: boolean,
): void => {
  const pdf = buildPrescriptionPdf(prescription);
  const filename = `MediFlow-Prescription-${prescription._id}.pdf`;

  res.status(200);
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader(
    'Content-Disposition',
    `${download ? 'attachment' : 'inline'}; filename="${filename}"`,
  );
  res.setHeader('Content-Length', String(pdf.length));
  res.setHeader('Cache-Control', 'private, no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.end(pdf);
};

export const createPrescription: RequestHandler = catchAsync(
  async (req, res) => {
    const doctor = getRequestDoctor(req);
    const body = readBody(req.body);
    const isLegacyPayload =
      !Array.isArray(body.medicines) && body.medicineName !== undefined;

    const payload: PrescriptionPayload = {
      appointmentId: getAppointmentId(body),
      diagnosis: isLegacyPayload
        ? getOptionalDiagnosisOrAdvice(body, 'diagnosis') || 'Not specified'
        : getRequiredDiagnosisOrAdvice(body, 'diagnosis'),
      medicines: parseMedicines(body),
      advice: isLegacyPayload
        ? getOptionalDiagnosisOrAdvice(body, 'advice')
        : getRequiredDiagnosisOrAdvice(body, 'advice'),
      followUpDate: parseFollowUpDate(body.followUpDate),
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

export const getDoctorPrescription: RequestHandler = catchAsync(
  async (req, res) => {
    const doctor = getRequestDoctor(req);
    const prescription = await prescriptionService.getPrescriptionByIdForDoctor(
      doctor._id,
      getPrescriptionId(req),
    );

    sendResponse(res, {
      statusCode: 200,
      success: true,
      message: 'Prescription retrieved successfully',
      data: prescription,
    });
  },
);

export const getPatientPrescription: RequestHandler = catchAsync(
  async (req, res) => {
    const patient = getRequestPatient(req);
    const prescription =
      await prescriptionService.getPrescriptionByIdForPatient(
        patient._id,
        getPrescriptionId(req),
      );

    sendResponse(res, {
      statusCode: 200,
      success: true,
      message: 'Prescription retrieved successfully',
      data: prescription,
    });
  },
);

export const getDoctorPrescriptionPdf: RequestHandler = catchAsync(
  async (req, res) => {
    const doctor = getRequestDoctor(req);
    const prescription = await prescriptionService.getPrescriptionByIdForDoctor(
      doctor._id,
      getPrescriptionId(req),
    );

    sendPrescriptionPdf(res, prescription, wantsPdfDownload(req.query.download));
  },
);

export const getPatientPrescriptionPdf: RequestHandler = catchAsync(
  async (req, res) => {
    const patient = getRequestPatient(req);
    const prescription =
      await prescriptionService.getPrescriptionByIdForPatient(
        patient._id,
        getPrescriptionId(req),
      );

    sendPrescriptionPdf(res, prescription, wantsPdfDownload(req.query.download));
  },
);
