import type { RequestHandler } from 'express';
import { getRequestDoctor } from '../../middlewares/requireDoctor.js';
import catchAsync from '../../utils/catchAsync.js';
import sendResponse from '../../utils/sendResponse.js';
import AppError from '../../errors/AppError.js';
import { doctorService } from './doctor.service.js';
import { DOCTOR_AVAILABILITY_STATUSES } from './doctor.interface.js';
import type { DoctorAvailabilityStatus } from './doctor.interface.js';

const isValidAvailabilityStatus = (
  value: unknown,
): value is DoctorAvailabilityStatus => {
  return (
    typeof value === 'string' &&
    (DOCTOR_AVAILABILITY_STATUSES as readonly string[]).includes(value)
  );
};

/**
 * GET /api/v1/doctor/availability
 * Returns the authenticated doctor's current availability status.
 */
export const getAvailabilityStatus: RequestHandler = catchAsync(
  async (req, res) => {
    const doctor = getRequestDoctor(req);
    sendResponse(res, {
      statusCode: 200,
      success: true,
      message: 'Availability status retrieved',
      data: {
        availabilityStatus: doctor.availabilityStatus ?? 'Offline',
        availabilityUpdatedAt: doctor.availabilityUpdatedAt ?? null,
      },
    });
  },
);

/**
 * PATCH /api/v1/doctor/availability
 *
 * Authenticated doctor updates their own availability status.
 * Only the status field is accepted — no other doctor fields can be changed
 * through this endpoint.
 */
export const updateAvailabilityStatus: RequestHandler = catchAsync(
  async (req, res) => {
    const doctor = getRequestDoctor(req);

    const body =
      req.body && typeof req.body === 'object' && !Array.isArray(req.body)
        ? (req.body as Record<string, unknown>)
        : {};

    const rawStatus =
      typeof body.availabilityStatus === 'string'
        ? body.availabilityStatus.trim()
        : body.availabilityStatus;

    if (!isValidAvailabilityStatus(rawStatus)) {
      throw new AppError(
        400,
        `availabilityStatus must be one of: ${DOCTOR_AVAILABILITY_STATUSES.join(', ')}`,
      );
    }

    const updatedDoctor = await doctorService.updateAvailabilityStatus(
      doctor._id,
      rawStatus,
    );

    sendResponse(res, {
      statusCode: 200,
      success: true,
      message: `Availability status updated to ${rawStatus}`,
      data: {
        availabilityStatus: updatedDoctor.availabilityStatus,
        availabilityUpdatedAt: updatedDoctor.availabilityUpdatedAt,
      },
    });
  },
);
