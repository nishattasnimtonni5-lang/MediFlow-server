import type { RequestHandler } from 'express';
import catchAsync from '../../utils/catchAsync.js';
import sendResponse from '../../utils/sendResponse.js';
import AppError from '../../errors/AppError.js';
import { getRequestDoctor } from '../../middlewares/requireDoctor.js';
import {
  consumeCalendarOAuthState,
  exchangeAndStoreTokens,
  getCalendarAuthUrl,
  isDoctorCalendarConnected,
  isCalendarConfigured,
} from './meet.service.js';

/** Allowed error codes surfaced to the frontend — no raw Google messages. */
const SAFE_ERROR_CODES = new Set([
  'missing_code',
  'access_denied',
  'authorization_failed',
  'invalid_state',
  'no_refresh_token',
  'calendar_not_configured',
]);

function safeErrorCode(raw: string): string {
  // The first segment before ':' is the structured code; fall back to generic
  const code = raw.split(':')[0].trim().toLowerCase().replace(/\s+/g, '_');
  return SAFE_ERROR_CODES.has(code) ? code : 'authorization_failed';
}

/**
 * GET /api/v1/meet/connect
 * Authenticated doctor requests the Google Calendar OAuth URL.
 */
export const getConnectUrl: RequestHandler = catchAsync(async (req, res) => {
  const doctor = getRequestDoctor(req);
  const userId = doctor.userId;
  if (!userId) {
    throw new AppError(400, 'Doctor profile does not have an associated user account');
  }
  if (!isCalendarConfigured()) {
    throw new AppError(503, 'Google Calendar integration is not configured on this server');
  }
  const url = await getCalendarAuthUrl(userId);
  sendResponse(res, {
    statusCode: 200,
    success: true,
    message: 'Calendar authorization URL generated',
    data: { url },
  });
});

/**
 * GET /api/v1/meet/status
 * Returns whether the authenticated doctor has connected Google Calendar.
 */
export const getConnectionStatus: RequestHandler = catchAsync(async (req, res) => {
  const doctor = getRequestDoctor(req);
  const configured = isCalendarConfigured();
  const connected =
    configured && doctor.userId
      ? await isDoctorCalendarConnected(doctor.userId)
      : false;
  sendResponse(res, {
    statusCode: 200,
    success: true,
    message: 'Calendar connection status',
    data: { connected, configured },
  });
});

/**
 * POST /api/v1/meet/exchange
 * Authenticated frontend callback submits the authorization response here.
 */
export const exchangeCalendarAuthorizationCode: RequestHandler = catchAsync(
  async (req, res) => {
    const doctor = getRequestDoctor(req);
    if (!doctor.userId) {
      throw new AppError(400, 'Doctor profile does not have an associated user account');
    }
    const code =
      typeof req.body?.code === 'string' ? req.body.code.trim() : '';
    const nonce =
      typeof req.body?.state === 'string' ? req.body.state.trim() : '';
    const googleError =
      typeof req.body?.error === 'string' ? req.body.error : '';

    if (!nonce) {
      throw new AppError(400, 'invalid_state');
    }

    if (googleError || !code) {
      try {
        await consumeCalendarOAuthState(nonce, doctor.userId);
      } catch (err) {
        const rawMessage = err instanceof Error ? err.message : '';
        const safeCode = safeErrorCode(rawMessage);
        if (safeCode === 'invalid_state') {
          throw new AppError(400, safeCode);
        }
        console.error('[meet] OAuth state validation failed:', err);
        throw new AppError(502, 'authorization_failed');
      }

      throw new AppError(
        400,
        googleError
          ? googleError === 'access_denied'
            ? 'access_denied'
            : 'authorization_failed'
          : 'missing_code',
      );
    }

    try {
      await exchangeAndStoreTokens(code, nonce, doctor.userId);
    } catch (err) {
      console.error('[meet] callback exchange failed:', err);
      const rawMessage = err instanceof Error ? err.message : '';
      const safeCode = safeErrorCode(rawMessage);
      const statusCode =
        safeCode === 'invalid_state' || safeCode === 'no_refresh_token'
          ? 400
          : 502;
      throw new AppError(statusCode, safeCode);
    }

    sendResponse(res, {
      statusCode: 200,
      success: true,
      message: 'Google Calendar connected',
      data: { connected: true },
    });
  },
);
