import { Router } from 'express';
import { requireDoctor } from '../middlewares/requireDoctor.js';
import {
  exchangeCalendarAuthorizationCode,
  getConnectUrl,
  getConnectionStatus,
} from './meet/meet.controller.js';

const router = Router();

/** Doctor-authenticated routes */
router.use(requireDoctor);
router.get('/connect', getConnectUrl);
router.get('/status', getConnectionStatus);
router.post('/exchange', exchangeCalendarAuthorizationCode);

export const MeetRoutes = router;
