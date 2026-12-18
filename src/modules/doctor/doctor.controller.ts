import type { RequestHandler } from 'express';
import { doctorService } from './doctor.service.js';
import catchAsync from '../../utils/catchAsync.js';
import sendResponse from '../../utils/sendResponse.js';
import AppError from '../../errors/AppError.js';
import { getRequestDoctor } from '../../middlewares/requireDoctor.js';

export const getFeaturedDoctors: RequestHandler = catchAsync(
  async (req, res) => {
    let limit = 6;

    if (req.query.limit !== undefined) {
      const parsedLimit = Number(req.query.limit);
      if (!Number.isInteger(parsedLimit) || parsedLimit <= 0) {
        throw new AppError(400, 'Invalid limit parameter');
      }
      limit = parsedLimit;
    }

    const doctors = await doctorService.getFeaturedDoctors(limit);

    sendResponse(res, {
      statusCode: 200,
      success: true,
      message: 'Featured doctors retrieved successfully',
      data: doctors,
    });
  },
);

export const getDoctorAnalytics: RequestHandler = catchAsync(
  async (req, res) => {
    const doctor = getRequestDoctor(req);
    const analytics = await doctorService.getAnalytics(doctor._id);

    sendResponse(res, {
      statusCode: 200,
      success: true,
      message: 'Analytics retrieved successfully',
      data: analytics,
    });
  },
);
