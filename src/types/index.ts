export type SttProviderId = 'openrouter' | 'openai' | 'groq' | 'siliconflow' | 'custom';
export type LlmProviderId = 'deepseek' | 'openai' | 'siliconflow' | 'ollama' | 'custom';
export type FeishuAuthMode = 'tenant' | 'user_token' | 'lark_cli';

export interface SttSettings {
  provider: SttProviderId;
  baseUrl: string;
  apiKey: string;
  model: string;
  language: string;
}

export interface LlmSettings {
  provider: LlmProviderId;
  baseUrl: string;
  apiKey: string;
  model: string;
  customPrompt: string;
  thinkingEnabled: boolean;
}

export interface FeishuSettings {
  authMode: FeishuAuthMode;
  appId: string;
  appSecret: string;
  userAccessToken: string;
  folderToken: string;
  domain: string;
  autoSave: boolean;
}

export interface AppSettings {
  stt: SttSettings;
  llm: LlmSettings;
  feishu: FeishuSettings;
  demoMode: boolean;
  theme: 'dark' | 'light';
  sttPrompt: string;
  includeRawTranscript: boolean;
}

export interface OrganizedIdea {
  title: string;
  summary: string;
  tags: string[];
  markdown: string;
  nextActions: string[];
}

export type IdeaSyncStatus = 'local' | 'syncing' | 'synced' | 'failed';

export interface IdeaRecord {
  id: string;
  createdAt: string;
  updatedAt: string;
  rawTranscript: string;
  organized: OrganizedIdea | null;
  audioDurationSec: number;
  feishuStatus: IdeaSyncStatus;
  feishuDocUrl?: string;
  feishuDocId?: string;
  feishuError?: string;
}

export interface ProviderPreset<T extends string> {
  id: T;
  label: string;
  baseUrl: string;
  model: string;
  keyUrl?: string;
}

export interface ModelOption {
  id: string;
  name?: string;
}

export const STT_PRESETS: ProviderPreset<SttProviderId>[] = [
  {
    id: 'openrouter',
    label: 'OpenRouter Whisper',
    baseUrl: 'https://openrouter.ai/api/v1',
    model: 'openai/whisper-large-v3',
    keyUrl: 'https://openrouter.ai/keys',
  },
  {
    id: 'openai',
    label: 'OpenAI Whisper',
    baseUrl: 'https://api.openai.com/v1',
    model: 'whisper-1',
    keyUrl: 'https://platform.openai.com/api-keys',
  },
  {
    id: 'groq',
    label: 'Groq Whisper (推荐性价比)',
    baseUrl: 'https://api.groq.com/openai/v1',
    model: 'whisper-large-v3-turbo',
    keyUrl: 'https://console.groq.com/keys',
  },
  {
    id: 'siliconflow',
    label: '硅基流动 SenseVoice',
    baseUrl: 'https://api.siliconflow.cn/v1',
    model: 'FunAudioLLM/SenseVoiceSmall',
    keyUrl: 'https://cloud.siliconflow.cn/account/ak',
  },
  {
    id: 'custom',
    label: '自定义 / 本地 Whisper',
    baseUrl: 'http://127.0.0.1:8000/v1',
    model: 'whisper-1',
  },
];

export const LLM_PRESETS: ProviderPreset<LlmProviderId>[] = [
  {
    id: 'deepseek',
    label: 'DeepSeek (推荐)',
    baseUrl: 'https://api.deepseek.com',
    model: 'deepseek-flash',
    keyUrl: 'https://platform.deepseek.com/api_keys',
  },
  {
    id: 'openai',
    label: 'OpenAI',
    baseUrl: 'https://api.openai.com/v1',
    model: 'gpt-6.3-astra',
    keyUrl: 'https://platform.openai.com/api-keys',
  },
  {
    id: 'siliconflow',
    label: '硅基流动',
    baseUrl: 'https://api.siliconflow.cn/v1',
    model: 'deepseek-ai/DeepSeek-V4.1-Flash',
    keyUrl: 'https://cloud.siliconflow.cn/account/ak',
  },
  {
    id: 'ollama',
    label: 'Ollama 本地模型',
    baseUrl: 'http://127.0.0.1:11434/v1',
    model: 'qwen2.5:7b',
  },
  {
    id: 'custom',
    label: '自定义 (OpenAI 兼容)',
    baseUrl: 'https://api.deepseek.com',
    model: 'deepseek-flash',
  },
];

