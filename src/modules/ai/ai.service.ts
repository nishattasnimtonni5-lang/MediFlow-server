import { GoogleGenAI, ContinuationInterruptedError } from '@google/genai';
import type { Interactions } from '@google/genai';
import env from '../../config/env.js';
import AppError from '../../errors/AppError.js';
import type { PublicDoctor } from '../doctor/doctor.interface.js';
import { doctorService } from '../doctor/doctor.service.js';
import {
  SAFETY_DISCLAIMER,
  URGENT_NOTICE,
  buildSystemPrompt,
  detectUrgentSymptoms,
} from './ai.constants.js';
import type {
  AiChatResponse,
  AiModelOutput,
  ChatMessage,
} from './ai.interface.js';

const MAX_OUTPUT_TOKENS = 1000;
const MAX_SUGGESTED_DOCTORS = 3;
const MAX_ASSISTANT_MESSAGE_LENGTH = 6000;

const isRecord = (value: unknown): value is Record<string, unknown> => {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
};

const getNumericStatus = (value: unknown): number | undefined => {
  return typeof value === 'number' && Number.isInteger(value)
    ? value
    : undefined;
};

const getErrorStatus = (error: unknown): number | undefined => {
  if (!isRecord(error)) {
    return undefined;
  }

  const direct =
    getNumericStatus(error.status) ??
    getNumericStatus(error.statusCode) ??
    getNumericStatus(error.httpStatus);
  if (direct !== undefined) {
    return direct;
  }

  if (isRecord(error.response)) {
    return (
      getNumericStatus(error.response.status) ??
      getNumericStatus(error.response.statusCode)
    );
  }

  return undefined;
};

const sanitizeErrorMessage = (message: string): string => {
  return message
    .replace(/\bAIza[0-9A-Za-z_-]{20,}\b/g, '[redacted]')
    .replace(/\bAQ\.[0-9A-Za-z_-]{20,}\b/g, '[redacted]')
    .slice(0, 500);
};

const getErrorLogDetails = (error: unknown): Record<string, unknown> => {
  if (!(error instanceof Error)) {
    return { name: 'UnknownError' };
  }

  const cause = error.cause;
  const details: Record<string, unknown> = {
    name: error.name,
    message: sanitizeErrorMessage(error.message),
  };

  if (cause instanceof Error) {
    details.causeName = cause.name;
    details.causeMessage = sanitizeErrorMessage(cause.message);
  }
  if (isRecord(cause) && typeof cause.code === 'string') {
    details.causeCode = cause.code;
  }

  return details;
};

const getDevelopmentDiagnostic = (
  error: unknown,
  status?: number,
): string => {
  if (env.NODE_ENV !== 'development') {
    return '';
  }

  const details = getErrorLogDetails(error);
  const causeCode = details.causeCode;
  const responseStatus = status ?? getErrorStatus(error);
  const errorName =
    error instanceof Error ? error.name : 'UnknownError';
  const errorMessage =
    error instanceof Error ? sanitizeErrorMessage(error.message) : undefined;
  const diagnostic = [
    responseStatus === undefined ? undefined : `HTTP ${responseStatus}`,
    typeof causeCode === 'string' ? causeCode : errorName,
    errorMessage,
  ]
    .filter(Boolean)
    .join(', ');

  return diagnostic ? ` [${diagnostic}]` : '';
};

/**
 * Build the JSON schema used by both Gemini APIs.
 */
