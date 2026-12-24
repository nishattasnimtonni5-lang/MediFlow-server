import type { RequestHandler } from 'express';
import { getRequestAuthUser } from '../../middlewares/requireAuth.js';
import catchAsync from '../../utils/catchAsync.js';
import sendResponse from '../../utils/sendResponse.js';
import { bloodDonorService } from './blood-donor.service.js';
import {
  parseBloodDonorRegistration,
  parseBloodDonorSearchQuery,
  parseBloodDonorUpdate,
} from './blood-donor.validation.js';

export const getMyBloodDonorProfile: RequestHandler = catchAsync(
  async (req, res) => {
    const user = getRequestAuthUser(req);
    const profile = await bloodDonorService.getMyProfile(user._id);

    sendResponse(res, {
      statusCode: 200,
      success: true,
      message: profile
        ? 'Blood donor profile retrieved successfully'
        : 'No blood donor profile found',
      data: profile,
    });
  },
);

export const registerBloodDonor: RequestHandler = catchAsync(
  async (req, res) => {
    const user = getRequestAuthUser(req);
    const input = parseBloodDonorRegistration(req.body);
    const result = await bloodDonorService.registerOrReactivate(user._id, input);

    sendResponse(res, {
      statusCode: result.reactivated ? 200 : 201,
      success: true,
      message: result.reactivated
        ? 'Blood donor profile reactivated successfully'
        : 'Blood donor profile registered successfully',
      data: result.profile,
    });
  },
);

export const updateMyBloodDonorProfile: RequestHandler = catchAsync(
  async (req, res) => {
    const user = getRequestAuthUser(req);
    const input = parseBloodDonorUpdate(req.body);
    const profile = await bloodDonorService.updateMyProfile(user._id, input);

    sendResponse(res, {
      statusCode: 200,
      success: true,
      message: 'Blood donor profile updated successfully',
      data: profile,
    });
  },
);

export const optOutOfBloodDonation: RequestHandler = catchAsync(
  async (req, res) => {
    const user = getRequestAuthUser(req);
    const profile = await bloodDonorService.deactivateMyProfile(user._id);

    sendResponse(res, {
      statusCode: 200,
      success: true,
      message: 'Blood donor profile deactivated successfully',
      data: profile,
    });
  },
);

export const searchBloodDonors: RequestHandler = catchAsync(async (req, res) => {
  const params = parseBloodDonorSearchQuery(
    req.query as Record<string, unknown>,
  );
  const result = await bloodDonorService.searchDonors(params);

  sendResponse(res, {
    statusCode: 200,
    success: true,
    message: 'Blood donors retrieved successfully',
    data: result,
  });
});
