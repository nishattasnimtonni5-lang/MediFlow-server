import type { Request, RequestHandler } from 'express';
import mongoose, { Types } from 'mongoose';
import AppError from '../errors/AppError.js';
import { getAuthenticatedSession } from '../utils/sessionAuth.js';
import { getBearerJwt } from '../utils/jwt.js';

export interface AuthenticatedAdmin {
  _id: Types.ObjectId;
  id: string;
  name: string;
  email: string;
  role: 'admin';
}

interface AdminUserDocument {
  _id: Types.ObjectId;
  name?: string;
  email?: string;
  role?: string;
  isSuspended?: boolean;
}

declare global {
  namespace Express {
    interface Request {
      admin?: AuthenticatedAdmin;
    }
  }
}

export const getRequestAdmin = (req: Request): AuthenticatedAdmin => {
  if (!req.admin) {
    throw new AppError(401, 'Authentication required');
  }
  return req.admin;
};

export const requireAdmin: RequestHandler = async (req, _res, next) => {
  try {
    const jwt = getBearerJwt(req);
    let userId: string;

    if (jwt) {
      if (jwt.role !== 'admin') {
        throw new AppError(403, 'Admin access required');
      }
      userId = jwt.sub;
    } else {
      const session = await getAuthenticatedSession(req);
      userId = String(session.userId);
    }

    if (!/^[a-f0-9]{24}$/i.test(userId)) {
      throw new AppError(401, 'Invalid or expired session');
    }

    const user = await mongoose.connection
      .collection('user')
      .findOne<AdminUserDocument>({ _id: new Types.ObjectId(userId) });

    if (!user) {
      throw new AppError(401, 'Invalid or expired session');
    }

    if (user.role !== 'admin') {
      throw new AppError(403, 'Admin access required');
    }

    if (user.isSuspended === true) {
      throw new AppError(403, 'Admin account is suspended');
    }

    req.admin = {
      _id: user._id,
      id: String(user._id),
      name: user.name ?? '',
      email: user.email ?? '',
      role: 'admin',
    };
    next();
  } catch (error) {
    next(error);
  }
};