const buildResponseSchema = (
  specializations: string[],
): Record<string, unknown> => {
  const departmentDescription =
    specializations.length > 0
      ? 'The most appropriate available medical department for the concern, or null when no listed department fits.'
      : 'No verified departments are available; return null unless a department is clearly needed.';
  const departmentStringSchema: Record<string, unknown> = {
    type: 'string',
    ...(specializations.length > 0 ? { enum: specializations } : {}),
  };
  const recommendedDepartment: Record<string, unknown> = {
    anyOf: [departmentStringSchema, { type: 'null' }],
    description: departmentDescription,
  };

  return {
    type: 'object',
    properties: {
      assistantMessage: {
        type: 'string',
        description:
          'Cautious, general health guidance for the patient. Do not diagnose or prescribe medication.',
      },
      recommendedDepartment,
      requiresUrgentAttention: {
        type: 'boolean',
        description:
          'True when the described symptoms may require immediate emergency care.',
      },
    },
    required: [
      'assistantMessage',
      'recommendedDepartment',
      'requiresUrgentAttention',
    ],
    additionalProperties: false,
  };
};

const extractInteractionText = (interaction: unknown): string | undefined => {
  if (!isRecord(interaction)) {
    return undefined;
  }

  if (
    typeof interaction.output_text === 'string' &&
    interaction.output_text.trim().length > 0
  ) {
    return interaction.output_text;
  }

  const steps = interaction.steps;
  if (!Array.isArray(steps)) {
    return undefined;
  }

  const textParts: string[] = [];
  let collecting = false;
  outer: for (let index = steps.length - 1; index >= 0; index -= 1) {
    const step = steps[index];
    if (!isRecord(step)) {
      continue;
    }
    if (step.type === 'user_input') {
      break;
    }
    if (step.type === 'thought') {
      continue;
    }
    if (step.type !== 'model_output') {
      if (collecting) {
        break;
      }
      continue;
    }
    if (!Array.isArray(step.content)) {
      continue;
    }

    for (
      let contentIndex = step.content.length - 1;
      contentIndex >= 0;
      contentIndex -= 1
    ) {
      const content = step.content[contentIndex];
      if (isRecord(content) && content.type === 'text') {
        collecting = true;
        textParts.push(typeof content.text === 'string' ? content.text : '');
      } else if (collecting) {
        break outer;
      }
    }
  }

  const text = textParts.reverse().join('');
  return text.trim().length > 0 ? text : undefined;
};

const getInteractionErrorDetails = (
  interaction: Interactions.Interaction,
): Array<{ code?: string; message?: string }> => {
  if (!Array.isArray(interaction.errors)) {
    return [];
  }

  return interaction.errors.slice(0, 5).map((error) => ({
    ...(typeof error?.code === 'string' ? { code: error.code } : {}),
    ...(typeof error?.message === 'string'
      ? { message: sanitizeErrorMessage(error.message) }
      : {}),
  }));
};

/**
 * Map a ChatMessage array to `Array<Step>` for the Interactions API.
 *
 * The Interactions API uses a step-based history where:
 *   - user turns  → `UserInputStep`  (`type: 'user_input'`)
 *   - model turns → `ModelOutputStep` (`type: 'model_output'`)
 *
 * Each step holds an array of `Content_2`; for text we use `TextContent`
 * (`type: 'text', text: string`).
 */
const buildSteps = (
  messages: ChatMessage[],
): Interactions.Step[] => {
  return messages.map((message): Interactions.Step => {
    const content: Interactions.TextContent[] = [
      { type: 'text', text: message.content },
    ];
    if (message.role === 'user') {
      return { type: 'user_input', content } satisfies Interactions.UserInputStep;
    }
    // 'assistant' → model_output
    return { type: 'model_output', content } satisfies Interactions.ModelOutputStep;
  });
};

/**
 * Call the Gemini Interactions API (non-streaming, `store: false`).
 * Returns the raw text from `output_text`.
 * Throws `AppError` for every recoverable error category.
 */
