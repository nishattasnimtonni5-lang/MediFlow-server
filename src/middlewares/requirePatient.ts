import type { Request, RequestHandler } from 'express';
import mongoose from 'mongoose';
import { Types } from 'mongoose';
import AppError from '../errors/AppError.js';
import { getAuthenticatedSession } from '../utils/sessionAuth.js';
import { getBearerJwt } from '../utils/jwt.js';

export interface AuthenticatedPatient {
  _id: Types.ObjectId;
  id: string;
  name: string;
  email: string;
  role: 'patient';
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
      patient?: AuthenticatedPatient;
    }
  }
}

export const getRequestPatient = (req: Request): AuthenticatedPatient => {
  if (!req.patient) {
    throw new AppError(401, 'Authentication required');
  }
  return req.patient;
};

export const requirePatient: RequestHandler = async (req, _res, next) => {
  try {
    const jwt = getBearerJwt(req);
    let userId: string;

    if (jwt) {
      if (jwt.role !== 'patient') {
        throw new AppError(403, 'Patient access required');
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
      .findOne<UserDocument>({ _id: new Types.ObjectId(userId) });

    if (!user) {
      throw new AppError(401, 'Invalid or expired session');
    }

    if (user.role !== 'patient') {
      throw new AppError(403, 'Patient access required');
    }

    if (user.isSuspended === true) {
      throw new AppError(403, 'Patient account is suspended');
    }

    req.patient = {
      _id: user._id,
      id: String(user._id),
      name: user.name ?? '',
      email: user.email ?? '',
      role: 'patient',
    };
    next();
  } catch (error) {
    next(error);
  }
};
