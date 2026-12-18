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
  description: string;
  baseUrl: string;
  model: string;
  keyUrl?: string;
}

export const STT_PRESETS: ProviderPreset<SttProviderId>[] = [
  {
    id: 'openrouter',
    label: 'OpenRouter Whisper',
    description: 'OpenRouter 聚合接口，如 openai/whisper-large-v3',
    baseUrl: 'https://openrouter.ai/api/v1',
    model: 'openai/whisper-large-v3',
    keyUrl: 'https://openrouter.ai/keys',
  },
  {
    id: 'openai',
    label: 'OpenAI Whisper',
    description: '官方 Whisper，稳定通用',
    baseUrl: 'https://api.openai.com/v1',
    model: 'whisper-1',
    keyUrl: 'https://platform.openai.com/api-keys',
  },
  {
    id: 'groq',
    label: 'Groq Whisper (推荐性价比)',
    description: '极速 Whisper Large v3 Turbo，价格极低',
    baseUrl: 'https://api.groq.com/openai/v1',
    model: 'whisper-large-v3-turbo',
    keyUrl: 'https://console.groq.com/keys',
  },
  {
    id: 'siliconflow',
    label: '硅基流动 SenseVoice',
    description: '国内直连，中文极速转写',
    baseUrl: 'https://api.siliconflow.cn/v1',
    model: 'FunAudioLLM/SenseVoiceSmall',
    keyUrl: 'https://cloud.siliconflow.cn/account/ak',
  },
  {
    id: 'custom',
    label: '自定义 / 本地 Whisper',
    description: '兼容 OpenAI /audio/transcriptions 的任意服务',
    baseUrl: 'http://127.0.0.1:8000/v1',
    model: 'whisper-1',
  },
];

export const LLM_PRESETS: ProviderPreset<LlmProviderId>[] = [
  {
    id: 'deepseek',
    label: 'DeepSeek (推荐)',
    description: '中文理解与整理能力极强，支持深度思考 (deepseek-flash)',
    baseUrl: 'https://api.deepseek.com',
    model: 'deepseek-flash',
    keyUrl: 'https://platform.deepseek.com/api_keys',
  },
  {
    id: 'openai',
    label: 'OpenAI',
    description: 'GPT-4o mini / GPT-4.1 等模型',
    baseUrl: 'https://api.openai.com/v1',
    model: 'gpt-4o-mini',
    keyUrl: 'https://platform.openai.com/api-keys',
  },
  {
    id: 'siliconflow',
    label: '硅基流动',
    description: '国内直连 DeepSeek / Qwen 等开源模型',
    baseUrl: 'https://api.siliconflow.cn/v1',
    model: 'deepseek-ai/DeepSeek-V3',
    keyUrl: 'https://cloud.siliconflow.cn/account/ak',
  },
  {
    id: 'ollama',
    label: 'Ollama 本地模型',
    description: '完全本地离线运行，无需 API Key',
    baseUrl: 'http://127.0.0.1:11434/v1',
    model: 'qwen2.5:7b',
  },
  {
    id: 'custom',
    label: '自定义 (OpenAI 兼容)',
    description: '兼容 /chat/completions 的任意模型服务',
    baseUrl: 'https://api.deepseek.com',
    model: 'deepseek-flash',
  },
];
