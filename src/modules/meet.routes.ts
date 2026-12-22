import { Router } from 'express';
import { requireDoctor } from '../middlewares/requireDoctor.js';
import {
  getConnectUrl,
  getConnectionStatus,
  handleCallback,
} from './meet/meet.controller.js';

const router = Router();

/** Public callback — Google redirects here after the doctor grants access */
router.get('/callback', handleCallback);

/** Doctor-authenticated routes */
router.use(requireDoctor);
router.get('/connect', getConnectUrl);
router.get('/status', getConnectionStatus);

export const MeetRoutes = router;
