import type { Request, RequestHandler } from 'express';
import mongoose from 'mongoose';
import type { Types } from 'mongoose';
import AppError from '../errors/AppError.js';
import { getAuthenticatedSession } from '../utils/sessionAuth.js';

export interface AuthenticatedUser {
  _id: Types.ObjectId;
  id: string;
  name: string;
  email: string;
  role: string;
}

interface UserDocument {
  _id: Types.ObjectId;
  name?: string;
  email?: string;
  role?: string;
  isSuspended?: boolean;
}

declare global {
  namespace Express {
    interface Request {
      authUser?: AuthenticatedUser;
    }
  }
}

export const getRequestAuthUser = (req: Request): AuthenticatedUser => {
  if (!req.authUser) {
    throw new AppError(401, 'Authentication required');
  }

  return req.authUser;
};

/**
 * Authenticates any active Better Auth session, regardless of account role.
 * Used for features available to every signed-in MediFlow user.
 */
export const requireAuth: RequestHandler = async (req, _res, next) => {
  try {
    const session = await getAuthenticatedSession(req);
    const userId = String(session.userId);

    if (!/^[a-f0-9]{24}$/i.test(userId)) {
      throw new AppError(401, 'Invalid or expired session');
    }

    const user = await mongoose.connection
      .collection('user')
      .findOne<UserDocument>({ _id: new mongoose.Types.ObjectId(userId) });

    if (!user) {
      throw new AppError(401, 'Invalid or expired session');
    }

    if (user.isSuspended === true) {
      throw new AppError(403, 'Account is suspended');
    }

    req.authUser = {
      _id: user._id,
      id: String(user._id),
      name: user.name ?? '',
      email: user.email ?? '',
      role: typeof user.role === 'string' ? user.role.trim() : '',
    };

    next();
  } catch (error) {
    next(error);
  }
};
