import AppError from '../../errors/AppError.js';
import type { ChatMessage } from './ai.interface.js';

export const AI_CHAT_LIMITS = {
  maxMessages: 20,
  maxMessageLength: 2000,
  maxTotalLength: 16000,
} as const;

const isRecord = (value: unknown): value is Record<string, unknown> => {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
};

export const validateChatMessages = (body: unknown): ChatMessage[] => {
  if (!isRecord(body)) {
    throw new AppError(400, 'Request body must be a JSON object');
  }

  const rawMessages = body.messages;
  if (!Array.isArray(rawMessages)) {
    throw new AppError(400, 'messages must be an array');
  }
  if (rawMessages.length === 0) {
    throw new AppError(400, 'messages must contain at least one message');
  }
  if (rawMessages.length > AI_CHAT_LIMITS.maxMessages) {
    throw new AppError(
      400,
      `messages must contain at most ${AI_CHAT_LIMITS.maxMessages} messages`,
    );
  }

  const messages: ChatMessage[] = [];
  let totalLength = 0;
  let hasUserMessage = false;

  for (let index = 0; index < rawMessages.length; index += 1) {
    const raw = rawMessages[index];
    if (!isRecord(raw)) {
      throw new AppError(400, `messages[${index}] must be an object`);
    }

    const role = raw.role;
    if (role !== 'user' && role !== 'assistant') {
      throw new AppError(
        400,
        `messages[${index}].role must be either "user" or "assistant"`,
      );
    }

    const content = raw.content;
    if (typeof content !== 'string') {
      throw new AppError(400, `messages[${index}].content must be a string`);
    }

    const trimmed = content.trim();
    if (trimmed.length === 0) {
      throw new AppError(
        400,
        `messages[${index}].content cannot be empty`,
      );
    }
    if (trimmed.length > AI_CHAT_LIMITS.maxMessageLength) {
      throw new AppError(
        400,
        `messages[${index}].content must be ${AI_CHAT_LIMITS.maxMessageLength} characters or fewer`,
      );
    }

    totalLength += trimmed.length;
    if (totalLength > AI_CHAT_LIMITS.maxTotalLength) {
      throw new AppError(
        400,
        `Conversation is too long. Total message content must be ${AI_CHAT_LIMITS.maxTotalLength} characters or fewer`,
      );
    }

    if (role === 'user') {
      hasUserMessage = true;
    }
    messages.push({ role, content: trimmed });
  }

  if (!hasUserMessage) {
    throw new AppError(400, 'messages must include at least one user message');
  }
  if (messages[messages.length - 1]?.role !== 'user') {
    throw new AppError(400, 'The last message must be from the user');
  }

  return messages;
};
