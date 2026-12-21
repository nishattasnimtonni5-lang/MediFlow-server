import type { Request, RequestHandler } from 'express';
import { getRequestPatient } from '../../middlewares/requirePatient.js';
import catchAsync from '../../utils/catchAsync.js';
import sendResponse from '../../utils/sendResponse.js';
import { wishlistService } from './wishlist.service.js';

const readBody = (body: unknown): Record<string, unknown> =>
  body && typeof body === 'object' && !Array.isArray(body)
    ? (body as Record<string, unknown>)
    : {};

const getDoctorIdParam = (req: Request): string => {
  const value = req.params.doctorId;
  return typeof value === 'string' ? value.trim() : '';
};

/** GET /api/v1/wishlist — authenticated patient's saved specialists */
export const getMySavedSpecialists: RequestHandler = catchAsync(
  async (req, res) => {
    const patient = getRequestPatient(req);
    const specialists = await wishlistService.getSavedSpecialists(patient._id);

    sendResponse(res, {
      statusCode: 200,
      success: true,
      message: 'Saved specialists retrieved',
      data: specialists,
    });
  },
);

/** POST /api/v1/wishlist — save a specialist for quick booking */
export const saveSpecialist: RequestHandler = catchAsync(async (req, res) => {
  const patient = getRequestPatient(req);
  const body = readBody(req.body);
  const saved = await wishlistService.addSavedSpecialist(
    patient._id,
    body.doctorId,
  );

  sendResponse(res, {
    statusCode: 201,
    success: true,
    message: 'Specialist saved',
    data: saved,
  });
});

/** DELETE /api/v1/wishlist/:doctorId — remove a saved specialist */
export const removeSavedSpecialist: RequestHandler = catchAsync(
  async (req, res) => {
    const patient = getRequestPatient(req);
    const result = await wishlistService.removeSavedSpecialist(
      patient._id,
      getDoctorIdParam(req),
    );

    sendResponse(res, {
      statusCode: 200,
      success: true,
      message: result.removed
        ? 'Specialist removed from saved list'
        : 'Specialist was not in your saved list',
      data: result,
    });
  },
);