const requestGemini = async (
  messages: ChatMessage[],
  specializations: string[],
): Promise<string> => {
  const apiKey = env.GEMINI_API_KEY.trim();
  if (!apiKey) {
    throw new AppError(503, 'AI health assistant is not configured');
  }

  const ai = new GoogleGenAI({ apiKey });

  const params = {
    model: env.GEMINI_MODEL,
    store: false,
    stream: false as const,
    system_instruction: buildSystemPrompt(specializations),
    input: buildSteps(messages),
    generation_config: {
      max_output_tokens: MAX_OUTPUT_TOKENS,
      temperature: 0.2,
    },
    response_format: {
      type: 'text' as const,
      mime_type: 'application/json' as const,
      schema: buildResponseSchema(specializations),
    },
  };

  try {
    let text: string | undefined;
    try {
      const interaction = await ai.interactions.create(params, {
        timeout_ms: env.GEMINI_TIMEOUT_MS,
        retries: { strategy: 'none' },
      });

      const interactionErrors = getInteractionErrorDetails(interaction);
      if (
        interaction.status !== 'completed' &&
        interaction.status !== 'requires_continuation'
      ) {
        console.error('[ai] Gemini interaction non-completed status', {
          status: interaction.status,
          ...(interactionErrors.length > 0
            ? { errors: interactionErrors }
            : {}),
        });
        throw new AppError(
          502,
          'AI health assistant returned an incomplete response. Please try again.',
        );
      }

      if (interactionErrors.length > 0) {
        console.error('[ai] Gemini interaction reported errors', {
          status: interaction.status,
          errors: interactionErrors,
        });
        throw new AppError(
          502,
          'AI health assistant returned an incomplete response. Please try again.',
        );
      }

      text = extractInteractionText(interaction);
    } catch (error: unknown) {
      if (getErrorStatus(error) !== 404) {
        throw error;
      }

      console.warn(
        '[ai] Gemini Interactions API returned 404; retrying with generateContent',
        getErrorLogDetails(error),
      );
      const response = await ai.models.generateContent({
        model: env.GEMINI_MODEL,
        contents: messages.map((message) => ({
          role: message.role === 'assistant' ? ('model' as const) : ('user' as const),
          parts: [{ text: message.content }],
        })),
        config: {
          systemInstruction: buildSystemPrompt(specializations),
          maxOutputTokens: MAX_OUTPUT_TOKENS,
          temperature: 0.2,
          responseMimeType: 'application/json',
          responseJsonSchema: buildResponseSchema(specializations),
          httpOptions: {
            timeout: env.GEMINI_TIMEOUT_MS,
            retryOptions: { attempts: 1 },
          },
        },
      });
      text = response.text;
    }

    if (!text || text.trim().length === 0) {
      throw new AppError(
        502,
        'AI health assistant returned an empty response. Please try again.',
      );
    }

    return text.trim();
  } catch (error: unknown) {
    if (error instanceof AppError) {
      throw error;
    }

    // Timeout during automatic continuation.
    if (error instanceof ContinuationInterruptedError) {
      throw new AppError(
        504,
        'AI health assistant timed out. Please try again.',
      );
    }

    const status = getErrorStatus(error);
    if (status !== undefined) {
      if (status === 429) {
        throw new AppError(
          503,
          `AI health assistant is temporarily busy. Please try again shortly.${getDevelopmentDiagnostic(error, status)}`,
        );
      }
      if (status === 400 || status === 401 || status === 403 || status === 404) {
        console.error('[ai] Gemini request rejected', {
          status,
          ...getErrorLogDetails(error),
        });
        throw new AppError(
          503,
          `AI health assistant is temporarily unavailable.${getDevelopmentDiagnostic(error, status)}`,
        );
      }
      if (status >= 500) {
        console.error('[ai] Gemini upstream error', {
          status,
          ...getErrorLogDetails(error),
        });
        throw new AppError(
          503,
          `AI health assistant is temporarily unavailable. Please try again later.${getDevelopmentDiagnostic(error, status)}`,
        );
      }
      console.error('[ai] Gemini API error', {
        status,
        ...getErrorLogDetails(error),
      });
      throw new AppError(
        503,
        `AI health assistant is currently unreachable. Please try again later.${getDevelopmentDiagnostic(error, status)}`,
      );
    }

    // Abort / network-level errors (DOMException AbortError, fetch errors).
    if (error instanceof Error) {
      const name = error.name;
      const msg = error.message;
      if (
        name === 'AbortError' ||
        msg.toLowerCase().includes('abort') ||
        msg.toLowerCase().includes('timeout') ||
        msg.toLowerCase().includes('econnaborted') ||
        msg.toLowerCase().includes('etimedout')
      ) {
        throw new AppError(
          504,
          'AI health assistant timed out. Please try again.',
        );
      }
      console.error('[ai] Gemini request failed', getErrorLogDetails(error));
      throw new AppError(
        503,
        `AI health assistant is currently unreachable. Please try again later.${getDevelopmentDiagnostic(error)}`,
      );
    }

    console.error('[ai] Unexpected AI request failure');
    throw new AppError(503, 'AI health assistant is temporarily unavailable.');
  }
};

