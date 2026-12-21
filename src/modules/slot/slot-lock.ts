import { randomUUID } from 'node:crypto';
import type { Types } from 'mongoose';
import AppError from '../../errors/AppError.js';
import { SlotLock } from './slot-lock.model.js';

const LOCK_TTL_MS = 60_000;
const LOCK_RENEW_INTERVAL_MS = 20_000;
const LOCK_RETRY_ATTEMPTS = 200;
const LOCK_RETRY_DELAY_MS = 25;

interface AcquiredSlotLock {
  _id: Types.ObjectId;
  doctor: Types.ObjectId;
  date: string;
  owner: string;
  stopHeartbeat: () => void;
}

let lockIndexesPromise: Promise<unknown> | null = null;

const ensureLockIndexes = (): Promise<unknown> => {
  if (!lockIndexesPromise) {
    lockIndexesPromise = SlotLock.init().catch((error: unknown) => {
      lockIndexesPromise = null;
      throw error;
    });
  }
  return lockIndexesPromise;
};

const isDuplicateKeyError = (error: unknown): boolean => {
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    (error as { code?: unknown }).code === 11000
  );
};

const sleep = (ms: number): Promise<void> => {
  return new Promise((resolve) => setTimeout(resolve, ms));
};

const startLockHeartbeat = (
  lockId: Types.ObjectId,
  owner: string,
): (() => void) => {
  const timer = setInterval(() => {
    void SlotLock.updateOne(
      { _id: lockId, owner },
      { $set: { expiresAt: new Date(Date.now() + LOCK_TTL_MS) } },
    ).catch((error: unknown) => {
      console.error('Failed to renew slot lock:', error);
    });
  }, LOCK_RENEW_INTERVAL_MS);

  timer.unref?.();
  return () => clearInterval(timer);
};

const acquireSlotLock = async (
  doctor: Types.ObjectId,
  date: string,
): Promise<AcquiredSlotLock> => {
  await ensureLockIndexes();

  const owner = randomUUID();

  for (let attempt = 0; attempt < LOCK_RETRY_ATTEMPTS; attempt++) {
    const now = new Date();

    try {
      const lock = await SlotLock.findOneAndUpdate(
        {
          doctor,
          date,
          expiresAt: { $lte: now },
        },
        {
          $set: {
            doctor,
            date,
            owner,
            expiresAt: new Date(now.getTime() + LOCK_TTL_MS),
          },
        },
        {
          upsert: true,
          new: true,
          setDefaultsOnInsert: true,
        },
      ).lean<{ _id: Types.ObjectId }>();

      if (lock) {
        return {
          _id: lock._id,
          doctor,
          date,
          owner,
          stopHeartbeat: startLockHeartbeat(lock._id, owner),
        };
      }
    } catch (error) {
      if (!isDuplicateKeyError(error)) {
        throw error;
      }
    }

    if (attempt < LOCK_RETRY_ATTEMPTS - 1) {
      await sleep(LOCK_RETRY_DELAY_MS);
    }
  }

  throw new AppError(
    409,
    'Another slot operation is in progress for this doctor and date. Please try again',
  );
};

const releaseSlotLock = async (lock: AcquiredSlotLock): Promise<void> => {
  lock.stopHeartbeat();
  await SlotLock.deleteOne({
    _id: lock._id,
    doctor: lock.doctor,
    date: lock.date,
    owner: lock.owner,
  });
};

export const withSlotLocks = async <T>(
  doctor: Types.ObjectId,
  dates: string[],
  operation: () => Promise<T>,
): Promise<T> => {
  const orderedDates = [...new Set(dates)].sort();
  const locks: AcquiredSlotLock[] = [];

  try {
    for (const date of orderedDates) {
      locks.push(await acquireSlotLock(doctor, date));
    }
    return await operation();
  } finally {
    for (const lock of [...locks].reverse()) {
      try {
        await releaseSlotLock(lock);
      } catch (error) {
        console.error('Failed to release slot lock:', error);
      }
    }
  }
};
