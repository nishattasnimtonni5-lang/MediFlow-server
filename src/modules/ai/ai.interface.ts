import type { PublicDoctor } from '../doctor/doctor.interface.js';

export type ChatRole = 'user' | 'assistant';

export interface ChatMessage {
  role: ChatRole;
  content: string;
}

export interface AiModelOutput {
  assistantMessage: string;
  recommendedDepartment: string | null;
  requiresUrgentAttention: boolean;
}

export interface AiChatResponse {
  assistantMessage: string;
  recommendedDepartment: string | null;
  suggestedDoctors: PublicDoctor[];
  safetyDisclaimer: string;
  requiresUrgentAttention: boolean;
}
