import { describe, expect, it } from 'vitest';
import { LLM_PRESETS, LLM_PROVIDER_MODELS, STT_PRESETS, STT_PROVIDER_MODELS } from './index';

describe('provider model catalogs', () => {
  it('has unique model ids and includes each provider default model', () => {
    for (const preset of STT_PRESETS) {
      const options = STT_PROVIDER_MODELS[preset.id];
      expect(options.length).toBeGreaterThan(0);
      const ids = options.map((item) => item.id);
      expect(new Set(ids).size).toBe(ids.length);
      expect(ids).toContain(preset.model);
    }

    for (const preset of LLM_PRESETS) {
      const options = LLM_PROVIDER_MODELS[preset.id];
      const ids = options.map((item) => item.id);
      expect(new Set(ids).size).toBe(ids.length);
      if (preset.id === 'custom') {
        expect(options).toHaveLength(0);
      } else {
        expect(options.length).toBeGreaterThan(0);
        expect(ids).toContain(preset.model);
      }
    }
  });

  it('includes official STT models for each provider', () => {
    const ids = (provider: keyof typeof STT_PROVIDER_MODELS) =>
      STT_PROVIDER_MODELS[provider].map((item) => item.id);

    const orIds = ids('openrouter');
    expect(orIds.length).toBeGreaterThanOrEqual(37);
    expect(orIds).toEqual(
      expect.arrayContaining([
        'openai/whisper-large-v3',
        'openai/whisper-large-v3-turbo',
        'openai/gpt-transcribe',
        'openai/gpt-4o-transcribe',
        'openai/gpt-4o-mini-transcribe',
        'qwen/qwen-audio-3.1-asr-flash',
        'deepgram/nova-3',
      ]),
    );

    expect(ids('openai')).toEqual(
      expect.arrayContaining([
        'whisper-1',
        'gpt-4o-transcribe',
        'gpt-4o-mini-transcribe',
        'gpt-transcribe',
      ]),
    );
    expect(ids('groq')).toEqual(
      expect.arrayContaining([
        'whisper-large-v3-turbo',
        'whisper-large-v3',
        'distil-whisper-large-v3-en',
      ]),
    );
    expect(ids('siliconflow')).toEqual(
      expect.arrayContaining([
        'FunAudioLLM/SenseVoiceSmall',
        'TeleAI/TeleASR-V3.2-Ultra',
        'Qwen/Qwen3-ASR-1.7B',
      ]),
    );
  });

  it('includes official LLM models for each provider', () => {
    const ids = (provider: keyof typeof LLM_PROVIDER_MODELS) =>
      LLM_PROVIDER_MODELS[provider].map((item) => item.id);

    expect(ids('deepseek')).toEqual(expect.arrayContaining(['deepseek-flash', 'deepseek-v4-pro']));
    expect(ids('openai')).toEqual(
      expect.arrayContaining(['gpt-6.3-astra', 'gpt-5.4-mini', 'gpt-4o-mini']),
    );
    expect(ids('siliconflow')).toEqual(
      expect.arrayContaining([
        'deepseek-ai/DeepSeek-V4.1-Flash',
        'deepseek-ai/DeepSeek-V4-Pro',
        'Qwen/Qwen3.6-35B-A3B',
        'moonshotai/Kimi-K2.6',
      ]),
    );
    expect(ids('ollama').length).toBeGreaterThanOrEqual(5);
  });
});
