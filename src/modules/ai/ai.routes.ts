import { Router } from 'express';
import { requirePatient } from '../../middlewares/requirePatient.js';
import { chatWithAssistant } from './ai.controller.js';
import { aiChatRateLimit } from './ai.rateLimit.js';

const router = Router();

router.post('/chat', requirePatient, aiChatRateLimit, chatWithAssistant);

export const AiRoutes = router;
