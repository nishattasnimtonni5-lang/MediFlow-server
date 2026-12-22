/**
 * Google Calendar / Meet service — security-hardened implementation.
 *
 * Changes from the original:
 *  1. OAuth state is a 32-byte cryptographically random nonce stored in
 *     MongoDB (CalendarOAuthState). The nonce maps to the authenticated
 *     doctor's userId; it has a 10-minute TTL and is consumed (deleted)
 *     on first use, preventing replay.
 *  2. Refresh tokens and access tokens are encrypted at rest with
 *     AES-256-GCM (meet.crypto.ts) using GOOGLE_TOKEN_ENCRYPTION_KEY.
 *  3. createMeetEvent is idempotent: it checks for an existing meetLink
 *     before calling the Google API, so Stripe webhook retries cannot
 *     create duplicate Calendar events.
 *  4. Raw Google errors are never propagated to callers; a safe generic
 *     message is thrown instead, and the original error is logged server-side.
 */

import { randomBytes } from 'node:crypto';
import { google } from 'googleapis';
import mongoose from 'mongoose';
import env from '../../config/env.js';
import { Appointment } from '../appointment/appointment.model.js';
import { GoogleToken, CalendarOAuthState } from './meet.model.js';
import { encrypt, decrypt, isEncryptionAvailable } from './meet.crypto.js';

export interface MeetEventResult {
  meetLink: string;
  calendarEventId: string;
}

/** Returns true if Calendar credentials and encryption key are all configured. */
export function isCalendarConfigured(): boolean {
  return Boolean(
    env.GOOGLE_CALENDAR_CLIENT_ID &&
      env.GOOGLE_CALENDAR_CLIENT_SECRET &&
      isEncryptionAvailable(),
  );
}

/** Build a configured OAuth2 client using the Calendar-specific credentials. */
function buildOAuth2Client() {
  return new google.auth.OAuth2(
    env.GOOGLE_CALENDAR_CLIENT_ID,
    env.GOOGLE_CALENDAR_CLIENT_SECRET,
    env.GOOGLE_CALENDAR_REDIRECT_URI,
  );
}

/** Scopes required to create Calendar events with Meet links. */
export const CALENDAR_SCOPES = [
  'https://www.googleapis.com/auth/calendar.events',
];

/**
 * Creates a secure OAuth state nonce, stores it server-side bound to the
 * doctor's userId, and returns the Google authorization URL that embeds
 * the nonce as `state`.
 *
 * The nonce expires in 10 minutes and can only be used once.
 */
export async function getCalendarAuthUrl(doctorUserId: string): Promise<string> {
  if (!env.GOOGLE_CALENDAR_CLIENT_ID || !env.GOOGLE_CALENDAR_CLIENT_SECRET) {
    throw new Error(
      'Google Calendar credentials are not configured on this server.',
    );
  }

  // 32 random bytes → 64-char hex nonce
  const nonce = randomBytes(32).toString('hex');
  const expiresAt = new Date(Date.now() + 10 * 60 * 1000); // 10 min

  await CalendarOAuthState.create({ nonce, doctorUserId, expiresAt });

  const oauth2 = buildOAuth2Client();
  return oauth2.generateAuthUrl({
    access_type: 'offline',
    prompt: 'consent',
    scope: CALENDAR_SCOPES,
    state: nonce, // random nonce, not the userId
  });
}

/**
 * Atomically consumes an OAuth state nonce and verifies it belongs to the
 * currently authenticated doctor.
 */
export async function consumeCalendarOAuthState(
  nonce: string,
  authenticatedDoctorUserId: string,
): Promise<string> {
  const stateRecord = await CalendarOAuthState.findOneAndDelete({
    nonce,
    expiresAt: { $gt: new Date() },
  });

  if (!stateRecord || stateRecord.doctorUserId !== authenticatedDoctorUserId) {
    throw new Error(
      'invalid_state: The authorization state is missing, expired, already used, or belongs to another doctor.',
    );
  }

  return stateRecord.doctorUserId;
}

