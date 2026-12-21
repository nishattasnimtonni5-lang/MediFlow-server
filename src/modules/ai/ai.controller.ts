import type { RequestHandler } from 'express';
import catchAsync from '../../utils/catchAsync.js';
import sendResponse from '../../utils/sendResponse.js';
import { aiService } from './ai.service.js';
import { validateChatMessages } from './ai.validation.js';

export const chatWithAssistant: RequestHandler = catchAsync(
  async (req, res) => {
    const messages = validateChatMessages(req.body);
    const result = await aiService.chat(messages);

    res.setHeader('Cache-Control', 'no-store');
    sendResponse(res, {
      statusCode: 200,
      success: true,
      message: 'AI health assistant response generated',
      data: result,
    });
  },
);
