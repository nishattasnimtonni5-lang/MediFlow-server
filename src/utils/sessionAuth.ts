import { createHmac, timingSafeEqual } from 'node:crypto';
import type { Request } from 'express';
import mongoose from 'mongoose';
import AppError from '../errors/AppError.js';
import env from '../config/env.js';

export interface SessionDocument {
  token?: string;
  userId?: unknown;
  expiresAt?: Date | string;
}

const SESSION_COOKIE_NAMES = [
  'better-auth.session_token',
  '__Secure-better-auth.session_token',
];

const parseCookies = (cookieHeader?: string): Map<string, string> => {
  const cookies = new Map<string, string>();

  if (!cookieHeader) {
    return cookies;
  }

  for (const part of cookieHeader.split(';')) {
    const separatorIndex = part.indexOf('=');
    if (separatorIndex === -1) {
      continue;
    }

    const name = part.slice(0, separatorIndex).trim();
    let value = part.slice(separatorIndex + 1).trim();

    if (value.startsWith('"') && value.endsWith('"')) {
      value = value.slice(1, -1);
    }

    try {
      value = decodeURIComponent(value);
    } catch {
      // Keep the raw value when it is not URI encoded.
    }

    if (name && !cookies.has(name)) {
      cookies.set(name, value);
    }
  }

  return cookies;
};

const verifySignedCookie = (value: string, secret: string): string | null => {
  const signatureStart = value.lastIndexOf('.');
  if (signatureStart < 1) {
    return null;
  }

  const sessionToken = value.slice(0, signatureStart);
  const signature = value.slice(signatureStart + 1);

  if (signature.length !== 44 || !signature.endsWith('=')) {
    return null;
  }

  const expectedSignature = createHmac('sha256', secret)
    .update(sessionToken)
    .digest('base64');

  const signatureBuffer = Buffer.from(signature);
  const expectedBuffer = Buffer.from(expectedSignature);

  if (signatureBuffer.length !== expectedBuffer.length) {
    return null;
  }

  return timingSafeEqual(signatureBuffer, expectedBuffer)
    ? sessionToken
    : null;
};

const getSessionToken = (
  cookieHeader: string | undefined,
  secret: string,
): string | null => {
  const cookies = parseCookies(cookieHeader);

  for (const cookieName of SESSION_COOKIE_NAMES) {
    const cookieValue = cookies.get(cookieName);
    if (!cookieValue) {
      continue;
    }

    const token = verifySignedCookie(cookieValue, secret);
    if (token) {
      return token;
    }
  }

  return null;
};

export const getAuthenticatedSession = async (
  req: Request,
): Promise<SessionDocument> => {
  const secret = env.BETTER_AUTH_SECRET;
  if (!secret) {
    throw new AppError(500, 'Authentication is not configured');
  }

  const sessionToken = getSessionToken(req.headers.cookie, secret);
  if (!sessionToken) {
    throw new AppError(401, 'Authentication required');
  }

  const session = await mongoose.connection
    .collection('session')
    .findOne<SessionDocument>({ token: sessionToken });

  if (!session || session.userId === undefined || session.userId === null) {
    throw new AppError(401, 'Invalid or expired session');
  }

  const expiresAt =
    session.expiresAt instanceof Date
      ? session.expiresAt
      : new Date(session.expiresAt ?? 0);

  if (
    !Number.isFinite(expiresAt.getTime()) ||
    expiresAt.getTime() <= Date.now()
  ) {
    throw new AppError(401, 'Invalid or expired session');
  }

  return session;
};
