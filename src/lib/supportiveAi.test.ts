import { beforeEach, describe, expect, it, vi } from 'vitest';

const { mockPipeline, mockGenerator } = vi.hoisted(() => ({
  mockPipeline: vi.fn(),
  mockGenerator: vi.fn(),
}));

vi.mock('@huggingface/transformers', () => ({ pipeline: mockPipeline }));

import {
  extractLocalAssistantText,
  generateSupportiveAiReply,
  isUnsafeSupportiveAiOutput,
  SUPPORTIVE_AI_MAX_INPUT_LENGTH,
  SUPPORTIVE_AI_MODEL,
  SUPPORTIVE_AI_MODEL_REVISION,
  SUPPORTIVE_AI_SYSTEM_PROMPT,
} from './supportiveAi';

describe('on-device supportive AI', () => {
  beforeEach(() => {
    mockGenerator.mockReset();
    mockPipeline.mockReset();
  });

  it('pins the small instruct model and limits question size', () => {
    expect(SUPPORTIVE_AI_MODEL).toBe('HuggingFaceTB/SmolLM2-360M-Instruct');
    expect(SUPPORTIVE_AI_MODEL_REVISION).toMatch(/^[a-f0-9]{40}$/);
    expect(SUPPORTIVE_AI_MAX_INPUT_LENGTH).toBe(500);
  });

  it('extracts the last assistant message from a generated chat', () => {
    expect(extractLocalAssistantText([
      { generated_text: [
        { role: 'user', content: 'How do I use this app?' },
        { role: 'assistant', content: 'Start in the dashboard.' },
      ] },
    ])).toBe('Start in the dashboard.');
    expect(extractLocalAssistantText([])).toBe('');
  });

  it('runs only the user question through the local model and filters unsafe output', async () => {
    mockGenerator.mockResolvedValue([
      { generated_text: [{ role: 'assistant', content: 'Open the Profile page to review settings.' }] },
    ]);
    mockPipeline.mockResolvedValue(mockGenerator);

    await expect(generateSupportiveAiReply('How do I change settings?')).resolves.toBe(
      'Open the Profile page to review settings.',
    );
    expect(mockPipeline).toHaveBeenCalledWith(
      'text-generation',
      SUPPORTIVE_AI_MODEL,
      expect.objectContaining({ revision: SUPPORTIVE_AI_MODEL_REVISION }),
    );
    expect(mockGenerator).toHaveBeenCalledWith([
      { role: 'system', content: SUPPORTIVE_AI_SYSTEM_PROMPT },
      { role: 'user', content: 'How do I change settings?' },
    ], { max_new_tokens: 120, do_sample: false });
  });

  it('replaces model text that gives medicine or dose instructions', () => {
    expect(isUnsafeSupportiveAiOutput('Take 2 mg tonight.')).toBe(true);
    expect(isUnsafeSupportiveAiOutput('Open the Profile page from the navigation menu.')).toBe(false);
  });
});
