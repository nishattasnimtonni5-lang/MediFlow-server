import type { Request, RequestHandler, Response } from 'express';
import catchAsync from '../../utils/catchAsync.js';
import sendResponse from '../../utils/sendResponse.js';
import AppError from '../../errors/AppError.js';
import env from '../../config/env.js';
import { getRequestDoctor } from '../../middlewares/requireDoctor.js';
import {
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
 * GET /api/v1/meet/callback  (public — Google redirects here)
 *
 * Validates the state nonce, exchanges the authorization code, stores
 * encrypted tokens, then redirects the doctor back to the schedule page.
 *
 * Raw Google errors are NEVER forwarded to the redirect URL.
 * Only whitelisted error codes are appended as query parameters.
 */
export const handleCallback = async (
  req: Request,
  res: Response,
): Promise<void> => {
  const code =
    typeof req.query.code === 'string' ? req.query.code.trim() : '';
  const nonce =
    typeof req.query.state === 'string' ? req.query.state.trim() : '';
  const googleError =
    typeof req.query.error === 'string' ? req.query.error : '';

  const redirectBase = `${env.CLIENT_URL}/dashboard/operator/schedule`;

  // Google returned an error (e.g. user clicked "Deny")
  if (googleError) {
    const code = googleError === 'access_denied' ? 'access_denied' : 'authorization_failed';
    res.redirect(
      `${redirectBase}?calendar_connected=false&error=${encodeURIComponent(code)}`,
    );
    return;
  }

  if (!code || !nonce) {
    res.redirect(
      `${redirectBase}?calendar_connected=false&error=missing_code`,
    );
    return;
  }

  try {
    await exchangeAndStoreTokens(code, nonce);
    res.redirect(`${redirectBase}?calendar_connected=true`);
  } catch (err) {
    // Log full error server-side; send only a safe code to the browser
    console.error('[meet] callback error (not forwarded to browser):', err);
    const rawMessage = err instanceof Error ? err.message : '';
    const safeCode = safeErrorCode(rawMessage);
    res.redirect(
      `${redirectBase}?calendar_connected=false&error=${encodeURIComponent(safeCode)}`,
    );
  }
};
