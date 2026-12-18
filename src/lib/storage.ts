import type {
  AppSettings,
  FeishuAuthMode,
  FeishuSettings,
  IdeaRecord,
  LlmProviderId,
  LlmSettings,
  SttProviderId,
  SttSettings,
} from '../types';

export const SETTINGS_STORAGE_KEY = 'voiceidea.settings.v1';
export const IDEAS_STORAGE_KEY = 'voiceidea.ideas.v1';

function envString(key: string, fallback = ''): string {
  const env = (import.meta as unknown as { env?: Record<string, string | undefined> }).env;
  const value = env?.[key];
  return typeof value === 'string' && value.trim() ? value.trim() : fallback;
}

function envBool(key: string, fallback = false): boolean {
  const value = envString(key, '');
  if (!value) return fallback;
  return value.toLowerCase() === 'true' || value === '1';
}

function normalizeSttProvider(value: string): SttProviderId {
  if (
    value === 'openrouter' ||
    value === 'openai' ||
    value === 'groq' ||
    value === 'siliconflow' ||
    value === 'custom'
  ) {
    return value;
  }
  return 'openai';
}

function normalizeLlmProvider(value: string): LlmProviderId {
  if (
    value === 'deepseek' ||
    value === 'openai' ||
    value === 'siliconflow' ||
    value === 'ollama' ||
    value === 'custom'
  ) {
    return value;
  }
  return 'deepseek';
}

function normalizeFeishuAuthMode(value: string): FeishuAuthMode {
  if (value === 'user_token' || value === 'lark_cli') {
    return value;
  }
  return 'tenant';
}

export function createDefaultSettings(): AppSettings {
  const llmProvider = normalizeLlmProvider(envString('VITE_LLM_PROVIDER', 'deepseek'));
  return {
    stt: {
      provider: normalizeSttProvider(envString('VITE_STT_PROVIDER', 'openai')),
      baseUrl: envString('VITE_STT_BASE_URL', 'https://api.openai.com/v1'),
      apiKey: envString('VITE_STT_API_KEY', ''),
      model: envString('VITE_STT_MODEL', 'whisper-1'),
      language: envString('VITE_STT_LANGUAGE', 'zh'),
    },
    llm: {
      provider: llmProvider,
      baseUrl: envString('VITE_LLM_BASE_URL', 'https://api.deepseek.com'),
      apiKey: envString('VITE_LLM_API_KEY', ''),
      model: envString('VITE_LLM_MODEL', 'deepseek-flash'),
      customPrompt: '',
      thinkingEnabled: envBool('VITE_LLM_THINKING', llmProvider === 'deepseek'),
    },
    feishu: {
      authMode: normalizeFeishuAuthMode(envString('VITE_FEISHU_AUTH_MODE', 'tenant')),
      appId: envString('VITE_FEISHU_APP_ID', ''),
      appSecret: envString('VITE_FEISHU_APP_SECRET', ''),
      userAccessToken: envString('VITE_FEISHU_USER_TOKEN', ''),
      folderToken: envString('VITE_FEISHU_FOLDER_TOKEN', ''),
      domain: envString('VITE_FEISHU_DOMAIN', ''),
      autoSave: envBool('VITE_FEISHU_AUTO_SAVE', false),
    },
    demoMode: false,
    theme: 'dark',
    sttPrompt: '以下是普通话口述的灵感笔记，请保留专有名词和英文术语，并自动添加标点符号。',
    includeRawTranscript: true,
  };
}

export function loadSettings(): AppSettings {
  const defaults = createDefaultSettings();
  if (typeof localStorage === 'undefined') {
    return defaults;
  }
  try {
    const raw = localStorage.getItem(SETTINGS_STORAGE_KEY);
    if (!raw) return defaults;
    const parsed = JSON.parse(raw) as Partial<AppSettings>;
    return mergeSettings(defaults, parsed);
  } catch {
    return defaults;
  }
}

