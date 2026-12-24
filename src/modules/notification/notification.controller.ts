import type { RequestHandler } from 'express';
import { getRequestAuthUser } from '../../middlewares/requireAuth.js';
import catchAsync from '../../utils/catchAsync.js';
import sendResponse from '../../utils/sendResponse.js';
import {
  getNotificationsForUser,
  markNotificationsRead,
} from './notification.service.js';

export const getNotifications: RequestHandler = catchAsync(async (req, res) => {
  const user = getRequestAuthUser(req);
  const data = await getNotificationsForUser(user);

  sendResponse(res, {
    statusCode: 200,
    success: true,
    message: 'Notifications retrieved',
    data,
  });
});

export const markAllNotificationsRead: RequestHandler = catchAsync(
  async (req, res) => {
    const user = getRequestAuthUser(req);
    await markNotificationsRead(user._id);

    sendResponse(res, {
      statusCode: 200,
      success: true,
      message: 'Notifications marked as read',
      data: { unreadCount: 0 },
    });
  },
);