/**
 * Validates the state nonce from the OAuth callback, exchanges the
 * authorization code for tokens, encrypts and stores them, then deletes
 * the nonce (single-use).
 *
 * Throws if the nonce is invalid, expired, or already used.
 * Never propagates raw Google API errors to callers.
 */
export async function exchangeAndStoreTokens(
  code: string,
  nonce: string,
  authenticatedDoctorUserId: string,
): Promise<void> {
  // ── 1. Validate and consume the nonce atomically ──────────────────────────
  const doctorUserId = await consumeCalendarOAuthState(
    nonce,
    authenticatedDoctorUserId,
  );

  // ── 2. Exchange code for tokens ───────────────────────────────────────────
  let tokens: import('googleapis').Auth.Credentials;
  try {
    const oauth2 = buildOAuth2Client();
    const result = await oauth2.getToken(code);
    tokens = result.tokens;
  } catch (err) {
    // Log the real error server-side only; throw a generic message
    console.error('[meet] token exchange failed:', err);
    throw new Error('authorization_failed');
  }

  // ── 3. Encrypt and store tokens ───────────────────────────────────────────
  const encryptedRefreshToken = tokens.refresh_token
    ? encrypt(tokens.refresh_token)
    : null;
  const encryptedAccessToken = tokens.access_token
    ? encrypt(tokens.access_token)
    : '';

  if (!encryptedRefreshToken) {
    // Google only issues refresh_token on the first consent or when
    // `prompt: 'consent'` is set. If absent and there is an existing record,
    // update the access token only.
    const existing = await GoogleToken.findOne({ userId: doctorUserId });
    if (existing) {
      await GoogleToken.updateOne(
        { userId: doctorUserId },
        {
          $set: {
            accessToken: encryptedAccessToken || existing.accessToken,
            expiresAt: tokens.expiry_date
              ? new Date(tokens.expiry_date)
              : existing.expiresAt,
            updatedAt: new Date(),
          },
        },
      );
      return;
    }
    throw new Error(
      'no_refresh_token: Google did not return a refresh token. ' +
        'Revoke app access in your Google Account settings and try again.',
    );
  }

  await GoogleToken.findOneAndUpdate(
    { userId: doctorUserId },
    {
      $set: {
        userId: doctorUserId,
        refreshToken: encryptedRefreshToken,
        accessToken: encryptedAccessToken,
        expiresAt: tokens.expiry_date
          ? new Date(tokens.expiry_date)
          : new Date(Date.now() + 3600 * 1000),
        updatedAt: new Date(),
      },
    },
    { upsert: true, new: true },
  );
}

/** Returns true if the doctor has a valid stored refresh token. */
export async function isDoctorCalendarConnected(
  doctorUserId: string,
): Promise<boolean> {
  const record = await GoogleToken.findOne({ userId: doctorUserId });
  if (!record?.refreshToken) {
    return false;
  }
  // Verify the ciphertext is still decryptable with the current key
  const decrypted = decrypt(record.refreshToken);
  return decrypted !== null && decrypted.length > 0;
}

/**
 * Creates a Google Calendar event with a Meet conference link.
 *
 * Idempotency: if the appointment already has a meetLink this function
 * returns that existing link immediately without calling the Google API.
 * This prevents duplicate Calendar events when the Stripe webhook retries.
 *
 * Returns null gracefully (instead of throwing) when:
 *  - The doctor has not connected Calendar
 *  - The stored token has been revoked or is decryptable but invalid
 *  - Calendar credentials are not configured
 */