export function mergeSettings(defaults: AppSettings, parsed: Partial<AppSettings>): AppSettings {
  const stt: Partial<SttSettings> = parsed.stt ?? {};
  const llm: Partial<LlmSettings> = parsed.llm ?? {};
  const feishu: Partial<FeishuSettings> = parsed.feishu ?? {};

  const useEnvStt = !String(stt.apiKey ?? '').trim() && Boolean(defaults.stt.apiKey.trim());
  const resolvedStt: SttSettings = useEnvStt
    ? { ...defaults.stt }
    : {
        ...defaults.stt,
        ...stt,
        provider: normalizeSttProvider(stt.provider ?? defaults.stt.provider),
      };

  const useEnvLlm = !String(llm.apiKey ?? '').trim() && Boolean(defaults.llm.apiKey.trim());
  const resolvedLlm: LlmSettings = useEnvLlm
    ? {
        ...defaults.llm,
        ...(llm.customPrompt ? { customPrompt: llm.customPrompt } : {}),
      }
    : {
        ...defaults.llm,
        ...llm,
        provider: normalizeLlmProvider(llm.provider ?? defaults.llm.provider),
        thinkingEnabled:
          typeof llm.thinkingEnabled === 'boolean'
            ? llm.thinkingEnabled
            : defaults.llm.thinkingEnabled,
      };

  const resolvedFeishu: FeishuSettings = {
    authMode: normalizeFeishuAuthMode(feishu.authMode ?? defaults.feishu.authMode),
    appId: String(feishu.appId ?? '').trim() ? String(feishu.appId) : defaults.feishu.appId,
    appSecret: String(feishu.appSecret ?? '').trim()
      ? String(feishu.appSecret)
      : defaults.feishu.appSecret,
    userAccessToken: String(feishu.userAccessToken ?? '').trim()
      ? String(feishu.userAccessToken)
      : defaults.feishu.userAccessToken,
    folderToken: String(feishu.folderToken ?? '').trim()
      ? String(feishu.folderToken)
      : defaults.feishu.folderToken,
    domain: String(feishu.domain ?? '').trim() ? String(feishu.domain) : defaults.feishu.domain,
    autoSave:
      typeof feishu.autoSave === 'boolean' ? feishu.autoSave : defaults.feishu.autoSave,
  };

  return {
    stt: resolvedStt,
    llm: resolvedLlm,
    feishu: resolvedFeishu,
    demoMode: typeof parsed.demoMode === 'boolean' ? parsed.demoMode : defaults.demoMode,
    theme: parsed.theme === 'light' || parsed.theme === 'dark' ? parsed.theme : defaults.theme,
    sttPrompt: typeof parsed.sttPrompt === 'string' ? parsed.sttPrompt : defaults.sttPrompt,
    includeRawTranscript:
      typeof parsed.includeRawTranscript === 'boolean'
        ? parsed.includeRawTranscript
        : defaults.includeRawTranscript,
  };
}

export function saveSettings(settings: AppSettings): void {
  if (typeof localStorage === 'undefined') return;
  localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(settings));
}

export function loadIdeas(): IdeaRecord[] {
  if (typeof localStorage === 'undefined') {
    return [];
  }
  try {
    const raw = localStorage.getItem(IDEAS_STORAGE_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is IdeaRecord =>
        typeof item === 'object' &&
        item !== null &&
        typeof (item as IdeaRecord).id === 'string' &&
        typeof (item as IdeaRecord).createdAt === 'string',
    );
  } catch {
    return [];
  }
}

export function saveIdeas(ideas: IdeaRecord[]): void {
  if (typeof localStorage === 'undefined') return;
  try {
    localStorage.setItem(IDEAS_STORAGE_KEY, JSON.stringify(ideas));
  } catch {
    // Ignore storage quota errors gracefully
  }
}

export function exportIdeasAsJson(ideas: IdeaRecord[]): string {
  return JSON.stringify(
    {
      exportedAt: new Date().toISOString(),
      app: 'VoiceIdea',
      version: 1,
      ideas,
    },
    null,
    2,
  );
}
