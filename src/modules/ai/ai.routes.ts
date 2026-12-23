import { Router } from 'express';
import { requireDoctor } from '../../middlewares/requireDoctor.js';
import { requirePatient } from '../../middlewares/requirePatient.js';
import { chatWithAssistant } from './ai.controller.js';
import { aiChatRateLimit } from './ai.rateLimit.js';

const router = Router();

router.post('/chat', requirePatient, aiChatRateLimit, chatWithAssistant);
router.post('/doctor/chat', requireDoctor, aiChatRateLimit, chatWithAssistant);

export const AiRoutes = router;
