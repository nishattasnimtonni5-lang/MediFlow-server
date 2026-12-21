import { Router } from 'express';
import { requireDoctor } from '../middlewares/requireDoctor.js';
import { getOperatorAnalytics } from './analytics/analytics.controller.js';

const router = Router();

router.use(requireDoctor);

router.get('/operator', getOperatorAnalytics);

export const AnalyticsRoutes = router;
