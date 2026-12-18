import type { Request, RequestHandler } from 'express';
import catchAsync from '../../utils/catchAsync.js';
import sendResponse from '../../utils/sendResponse.js';
import AppError from '../../errors/AppError.js';
import {
  getRequestDoctor,
  type AuthenticatedDoctor,
} from '../../middlewares/requireDoctor.js';
import type { SlotPayload, SlotUpdatePayload } from './slot.interface.js';
import { slotService } from './slot.service.js';
import {
  isValidConsultationFee,
  isValidSlotDate,
  isValidSlotMode,
  isValidSlotTime,
} from './slot.validation.js';

const readBody = (body: unknown): Record<string, unknown> => {
  return body && typeof body === 'object' && !Array.isArray(body)
    ? (body as Record<string, unknown>)
    : {};
};

const normalizeTrimmed = (value: unknown): unknown => {
  return typeof value === 'string' ? value.trim() : value;
};

const getDateField = (value: unknown): string => {
  const normalized = normalizeTrimmed(value);
  if (!isValidSlotDate(normalized)) {
    throw new AppError(400, 'date must be a valid date in YYYY-MM-DD format');
  }
  return normalized;
};

const getTimeField = (value: unknown, fieldName: string): string => {
  const normalized = normalizeTrimmed(value);
  if (!isValidSlotTime(normalized)) {
    throw new AppError(400, `${fieldName} must be a valid time in HH:mm format`);
  }
  return normalized;
};

const getFeeField = (value: unknown): number => {
  if (!isValidConsultationFee(value)) {
    throw new AppError(400, 'consultationFee must be a non-negative number');
  }
  return value;
};

const getModeField = (value: unknown): SlotPayload['mode'] => {
  const normalized = normalizeTrimmed(value);
  if (!isValidSlotMode(normalized)) {
    throw new AppError(400, 'mode must be either In-Person or Online');
  }
  return normalized;
};

const getDoctor = (req: Request): AuthenticatedDoctor => {
  return getRequestDoctor(req);
};

const getSlotId = (req: Request): string => {
  const id = req.params.id;
  if (typeof id !== 'string') {
    throw new AppError(400, 'Invalid slot ID');
  }
  return id;
};

export const createSlot: RequestHandler = catchAsync(async (req, res) => {
  const doctor = getDoctor(req);
  const body = readBody(req.body);

  const payload: SlotPayload = {
    date: getDateField(body.date),
    startTime: getTimeField(body.startTime, 'startTime'),
    endTime: getTimeField(body.endTime, 'endTime'),
    consultationFee: getFeeField(body.consultationFee),
    mode: getModeField(body.mode),
  };

  const slot = await slotService.createSlot(doctor, payload);

  sendResponse(res, {
    statusCode: 201,
    success: true,
    message: 'Slot created successfully',
    data: slot,
  });
});

export const getSlots: RequestHandler = catchAsync(async (req, res) => {
  const doctor = getDoctor(req);
  let date: string | undefined;

  if (req.query.date !== undefined) {
    if (typeof req.query.date !== 'string') {
      throw new AppError(400, 'date must be a valid date in YYYY-MM-DD format');
    }
    date = getDateField(req.query.date);
  }

  const slots = await slotService.getSlotsByDoctor(doctor._id, date);

  sendResponse(res, {
    statusCode: 200,
    success: true,
    message: 'Slots retrieved successfully',
    data: slots,
  });
});

export const getSlotById: RequestHandler = catchAsync(async (req, res) => {
  const doctor = getDoctor(req);
  const slot = await slotService.getSlotByIdForDoctor(
    getSlotId(req),
    doctor._id,
  );

  sendResponse(res, {
    statusCode: 200,
    success: true,
    message: 'Slot retrieved successfully',
    data: slot,
  });
});

export const updateSlot: RequestHandler = catchAsync(async (req, res) => {
  const doctor = getDoctor(req);
  const body = readBody(req.body);
  const updates: SlotUpdatePayload = {};

  if (body.date !== undefined) {
    updates.date = getDateField(body.date);
  }
  if (body.startTime !== undefined) {
    updates.startTime = getTimeField(body.startTime, 'startTime');
  }
  if (body.endTime !== undefined) {
    updates.endTime = getTimeField(body.endTime, 'endTime');
  }
  if (body.consultationFee !== undefined) {
    updates.consultationFee = getFeeField(body.consultationFee);
  }
  if (body.mode !== undefined) {
    updates.mode = getModeField(body.mode);
  }

  if (Object.keys(updates).length === 0) {
    throw new AppError(400, 'No valid fields provided for update');
  }

  const slot = await slotService.updateSlotForDoctor(
    getSlotId(req),
    doctor._id,
    updates,
  );

  sendResponse(res, {
    statusCode: 200,
    success: true,
    message: 'Slot updated successfully',
    data: slot,
  });
});

export const deleteSlot: RequestHandler = catchAsync(async (req, res) => {
  const doctor = getDoctor(req);
  const slot = await slotService.deleteSlotForDoctor(
    getSlotId(req),
    doctor._id,
  );

  sendResponse(res, {
    statusCode: 200,
    success: true,
    message: 'Slot deleted successfully',
    data: slot,
  });
});
