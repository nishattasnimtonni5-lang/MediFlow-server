import type { RequestHandler } from 'express';
import catchAsync from '../../utils/catchAsync.js';
import sendResponse from '../../utils/sendResponse.js';
import { getRequestDoctor } from '../../middlewares/requireDoctor.js';
import { analyticsService } from './analytics.service.js';

export const getOperatorAnalytics: RequestHandler = catchAsync(
  async (req, res) => {
    const doctor = getRequestDoctor(req);
    const analytics = await analyticsService.getOperatorAnalytics(doctor._id);

    sendResponse(res, {
      statusCode: 200,
      success: true,
      message: 'Operator analytics retrieved successfully',
      data: analytics,
    });
  },
);
