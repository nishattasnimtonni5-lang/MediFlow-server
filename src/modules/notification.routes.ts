import { Router } from 'express';
import { requireAuth } from '../middlewares/requireAuth.js';
import {
  getNotifications,
  markAllNotificationsRead,
} from './notification/notification.controller.js';

const router = Router();

router.use(requireAuth);
router.get('/', getNotifications);
router.post('/read', markAllNotificationsRead);

export const NotificationRoutes = router;
