import { Router, type RequestHandler } from 'express';
import mongoose, { Types } from 'mongoose';
import AppError from '../errors/AppError.js';
import catchAsync from '../utils/catchAsync.js';
import sendResponse from '../utils/sendResponse.js';
import { getAuthenticatedSession } from '../utils/sessionAuth.js';
import { signJwt } from '../utils/jwt.js';

interface AccountUserDocument {
  _id: Types.ObjectId;
  role?: string;
  isSuspended?: boolean;
}

const issueJwt: RequestHandler = catchAsync(async (req, res) => {
  const session = await getAuthenticatedSession(req);
  const userId = String(session.userId);

  if (!/^[a-f0-9]{24}$/i.test(userId)) {
    throw new AppError(401, 'Invalid or expired session');
  }

  const user = await mongoose.connection
    .collection('user')
    .findOne<AccountUserDocument>({ _id: new Types.ObjectId(userId) });

  if (!user) {
    throw new AppError(401, 'Invalid or expired session');
  }

  if (user.isSuspended === true) {
    throw new AppError(403, 'Account is suspended');
  }

  const role = typeof user.role === 'string' ? user.role.trim() : '';
  if (!role) {
    throw new AppError(403, 'Account role is not configured');
  }

  const { token, expiresIn } = signJwt({ sub: userId, role });

  sendResponse(res, {
    statusCode: 200,
    success: true,
    message: 'JWT issued successfully',
    data: {
      token,
      tokenType: 'Bearer',
      expiresIn,
    },
  });
});

const router = Router();

router.post('/token', issueJwt);

export const AuthRoutes = router;