/**
 * Official STT models from OpenRouter GET /api/v1/audio/transcriptions/models
 * plus curated models for other providers. Custom input is always available.
 */
export const STT_PROVIDER_MODELS: Record<SttProviderId, ModelOption[]> = {
  openrouter: [
    { id: 'openai/whisper-large-v3', name: 'OpenAI: Whisper Large V3' },
    { id: 'openai/whisper-large-v3-turbo', name: 'OpenAI: Whisper Large V3 Turbo' },
    { id: 'openai/gpt-transcribe', name: 'OpenAI: GPT Transcribe' },
    { id: 'openai/gpt-4o-transcribe', name: 'OpenAI: GPT-4o Transcribe' },
    { id: 'openai/gpt-4o-mini-transcribe', name: 'OpenAI: GPT-4o Mini Transcribe' },
    { id: 'openai/whisper-1', name: 'OpenAI: Whisper 1' },
    { id: 'qwen/qwen-audio-3.1-asr-flash', name: 'Qwen: Qwen-Audio-3.1-ASR Flash' },
    { id: 'qwen/qwen-audio-3.1-asr-flash-filetrans', name: 'Qwen: Qwen-Audio-3.1-ASR Flash Filetrans' },
    { id: 'qwen/qwen3-asr-1.7b', name: 'Qwen: Qwen3 ASR 1.7B' },
    { id: 'qwen/qwen3-asr-0.6b', name: 'Qwen: Qwen3 ASR 0.6B' },
    { id: 'google/gemini-3.5-transcribe', name: 'Google: Gemini 3.5 Transcribe' },
    { id: 'google/chirp-3', name: 'Google: Chirp 3' },
    { id: 'deepgram/nova-3', name: 'Deepgram: Nova-3' },
    { id: 'elevenlabs/scribe-v2', name: 'ElevenLabs: Scribe v2' },
    { id: 'elevenlabs/scribe-v2-medical', name: 'ElevenLabs: Scribe v2 Medical' },
    { id: 'assemblyai/universal-3-6-pro', name: 'AssemblyAI: Universal-3.6 Pro' },
    { id: 'assemblyai/universal-3-5-pro', name: 'AssemblyAI: Universal-3.5 Pro' },
    { id: 'mistralai/voxtral-small-transcribe-3-0', name: 'Mistral: Voxtral Small Transcribe 3' },
    { id: 'mistralai/voxtral-mini-transcribe-3-0', name: 'Mistral: Voxtral Mini Transcribe 3' },
    { id: 'mistralai/voxtral-small-24b-2507-stt', name: 'Mistral: Voxtral Small 24B 2507 STT' },
    { id: 'mistralai/voxtral-mini-3b-2507', name: 'Mistral: Voxtral Mini 3B 2507' },
    { id: 'mistralai/voxtral-mini-transcribe', name: 'Mistral: Voxtral Mini Transcribe' },
    { id: 'nvidia/nemotron-3.5-transcribe', name: 'NVIDIA: Nemotron 3.5 Transcribe' },
    { id: 'nvidia/nemotron-3.5-asr-streaming-multilingual-0.6b', name: 'NVIDIA: Nemotron 3.5 ASR Streaming Multilingual 0.6B' },
    { id: 'nvidia/parakeet-tdt-0.6b-v3', name: 'NVIDIA: Parakeet TDT 0.6B v3' },
    { id: 'microsoft/mai-transcribe-2.5', name: 'Microsoft AI: MAI-Transcribe 2.5' },
    { id: 'microsoft/mai-transcribe-2', name: 'Microsoft AI: MAI-Transcribe 2' },
    { id: 'microsoft/mai-transcribe-1.5', name: 'Microsoft AI: MAI-Transcribe 1.5' },
    { id: 'microsoft/azure-llm-speech', name: 'Microsoft: Azure LLM Speech' },
    { id: 'cohere/transcribe-2', name: 'Cohere: Transcribe 2' },
    { id: 'cohere/transcribe-2-nano', name: 'Cohere: Transcribe 2 Nano' },
    { id: 'stepfun/stepaudio-3-asr-max', name: 'StepFun: StepAudio 3 ASR Max' },
    { id: 'x-ai/grok-stt-2.0', name: 'xAI: Grok STT 2.0' },
    { id: 'meta/muse-voice-transcribe-1.0', name: 'Meta: Muse Voice Transcribe 1.0' },
    { id: 'moondream/parakeet-ultra', name: 'Moondream: Parakeet Ultra' },
    { id: 'fish-audio/transcribe-1-pro', name: 'Fish Audio: Transcribe 1 Pro' },
    { id: 'fish-audio/transcribe-1', name: 'Fish Audio: Transcribe 1' },
  ],
  openai: [
    { id: 'whisper-1', name: 'Whisper-1（经典通用）' },
    { id: 'gpt-4o-transcribe', name: 'GPT-4o Transcribe（高准确率）' },
    { id: 'gpt-4o-mini-transcribe', name: 'GPT-4o Mini Transcribe（更快更省）' },
    { id: 'gpt-transcribe', name: 'GPT Transcribe（最新一代）' },
  ],
  groq: [
    { id: 'whisper-large-v3-turbo', name: 'Whisper Large v3 Turbo（极速低价）' },
    { id: 'whisper-large-v3', name: 'Whisper Large v3（更高准确率）' },
    { id: 'distil-whisper-large-v3-en', name: 'Distil Whisper Large v3 EN（仅英文）' },
  ],
  siliconflow: [
    { id: 'FunAudioLLM/SenseVoiceSmall', name: 'SenseVoice Small（中文极速，多语言）' },
    { id: 'TeleAI/TeleASR-V3.2-Ultra', name: 'TeleASR V3.2 Ultra' },
    { id: 'TeleAI/TeleASR-Diarize-V3.0', name: 'TeleASR Diarize V3.0（说话人分离）' },
    { id: 'Qwen/Qwen3-ASR-1.7B', name: 'Qwen3 ASR 1.7B' },
  ],
  custom: [
    { id: 'whisper-1', name: '通用默认模型名（faster-whisper / 本地服务常见）' },
    { id: 'whisper-large-v3', name: 'Whisper Large v3' },
    { id: 'Systran/faster-whisper-large-v3', name: 'faster-whisper large-v3' },
    { id: 'large-v3', name: 'large-v3（whisper.cpp 常见）' },
    { id: 'medium', name: 'medium（本地平衡模型）' },
    { id: 'small', name: 'small（本地轻量模型）' },
    { id: 'base', name: 'base（本地极小模型）' },
  ],
};

