import type { RequestHandler } from 'express';
import AppError from '../../errors/AppError.js';
import { getRequestPatient } from '../../middlewares/requirePatient.js';
import catchAsync from '../../utils/catchAsync.js';
import sendResponse from '../../utils/sendResponse.js';
import { submitDoctorRating } from './doctor-rating.service.js';

const isRatingValue = (value: unknown): value is number =>
  typeof value === 'number' &&
  Number.isInteger(value) &&
  value >= 1 &&
  value <= 5;

export const submitDoctorRatingController: RequestHandler = catchAsync(
  async (req, res) => {
    const doctorId = req.params.doctorId;
    if (typeof doctorId !== 'string' || !doctorId.trim()) {
      throw new AppError(400, 'Invalid doctor ID');
    }

    const body =
      req.body && typeof req.body === 'object' && !Array.isArray(req.body)
        ? (req.body as Record<string, unknown>)
        : {};
    if (!isRatingValue(body.rating)) {
      throw new AppError(400, 'rating must be an integer from 1 to 5');
    }

    const result = await submitDoctorRating(
      doctorId.trim(),
      getRequestPatient(req)._id,
      body.rating,
    );

    sendResponse(res, {
      statusCode: 201,
      success: true,
      message: 'Doctor rating saved successfully',
      data: result,
    });
  },
);
