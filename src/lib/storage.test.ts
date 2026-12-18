import { describe, expect, it } from 'vitest';
import { createDefaultSettings, mergeSettings } from './storage';

describe('settings merge', () => {
  it('fills empty stored fields from environment defaults', () => {
    const defaults = createDefaultSettings();
    defaults.stt.apiKey = 'env-stt-key';
    defaults.stt.provider = 'openrouter';
    defaults.llm.apiKey = 'env-llm-key';
    defaults.feishu.authMode = 'tenant';
    defaults.feishu.appId = 'cli_env';
    defaults.feishu.appSecret = 'secret_env';
    defaults.feishu.folderToken = 'https://team.feishu.cn/drive/folder/fld_env';

    const merged = mergeSettings(defaults, {
      stt: { provider: 'openai', baseUrl: 'https://api.openai.com/v1', apiKey: '', model: 'whisper-1', language: 'zh' },
      llm: { provider: 'deepseek', baseUrl: 'https://api.deepseek.com', apiKey: '', model: 'deepseek-chat', customPrompt: '', thinkingEnabled: false },
      feishu: {
        authMode: 'tenant',
        appId: '',
        appSecret: '',
        userAccessToken: '',
        folderToken: '',
        domain: '',
        autoSave: false,
      },
    });

    expect(merged.stt.provider).toBe('openrouter');
    expect(merged.stt.apiKey).toBe('env-stt-key');
    expect(merged.llm.apiKey).toBe('env-llm-key');
    expect(merged.llm.model).toBe('deepseek-flash');
    expect(merged.feishu.appId).toBe('cli_env');
    expect(merged.feishu.appSecret).toBe('secret_env');
    expect(merged.feishu.folderToken).toBe('https://team.feishu.cn/drive/folder/fld_env');
  });

  it('keeps explicitly stored credentials over defaults', () => {
    const defaults = createDefaultSettings();
    defaults.feishu.appId = 'cli_env';
    defaults.feishu.appSecret = 'secret_env';

    const merged = mergeSettings(defaults, {
      feishu: {
        authMode: 'lark_cli',
        appId: 'cli_user',
        appSecret: 'secret_user',
        userAccessToken: '',
        folderToken: 'fld_user',
        domain: 'https://user.feishu.cn',
        autoSave: true,
      },
    });

    expect(merged.feishu.authMode).toBe('lark_cli');
    expect(merged.feishu.appId).toBe('cli_user');
    expect(merged.feishu.appSecret).toBe('secret_user');
    expect(merged.feishu.folderToken).toBe('fld_user');
    expect(merged.feishu.autoSave).toBe(true);
  });
});
