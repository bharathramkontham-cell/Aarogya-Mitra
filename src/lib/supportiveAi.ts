import type { Message, ProgressInfo } from '@huggingface/transformers';
import { SAFETY_BOUNDARY } from './assistant';

export const SUPPORTIVE_AI_MODEL = 'HuggingFaceTB/SmolLM2-360M-Instruct';
export const SUPPORTIVE_AI_MODEL_REVISION = 'a10cc1512eabd3dde888204e902eca88bddb4951';
export const SUPPORTIVE_AI_MAX_INPUT_LENGTH = 500;

export const SUPPORTIVE_AI_SYSTEM_PROMPT = `You are the optional Aarogya Mitra Support Companion. Help with app navigation, how to use non-clinical app features, and brief general encouragement. Do not diagnose, interpret symptoms or test results, recommend medicines, doses, treatment, or medication changes, or discuss interactions. Do not ask for names, contact details, or health information. If asked for medical help, tell the user to contact their doctor or pharmacist; for an immediate emergency, tell them to contact local emergency services. Explain that Aarogya Mitra is a reminder and tracking tool, not a medical provider. Only describe these app features: medication record entry, schedule reminders, dose logging, refill planning, caregiver sharing with patient consent, profile, export, and doctor prescriptions. Be concise, warm, and honest when unsure.`;

export interface ModelDownloadProgress {
  loaded: number;
  total: number;
  percent: number;
}

type ModelProgressCallback = (progress: ModelDownloadProgress) => void;
type SupportiveAiPipeline = Awaited<ReturnType<typeof loadPipeline>>;

let pipelinePromise: Promise<SupportiveAiPipeline> | null = null;

async function selectRuntime(): Promise<{ device: 'wasm' | 'webgpu'; dtype: 'q4' | 'q4f16' }> {
  if (typeof navigator === 'undefined' || !('gpu' in navigator)) {
    return { device: 'wasm', dtype: 'q4' };
  }
  const gpu = (navigator as Navigator & {
    gpu?: { requestAdapter: () => Promise<{ features: { has: (name: string) => boolean } } | null> };
  }).gpu;
  try {
    const adapter = await gpu?.requestAdapter();
    return adapter?.features.has('shader-f16')
      ? { device: 'webgpu', dtype: 'q4f16' }
      : { device: 'wasm', dtype: 'q4' };
  } catch {
    return { device: 'wasm', dtype: 'q4' };
  }
}

async function loadPipeline(onProgress?: ModelProgressCallback) {
  const { pipeline } = await import('@huggingface/transformers');
  const runtime = await selectRuntime();
  return pipeline('text-generation', SUPPORTIVE_AI_MODEL, {
    ...runtime,
    revision: SUPPORTIVE_AI_MODEL_REVISION,
    progress_callback: (event: ProgressInfo) => {
      if (event.status === 'progress_total') {
        onProgress?.({ loaded: event.loaded, total: event.total, percent: event.progress });
      }
    },
  });
}

function getPipeline(onProgress?: ModelProgressCallback): Promise<SupportiveAiPipeline> {
  if (!pipelinePromise) {
    pipelinePromise = loadPipeline(onProgress).catch((error: unknown) => {
      pipelinePromise = null;
      throw error;
    });
  }
  return pipelinePromise;
}

export function extractLocalAssistantText(result: unknown): string {
  if (!Array.isArray(result) || !result[0] || typeof result[0] !== 'object') return '';
  const generatedText = (result[0] as { generated_text?: unknown }).generated_text;
  if (typeof generatedText === 'string') return generatedText.trim();
  if (!Array.isArray(generatedText)) return '';
  const assistantMessage = [...generatedText].reverse().find(
    (message): message is Message => Boolean(
      message
      && typeof message === 'object'
      && 'role' in message
      && message.role === 'assistant'
      && 'content' in message,
    ),
  );
  return typeof assistantMessage?.content === 'string' ? assistantMessage.content.trim() : '';
}

export function isUnsafeSupportiveAiOutput(text: string): boolean {
  return [
    /\b(?:take|start|stop|increase|decrease|double|skip)\b.{0,50}\b(?:medicine|medication|drug|tablet|pill|dose|dosage|mg|mcg|ml|units?)\b/i,
    /\b(?:diagnos(?:is|e)|you have|treatment plan|prescribe|prescription for you)\b/i,
    /\b(?:drug|medicine|medication)\s+interaction\b/i,
  ].some((pattern) => pattern.test(text));
}

export async function generateSupportiveAiReply(
  question: string,
  onProgress?: ModelProgressCallback,
): Promise<string> {
  const generator = await getPipeline(onProgress);
  const messages: Message[] = [
    { role: 'system', content: SUPPORTIVE_AI_SYSTEM_PROMPT },
    { role: 'user', content: question },
  ];
  const result = await generator(messages, { max_new_tokens: 120, do_sample: false });
  const reply = extractLocalAssistantText(result);
  if (!reply) throw new Error('The local AI model returned an empty reply.');
  return isUnsafeSupportiveAiOutput(reply) ? SAFETY_BOUNDARY : reply;
}