/**
 * Curated LLM models per provider (DeepSeek from official /models API,
 * OpenAI from current listings, SiliconFlow from its official model catalog).
 */
export const LLM_PROVIDER_MODELS: Record<LlmProviderId, ModelOption[]> = {
  deepseek: [
    { id: 'deepseek-flash', name: 'DeepSeek-V4.1-Flash（1M 上下文，支持深度思考）' },
    { id: 'deepseek-v4-pro', name: 'DeepSeek-V4-Pro（更强推理，1M 上下文）' },
  ],
  openai: [
    { id: 'gpt-6.3-astra', name: 'GPT-6.3 Astra（最新旗舰）' },
    { id: 'gpt-6.2-astra-pro', name: 'GPT-6.2 Astra Pro' },
    { id: 'gpt-6.2-astra', name: 'GPT-6.2 Astra' },
    { id: 'gpt-6.2-sol-pro', name: 'GPT-6.2 Sol Pro' },
    { id: 'gpt-6.2-sol', name: 'GPT-6.2 Sol' },
    { id: 'gpt-6-astra', name: 'GPT-6 Astra' },
    { id: 'gpt-5.6-sol', name: 'GPT-5.6 Sol' },
    { id: 'gpt-5.6-luna', name: 'GPT-5.6 Luna' },
    { id: 'gpt-5.4', name: 'GPT-5.4' },
    { id: 'gpt-5.4-mini', name: 'GPT-5.4 Mini' },
    { id: 'gpt-5.4-nano', name: 'GPT-5.4 Nano' },
    { id: 'gpt-5.2', name: 'GPT-5.2' },
    { id: 'gpt-5.1', name: 'GPT-5.1' },
    { id: 'gpt-5', name: 'GPT-5' },
    { id: 'gpt-5-mini', name: 'GPT-5 Mini' },
    { id: 'gpt-5-nano', name: 'GPT-5 Nano' },
    { id: 'gpt-4.1', name: 'GPT-4.1' },
    { id: 'gpt-4.1-mini', name: 'GPT-4.1 Mini' },
    { id: 'gpt-4o', name: 'GPT-4o' },
    { id: 'gpt-4o-mini', name: 'GPT-4o Mini（经典轻量）' },
  ],
  siliconflow: [
    { id: 'deepseek-ai/DeepSeek-V4.1-Flash', name: 'DeepSeek-V4.1-Flash（推荐）' },
    { id: 'deepseek-ai/DeepSeek-V4-Pro', name: 'DeepSeek-V4-Pro' },
    { id: 'deepseek-ai/DeepSeek-V4-Flash', name: 'DeepSeek-V4-Flash' },
    { id: 'deepseek-ai/DeepSeek-V3.2', name: 'DeepSeek-V3.2' },
    { id: 'deepseek-ai/DeepSeek-R1', name: 'DeepSeek-R1' },
    { id: 'zai-org/GLM-5.3', name: 'GLM-5.3' },
    { id: 'zai-org/GLM-5.3-Flash', name: 'GLM-5.3-Flash' },
    { id: 'moonshotai/Kimi-K2.6', name: 'Kimi-K2.6' },
    { id: 'Qwen/Qwen3.8-27B', name: 'Qwen3.8 27B' },
    { id: 'Qwen/Qwen3.6-35B-A3B', name: 'Qwen3.6 35B-A3B' },
    { id: 'Qwen/Qwen3.6-27B', name: 'Qwen3.6 27B' },
    { id: 'Qwen/Qwen3-32B', name: 'Qwen3 32B' },
    { id: 'Qwen/Qwen3-14B', name: 'Qwen3 14B' },
    { id: 'Qwen/Qwen3-8B', name: 'Qwen3 8B' },
    { id: 'Qwen/Qwen3.5-9B', name: 'Qwen3.5 9B' },
    { id: 'MiniMaxAI/MiniMax-H3', name: 'MiniMax-H3' },
    { id: 'inclusionAI/Ling-flash-2.0', name: 'Ling-flash-2.0' },
    { id: 'THUDM/GLM-4-9B-0414', name: 'GLM-4 9B' },
    { id: 'Qwen/Qwen2.5-7B-Instruct', name: 'Qwen2.5 7B Instruct' },
    { id: 'Qwen/Qwen2.5-72B-Instruct', name: 'Qwen2.5 72B Instruct' },
  ],
  ollama: [
    { id: 'qwen2.5:7b', name: 'Qwen2.5 7B（本地常用）' },
    { id: 'qwen3:8b', name: 'Qwen3 8B' },
    { id: 'qwen3:14b', name: 'Qwen3 14B' },
    { id: 'qwen3:32b', name: 'Qwen3 32B' },
    { id: 'deepseek-r1:8b', name: 'DeepSeek-R1 8B' },
    { id: 'deepseek-r1:14b', name: 'DeepSeek-R1 14B' },
    { id: 'gemma3:4b', name: 'Gemma 3 4B' },
    { id: 'gemma3:12b', name: 'Gemma 3 12B' },
    { id: 'llama3.2:3b', name: 'Llama 3.2 3B' },
    { id: 'llama3.3:70b', name: 'Llama 3.3 70B' },
    { id: 'mistral:7b', name: 'Mistral 7B' },
  ],
  custom: [],
};
