import type { RequestHandler } from 'express';
import AppError from '../../errors/AppError.js';

const WINDOW_MS = 10 * 60 * 1000;
const MAX_REQUESTS = 20;
const MAX_ENTRIES = 5000;

interface RateLimitEntry {
  count: number;
  resetAt: number;
}

const store = new Map<string, RateLimitEntry>();

const pruneExpired = (now: number): void => {
  for (const [key, entry] of store) {
    if (entry.resetAt <= now) {
      store.delete(key);
    }
  }
};

const enforceMaxEntries = (): void => {
  while (store.size > MAX_ENTRIES) {
    const oldestKey = store.keys().next().value;
    if (oldestKey === undefined) {
      return;
    }
    store.delete(oldestKey);
  }
};

export const aiChatRateLimit: RequestHandler = (req, res, next) => {
  try {
    const requesterId = req.patient
      ? `patient:${req.patient.id}`
      : req.doctor
        ? `doctor:${req.doctor._id.toString()}`
        : null;
    if (!requesterId) {
      throw new AppError(401, 'Authentication required');
    }
    const now = Date.now();

    if (store.size > MAX_ENTRIES / 2) {
      pruneExpired(now);
    }

    let entry = store.get(requesterId);
    if (!entry || entry.resetAt <= now) {
      entry = { count: 0, resetAt: now + WINDOW_MS };
      store.set(requesterId, entry);
    }

    entry.count += 1;
    enforceMaxEntries();

    const remaining = Math.max(0, MAX_REQUESTS - entry.count);
    const resetSeconds = Math.max(1, Math.ceil((entry.resetAt - now) / 1000));

    res.setHeader('RateLimit-Limit', String(MAX_REQUESTS));
    res.setHeader('RateLimit-Remaining', String(remaining));
    res.setHeader('RateLimit-Reset', String(resetSeconds));

    if (entry.count > MAX_REQUESTS) {
      res.setHeader('Retry-After', String(resetSeconds));
      next(
        new AppError(
          429,
          'Too many AI assistant requests. Please try again later.',
        ),
      );
      return;
    }

    next();
  } catch (error) {
    next(error);
  }
};

export const resetAiChatRateLimiter = (): void => {
  store.clear();
};