const parseModelOutput = (rawText: string): AiModelOutput => {
  const cleaned = rawText
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();

  let parsed: unknown;
  try {
    parsed = JSON.parse(cleaned);
  } catch {
    throw new AppError(
      502,
      'AI health assistant returned an invalid response. Please try again.',
    );
  }

  if (!isRecord(parsed)) {
    throw new AppError(
      502,
      'AI health assistant returned an invalid response. Please try again.',
    );
  }

  const assistantMessage =
    typeof parsed.assistantMessage === 'string'
      ? parsed.assistantMessage.trim()
      : '';
  if (
    !assistantMessage ||
    assistantMessage.length > MAX_ASSISTANT_MESSAGE_LENGTH
  ) {
    throw new AppError(
      502,
      'AI health assistant returned an invalid response. Please try again.',
    );
  }

  const rawDepartment = parsed.recommendedDepartment;
  if (rawDepartment !== null && typeof rawDepartment !== 'string') {
    throw new AppError(
      502,
      'AI health assistant returned an invalid response. Please try again.',
    );
  }
  const recommendedDepartment =
    typeof rawDepartment === 'string' && rawDepartment.trim().length > 0
      ? rawDepartment.trim()
      : null;

  if (typeof parsed.requiresUrgentAttention !== 'boolean') {
    throw new AppError(
      502,
      'AI health assistant returned an invalid response. Please try again.',
    );
  }

  return {
    assistantMessage,
    recommendedDepartment,
    requiresUrgentAttention: parsed.requiresUrgentAttention,
  };
};

const normalizeDepartment = (
  value: string | null,
  specializations: string[],
): string | null => {
  if (!value) {
    return null;
  }
  const normalized = value.trim().toLowerCase();
  return (
    specializations.find(
      (specialization) => specialization.toLowerCase() === normalized,
    ) ?? null
  );
};

const chat = async (messages: ChatMessage[]): Promise<AiChatResponse> => {
  const specializations = await doctorService.getVerifiedSpecializations();
  const rawText = await requestGemini(messages, specializations);
  const modelOutput = parseModelOutput(rawText);

  const requiresUrgentAttention =
    modelOutput.requiresUrgentAttention || detectUrgentSymptoms(messages);
  const recommendedDepartment = normalizeDepartment(
    modelOutput.recommendedDepartment,
    specializations,
  );

  let assistantMessage = modelOutput.assistantMessage;
  if (
    requiresUrgentAttention &&
    !assistantMessage.toLowerCase().includes('local emergency service')
  ) {
    assistantMessage = `${URGENT_NOTICE}\n\n${assistantMessage}`;
  }

  let suggestedDoctors: PublicDoctor[] = [];
  if (!requiresUrgentAttention && recommendedDepartment) {
    suggestedDoctors =
      await doctorService.getVerifiedDoctorsByDepartment(
        recommendedDepartment,
        MAX_SUGGESTED_DOCTORS,
      );
  }

  return {
    assistantMessage,
    recommendedDepartment,
    suggestedDoctors,
    safetyDisclaimer: SAFETY_DISCLAIMER,
    requiresUrgentAttention,
  };
};

export const aiService = {
  chat,
};
