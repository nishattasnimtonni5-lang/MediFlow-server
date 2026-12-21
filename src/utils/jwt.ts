import { createHmac, timingSafeEqual } from 'node:crypto';
import type { Request } from 'express';
import AppError from '../errors/AppError.js';
import env from '../config/env.js';

export interface JwtClaims {
  sub: string;
  role: string;
}

export interface VerifiedJwt extends JwtClaims {
  iat: number;
  exp: number;
}

const JWT_HEADER = {
  alg: 'HS256',
  typ: 'JWT',
} as const;

const encodeSegment = (value: unknown): string => {
  return Buffer.from(JSON.stringify(value), 'utf8').toString('base64url');
};

const decodeSegment = (segment: string): Record<string, unknown> => {
  try {
    const parsed: unknown = JSON.parse(
      Buffer.from(segment, 'base64url').toString('utf8'),
    );
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      throw new Error('Invalid JWT segment');
    }
    return parsed as Record<string, unknown>;
  } catch {
    throw new AppError(401, 'Invalid or expired token');
  }
};

const getJwtSecret = (): string => {
  const secret = (env.JWT_SECRET || env.BETTER_AUTH_SECRET || '').trim();
  if (!secret) {
    throw new AppError(500, 'Authentication is not configured');
  }
  return secret;
};

const createSignature = (data: string): Buffer => {
  return createHmac('sha256', getJwtSecret()).update(data).digest();
};

export const signJwt = (
  claims: JwtClaims,
  expiresInSeconds = 60 * 60,
): { token: string; expiresIn: number } => {
  const now = Math.floor(Date.now() / 1000);
  const payload: VerifiedJwt = {
    sub: claims.sub,
    role: claims.role,
    iat: now,
    exp: now + expiresInSeconds,
  };
  const signingInput = `${encodeSegment(JWT_HEADER)}.${encodeSegment(payload)}`;
  const signature = createSignature(signingInput).toString('base64url');

  return {
    token: `${signingInput}.${signature}`,
    expiresIn: expiresInSeconds,
  };
};

export const verifyJwt = (token: string): VerifiedJwt => {
  const parts = token.split('.');
  if (parts.length !== 3) {
    throw new AppError(401, 'Invalid or expired token');
  }

  const [headerSegment, payloadSegment, signatureSegment] = parts;
  if (!headerSegment || !payloadSegment || !signatureSegment) {
    throw new AppError(401, 'Invalid or expired token');
  }

  const header = decodeSegment(headerSegment);
  if (header.alg !== 'HS256' || (header.typ && header.typ !== 'JWT')) {
    throw new AppError(401, 'Invalid or expired token');
  }

  const expectedSignature = createSignature(
    `${headerSegment}.${payloadSegment}`,
  );
  let providedSignature: Buffer;
  try {
    providedSignature = Buffer.from(signatureSegment, 'base64url');
  } catch {
    throw new AppError(401, 'Invalid or expired token');
  }

  if (
    providedSignature.length !== expectedSignature.length ||
    !timingSafeEqual(providedSignature, expectedSignature)
  ) {
    throw new AppError(401, 'Invalid or expired token');
  }

  const payload = decodeSegment(payloadSegment);
  const now = Math.floor(Date.now() / 1000);

  if (
    typeof payload.sub !== 'string' ||
    !/^[a-f0-9]{24}$/i.test(payload.sub)
  ) {
    throw new AppError(401, 'Invalid or expired token');
  }

  if (
    typeof payload.exp !== 'number' ||
    !Number.isFinite(payload.exp) ||
    payload.exp <= now
  ) {
    throw new AppError(401, 'Invalid or expired token');
  }

  if (
    typeof payload.iat !== 'number' ||
    !Number.isFinite(payload.iat)
  ) {
    throw new AppError(401, 'Invalid or expired token');
  }

  return {
    sub: payload.sub,
    role: typeof payload.role === 'string' ? payload.role : '',
    iat: payload.iat,
    exp: payload.exp,
  };
};

/**
 * Returns verified JWT claims when an Authorization: Bearer <token> header is
 * present. Returns null when no Authorization header is supplied so callers
 * can fall back to the existing Better Auth session-cookie authentication.
 * Malformed headers and invalid/expired tokens are rejected with 401.
 */
export const getBearerJwt = (req: Request): VerifiedJwt | null => {
  const header = req.headers.authorization;
  if (header === undefined) {
    return null;
  }

  const match = /^Bearer\s+(\S+)$/i.exec(header.trim());
  if (!match) {
    throw new AppError(401, 'Invalid authorization header');
  }

  return verifyJwt(match[1]);
};