export async function createMeetEvent(params: {
  doctorUserId: string;
  patientName: string;
  doctorName: string;
  date: string;
  startTime: string;
  endTime: string;
  appointmentId: string;
}): Promise<MeetEventResult | null> {
  if (!isCalendarConfigured()) {
    return null;
  }

  // ── Idempotency guard ─────────────────────────────────────────────────────
  // Re-read the appointment to check whether a previous webhook delivery
  // already created a Meet link. This is an atomic application-level guard:
  // if meetLink is already set we return it without touching the Google API.
  const existing = await Appointment.findById(params.appointmentId)
    .select({ meetLink: 1, calendarEventId: 1 })
    .lean<{ meetLink?: string | null; calendarEventId?: string | null }>();

  if (existing?.meetLink) {
    return {
      meetLink: existing.meetLink,
      calendarEventId: existing.calendarEventId ?? '',
    };
  }

  // ── Load and decrypt stored tokens ───────────────────────────────────────
  const tokenRecord = await GoogleToken.findOne({ userId: params.doctorUserId });
  if (!tokenRecord?.refreshToken) {
    return null;
  }

  const refreshToken = decrypt(tokenRecord.refreshToken);
  if (!refreshToken) {
    console.error(
      '[meet] Could not decrypt refresh token for userId',
      params.doctorUserId,
      '— token may have been encrypted with a different key',
    );
    return null;
  }

  const accessToken = tokenRecord.accessToken
    ? (decrypt(tokenRecord.accessToken) ?? '')
    : '';

  // ── Call Google Calendar API ──────────────────────────────────────────────
  const oauth2 = buildOAuth2Client();
  oauth2.setCredentials({ refresh_token: refreshToken, access_token: accessToken });

  const calendar = google.calendar({ version: 'v3', auth: oauth2 });

  let eventData: import('googleapis').calendar_v3.Schema$Event;
  try {
    const response = await calendar.events.insert({
      calendarId: 'primary',
      conferenceDataVersion: 1,
      requestBody: {
        summary: `MediFlow Consultation: ${params.patientName} with Dr. ${params.doctorName}`,
        description: `Online medical consultation via MediFlow.\nAppointment ID: ${params.appointmentId}`,
        start: { dateTime: `${params.date}T${params.startTime}:00`, timeZone: 'Asia/Dhaka' },
        end: { dateTime: `${params.date}T${params.endTime}:00`, timeZone: 'Asia/Dhaka' },
        conferenceData: {
          createRequest: {
            requestId: `mediflow-${params.appointmentId}`,
            conferenceSolutionKey: { type: 'hangoutsMeet' },
          },
        },
      },
    });
    eventData = response.data;
  } catch (err) {
    // Check for token revocation (401 errors from Google)
    const status = (err as { status?: number; code?: number }).status
      ?? (err as { status?: number; code?: number }).code;
    if (status === 401) {
      console.error(
        '[meet] Google token revoked or expired for userId',
        params.doctorUserId,
        '— doctor needs to reconnect Calendar',
      );
    } else {
      console.error('[meet] Calendar event creation failed (non-fatal):', err);
    }
    return null;
  }

  const event = eventData;
  const meetLink =
    event.conferenceData?.entryPoints?.find(
      (ep: import('googleapis').calendar_v3.Schema$EntryPoint) =>
        ep.entryPointType === 'video',
    )?.uri ??
    event.hangoutLink ??
    null;

  if (!meetLink) {
    console.warn('[meet] Calendar event created but no Meet link returned', event.id);
    return null;
  }

  // ── Persist rotated access token if Google issued a new one ──────────────
  const newCreds = oauth2.credentials;
  if (newCreds.access_token && newCreds.access_token !== accessToken) {
    const newEncryptedAccess = encrypt(newCreds.access_token);
    await GoogleToken.updateOne(
      { userId: params.doctorUserId },
      {
        $set: {
          accessToken: newEncryptedAccess,
          expiresAt: newCreds.expiry_date
            ? new Date(newCreds.expiry_date)
            : tokenRecord.expiresAt,
          updatedAt: new Date(),
        },
      },
    );
  }

  return { meetLink, calendarEventId: event.id! };
}

/**
 * Fetches the doctor's userId from the doctors collection given their ObjectId.
 * Used by the payment webhook which only has the doctor ObjectId.
 */
export async function getDoctorUserIdByObjectId(
  doctorObjectId: mongoose.Types.ObjectId | string,
): Promise<string | null> {
  const doc = await mongoose.connection
    .collection('doctors')
    .findOne(
      { _id: new mongoose.Types.ObjectId(String(doctorObjectId)) },
      { projection: { userId: 1 } },
    );
  return typeof doc?.userId === 'string' && doc.userId.trim() ? doc.userId : null;
}
