import React, { useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  Eye,
  EyeOff,
  ExternalLink,
  Loader2,
  PlugZap,
  RotateCcw,
  Shield,
  X,
  XCircle,
} from 'lucide-react';
import type {
  AppSettings,
  FeishuAuthMode,
  LlmProviderId,
  SttProviderId,
} from '../types';
import { LLM_PRESETS, LLM_PROVIDER_MODELS, STT_PRESETS, STT_PROVIDER_MODELS } from '../types';
import { createDefaultSettings } from '../lib/storage';
import {
  extractFeishuFolderToken,
  extractOriginFromUrl,
} from '../lib/format';
import { testSttConnection } from '../services/stt';
import { testLlmConnection } from '../services/llm';
import { testFeishuConnection } from '../services/feishu';

interface SettingsModalProps {
  open: boolean;
  settings: AppSettings;
  onClose: () => void;
  onSave: (next: AppSettings) => void;
}

type SettingsTab = 'stt' | 'llm' | 'feishu' | 'general';

interface TestState {
  testing: boolean;
  ok?: boolean;
  message?: string;
}

export const SettingsModal: React.FC<SettingsModalProps> = ({
  open,
  settings,
  onClose,
  onSave,
}) => {
  const [draft, setDraft] = useState<AppSettings>(settings);
  const [activeTab, setActiveTab] = useState<SettingsTab>('stt');
  const [showSttKey, setShowSttKey] = useState(false);
  const [showLlmKey, setShowLlmKey] = useState(false);
  const [showFeishuSecret, setShowFeishuSecret] = useState(false);
  const [sttTest, setSttTest] = useState<TestState>({ testing: false });
  const [llmTest, setLlmTest] = useState<TestState>({ testing: false });
  const [feishuTest, setFeishuTest] = useState<TestState>({ testing: false });
  const [customSttModel, setCustomSttModel] = useState(false);
  const [customLlmModel, setCustomLlmModel] = useState(false);

  useEffect(() => {
    if (open) {
      setDraft(settings);
      setSttTest({ testing: false });
      setLlmTest({ testing: false });
      setFeishuTest({ testing: false });
      setCustomSttModel(false);
      setCustomLlmModel(false);
    }
  }, [open, settings]);

  const folderParseInfo = useMemo(() => {
    const raw = draft.feishu.folderToken.trim();
    if (!raw) return { token: '', error: '' };
    try {
      return { token: extractFeishuFolderToken(raw), error: '' };
    } catch (err) {
      return { token: '', error: err instanceof Error ? err.message : String(err) };
    }
  }, [draft.feishu.folderToken]);

  const detectedDomain = useMemo(() => {
    return extractOriginFromUrl(draft.feishu.folderToken);
  }, [draft.feishu.folderToken]);

  if (!open) return null;

  const handleSttPreset = (provider: SttProviderId) => {
    const preset = STT_PRESETS.find((item) => item.id === provider);
    if (!preset) return;
    setDraft((prev) => ({
      ...prev,
      stt: {
        ...prev.stt,
        provider,
        baseUrl: preset.baseUrl,
        model: preset.model,
      },
    }));
    setCustomSttModel(false);
    setSttTest({ testing: false });
  };

  const handleLlmPreset = (provider: LlmProviderId) => {
    const preset = LLM_PRESETS.find((item) => item.id === provider);
    if (!preset) return;
    setDraft((prev) => ({
      ...prev,
      llm: {
        ...prev.llm,
        provider,
        baseUrl: preset.baseUrl,
        model: preset.model,
        thinkingEnabled:
          provider === 'deepseek'
            ? true
            : provider === 'custom'
              ? prev.llm.thinkingEnabled
              : false,
      },
    }));
    setCustomLlmModel(false);
    setLlmTest({ testing: false });
  };

  const handleFeishuAuthMode = (mode: FeishuAuthMode) => {
    setDraft((prev) => ({
      ...prev,
      feishu: { ...prev.feishu, authMode: mode },
    }));
    setFeishuTest({ testing: false });
  };

  const handleTestStt = async () => {
    setSttTest({ testing: true });
    const result = await testSttConnection(draft.stt);
    setSttTest({ testing: false, ok: result.ok, message: result.message });
  };

  const handleTestLlm = async () => {
    setLlmTest({ testing: true });
    const result = await testLlmConnection(draft.llm);
    setLlmTest({ testing: false, ok: result.ok, message: result.message });
  };

  const handleTestFeishu = async () => {
    setFeishuTest({ testing: true });
    const result = await testFeishuConnection(draft.feishu);
    setFeishuTest({ testing: false, ok: result.ok, message: result.message });
  };

  const sttPresetMeta = STT_PRESETS.find((p) => p.id === draft.stt.provider);
  const llmPresetMeta = LLM_PRESETS.find((p) => p.id === draft.llm.provider);
  const sttModelOptions = STT_PROVIDER_MODELS[draft.stt.provider] ?? [];
  const llmModelOptions = LLM_PROVIDER_MODELS[draft.llm.provider] ?? [];
  const sttModelKnown = sttModelOptions.some((item) => item.id === draft.stt.model);
  const llmModelKnown = llmModelOptions.some((item) => item.id === draft.llm.model);
  const showCustomSttInput = sttModelOptions.length === 0 || customSttModel || !sttModelKnown;
  const showCustomLlmInput = llmModelOptions.length === 0 || customLlmModel || !llmModelKnown;
  const selectedSttModelMeta = sttModelOptions.find((item) => item.id === draft.stt.model);
  const selectedLlmModelMeta = llmModelOptions.find((item) => item.id === draft.llm.model);

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-label="应用设置">
      <div className="modal-panel">
        <div className="modal-header">
          <div>
            <h2 className="modal-title">设置与 API 配置</h2>
            <p className="modal-desc">所有 API Key 仅保存在本机设备，不会上传到第三方服务器</p>
          </div>
          <button type="button" className="btn btn-icon" onClick={onClose} aria-label="关闭设置">
            <X size={18} />
          </button>
        </div>

        <div className="settings-tabs" role="tablist">
          <button
            type="button"
            className={`settings-tab ${activeTab === 'stt' ? 'active' : ''}`}
            onClick={() => setActiveTab('stt')}
          >
            语音转文字 (Whisper)
          </button>
          <button
            type="button"
            className={`settings-tab ${activeTab === 'llm' ? 'active' : ''}`}
            onClick={() => setActiveTab('llm')}
          >
            AI 整理 (DeepSeek)
          </button>
          <button
            type="button"
            className={`settings-tab ${activeTab === 'feishu' ? 'active' : ''}`}
            onClick={() => setActiveTab('feishu')}
          >
            飞书文档
          </button>
          <button
            type="button"
            className={`settings-tab ${activeTab === 'general' ? 'active' : ''}`}
            onClick={() => setActiveTab('general')}
          >
            通用与演示
          </button>
        </div>

        <div className="modal-body">
          {activeTab === 'stt' && (
            <div className="settings-section">
              <div className="field-group">
                <label className="field-label">服务商预设</label>
                <select
                  className="input"
                  value={draft.stt.provider}
                  onChange={(e) => handleSttPreset(e.target.value as SttProviderId)}
                >
                  {STT_PRESETS.map((preset) => (
                    <option key={preset.id} value={preset.id}>
                      {preset.label}
                    </option>
                  ))}
                </select>
                {sttPresetMeta?.keyUrl && (
                  <a
                    className="field-help-link"
                    href={sttPresetMeta.keyUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    获取 {sttPresetMeta.label} API Key <ExternalLink size={12} />
                  </a>
                )}
              </div>

              <div className="field-grid-2">
                <div className="field-group">
                  <label className="field-label">Base URL</label>
                  <input
                    type="text"
                    className="input"
                    value={draft.stt.baseUrl}
                    onChange={(e) =>
                      setDraft({
                        ...draft,
                        stt: { ...draft.stt, baseUrl: e.target.value },
                      })
                    }
                    placeholder="https://api.openai.com/v1"
                  />
                </div>
                <div className="field-group">
                  <label className="field-label">模型名称 (Model)</label>
                  {sttModelOptions.length > 0 && (
                    <select
                      className="input"
                      value={showCustomSttInput ? '__custom__' : draft.stt.model}
                      onChange={(e) => {
                        const value = e.target.value;
                        if (value === '__custom__') {
                          setCustomSttModel(true);
                          setDraft({
                            ...draft,
                            stt: { ...draft.stt, model: '' },
                          });
                        } else {
                          setCustomSttModel(false);
                          setDraft({
                            ...draft,
                            stt: { ...draft.stt, model: value },
                          });
                        }
                      }}
                    >
                      {sttModelOptions.map((option) => (
                        <option key={option.id} value={option.id}>
                          {option.id}
                        </option>
                      ))}
                      <option value="__custom__">自定义模型（手动输入）…</option>
                    </select>
                  )}
                  {showCustomSttInput && (
                    <input
                      type="text"
                      className="input"
                      value={draft.stt.model}
                      onChange={(e) =>
                        setDraft({
                          ...draft,
                          stt: { ...draft.stt, model: e.target.value },
                        })
                      }
                      placeholder="输入模型 ID，例如 openai/whisper-large-v3"
                    />
                  )}
                  {!showCustomSttInput && selectedSttModelMeta?.name && (
                    <span className="field-hint">模型说明：{selectedSttModelMeta.name}</span>
                  )}
                </div>
              </div>

              <div className="field-group">
                <label className="field-label">API Key</label>
                <div className="input-with-action">
                  <input
                    type={showSttKey ? 'text' : 'password'}
                    className="input"
                    value={draft.stt.apiKey}
                    onChange={(e) =>
                      setDraft({
                        ...draft,
                        stt: { ...draft.stt, apiKey: e.target.value },
                      })
                    }
                    placeholder="sk-..."
                    autoComplete="off"
                  />
                  <button
                    type="button"
                    className="btn btn-icon input-action-btn"
                    onClick={() => setShowSttKey((v) => !v)}
                    aria-label="显示或隐藏密钥"
                  >
                    {showSttKey ? <EyeOff size={16} /> : <Eye size={16} />}
                  </button>
                </div>
              </div>

              <div className="field-grid-2">
                <div className="field-group">
                  <label className="field-label">识别语言</label>
                  <input
                    type="text"
                    className="input"
                    value={draft.stt.language}
                    onChange={(e) =>
                      setDraft({
                        ...draft,
                        stt: { ...draft.stt, language: e.target.value },
                      })
                    }
                    placeholder="zh（留空为自动检测）"
                  />
                  <span className="field-hint">中文识别填 zh；混合多语言可留空。</span>
                </div>
                <div className="field-group">
                  <label className="field-label">转写提示词（可选）</label>
                  <input
                    type="text"
                    className="input"
                    value={draft.sttPrompt}
                    onChange={(e) => setDraft({ ...draft, sttPrompt: e.target.value })}
                    placeholder="帮助 Whisper 添加标点与保留术语"
                  />
                </div>
              </div>

              <div className="test-connection-row">
                <button
                  type="button"
                  className="btn btn-primary-soft"
                  onClick={handleTestStt}
                  disabled={sttTest.testing}
                >
                  {sttTest.testing ? (
                    <Loader2 size={15} className="spin" />
                  ) : (
                    <PlugZap size={15} />
                  )}
                  测试连接
                </button>
                {sttTest.message && (
                  <span className={`test-result ${sttTest.ok ? 'ok' : 'fail'}`}>
                    {sttTest.ok ? <CheckCircle2 size={15} /> : <XCircle size={15} />}
                    {sttTest.message}
                  </span>
                )}
              </div>
            </div>
          )}

          {activeTab === 'llm' && (
            <div className="settings-section">
              <div className="field-group">
                <label className="field-label">服务商预设</label>
                <select
                  className="input"
                  value={draft.llm.provider}
                  onChange={(e) => handleLlmPreset(e.target.value as LlmProviderId)}
                >
                  {LLM_PRESETS.map((preset) => (
                    <option key={preset.id} value={preset.id}>
                      {preset.label}
                    </option>
                  ))}
                </select>
                {llmPresetMeta?.keyUrl && (
                  <a
                    className="field-help-link"
                    href={llmPresetMeta.keyUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    获取 {llmPresetMeta.label} API Key <ExternalLink size={12} />
                  </a>
                )}
              </div>

              <div className="field-grid-2">
                <div className="field-group">
                  <label className="field-label">Base URL</label>
                  <input
                    type="text"
                    className="input"
                    value={draft.llm.baseUrl}
                    onChange={(e) =>
                      setDraft({
                        ...draft,
                        llm: { ...draft.llm, baseUrl: e.target.value },
                      })
                    }
                    placeholder="https://api.deepseek.com"
                  />
                </div>
                <div className="field-group">
                  <label className="field-label">模型名称 (Model)</label>
                  {llmModelOptions.length > 0 && (
                    <select
                      className="input"
                      value={showCustomLlmInput ? '__custom__' : draft.llm.model}
                      onChange={(e) => {
                        const value = e.target.value;
                        if (value === '__custom__') {
                          setCustomLlmModel(true);
                          setDraft({
                            ...draft,
                            llm: { ...draft.llm, model: '' },
                          });
                        } else {
                          setCustomLlmModel(false);
                          setDraft({
                            ...draft,
                            llm: { ...draft.llm, model: value },
                          });
                        }
                      }}
                    >
                      {llmModelOptions.map((option) => (
                        <option key={option.id} value={option.id}>
                          {option.id}
                        </option>
                      ))}
                      <option value="__custom__">自定义模型（手动输入）…</option>
                    </select>
                  )}
                  {showCustomLlmInput && (
                    <input
                      type="text"
                      className="input"
                      value={draft.llm.model}
                      onChange={(e) =>
                        setDraft({
                          ...draft,
                          llm: { ...draft.llm, model: e.target.value },
                        })
                      }
                      placeholder="输入模型 ID，例如 deepseek-flash"
                    />
                  )}
                  {!showCustomLlmInput && selectedLlmModelMeta?.name && (
                    <span className="field-hint">模型说明：{selectedLlmModelMeta.name}</span>
                  )}
                </div>
              </div>

              <div className="field-group">
                <label className="field-label">API Key</label>
                <div className="input-with-action">
                  <input
                    type={showLlmKey ? 'text' : 'password'}
                    className="input"
                    value={draft.llm.apiKey}
                    onChange={(e) =>
                      setDraft({
                        ...draft,
                        llm: { ...draft.llm, apiKey: e.target.value },
                      })
                    }
                    placeholder="sk-..."
                    autoComplete="off"
                  />
                  <button
                    type="button"
                    className="btn btn-icon input-action-btn"
                    onClick={() => setShowLlmKey((v) => !v)}
                    aria-label="显示或隐藏密钥"
                  >
                    {showLlmKey ? <EyeOff size={16} /> : <Eye size={16} />}
                  </button>
                </div>
              </div>

              <div className="field-group toggle-field">
                <label className="checkbox-row">
                  <input
                    type="checkbox"
                    checked={draft.llm.thinkingEnabled}
                    onChange={(e) =>
                      setDraft({
                        ...draft,
                        llm: { ...draft.llm, thinkingEnabled: e.target.checked },
                      })
                    }
                  />
                  <span>
                    <strong>开启深度思考</strong>：向请求附加 reasoning_effort=&quot;high&quot; 与
                    thinking.enabled（DeepSeek 新模型推荐；若接口不支持会自动降级重试）
                  </span>
                </label>
              </div>

              <div className="field-group">
                <label className="field-label">附加整理偏好（可选）</label>
                <textarea
                  className="textarea textarea-sm"
                  rows={3}
                  value={draft.llm.customPrompt}
                  onChange={(e) =>
                    setDraft({
                      ...draft,
                      llm: { ...draft.llm, customPrompt: e.target.value },
                    })
                  }
                  placeholder="例如：默认按「核心想法 / 关键依据 / 下一步行动」整理，保留所有英文术语..."
                />
              </div>

              <div className="test-connection-row">
                <button
                  type="button"
                  className="btn btn-primary-soft"
                  onClick={handleTestLlm}
                  disabled={llmTest.testing}
                >
                  {llmTest.testing ? (
                    <Loader2 size={15} className="spin" />
                  ) : (
                    <PlugZap size={15} />
                  )}
                  测试连接
                </button>
                {llmTest.message && (
                  <span className={`test-result ${llmTest.ok ? 'ok' : 'fail'}`}>
                    {llmTest.ok ? <CheckCircle2 size={15} /> : <XCircle size={15} />}
                    {llmTest.message}
                  </span>
                )}
              </div>
            </div>
          )}

          {activeTab === 'feishu' && (
            <div className="settings-section">
              <div className="field-group">
                <label className="field-label">鉴权方式</label>
                <div className="segmented-control">
                  <button
                    type="button"
                    className={draft.feishu.authMode === 'lark_cli' ? 'active' : ''}
                    onClick={() => handleFeishuAuthMode('lark_cli')}
                  >
                    本机 lark-cli（桌面端免配置）
                  </button>
                  <button
                    type="button"
                    className={draft.feishu.authMode === 'tenant' ? 'active' : ''}
                    onClick={() => handleFeishuAuthMode('tenant')}
                  >
                    自建应用 App ID / Secret
                  </button>
                  <button
                    type="button"
                    className={draft.feishu.authMode === 'user_token' ? 'active' : ''}
                    onClick={() => handleFeishuAuthMode('user_token')}
                  >
                    直接填 User Access Token
                  </button>
                </div>
              </div>

              {draft.feishu.authMode === 'lark_cli' ? (
                <div className="security-note">
                  <Shield size={18} />
                  <div>
                    <strong>本机 lark-cli 模式（桌面端）</strong>
                    <p>
                      直接复用本机已登录的 lark-cli（--as user）创建飞书文档，无需 App ID/Secret 与文件夹协作权限。仅支持 Windows /
                      macOS 桌面端；当前环境：
                      {typeof window !== 'undefined' && window.voiceideaDesktop?.feishuLarkCliCreate
                        ? 'Electron 桌面端（可直接使用）'
                        : '浏览器 / 安卓等非桌面环境（请用 pnpm desktop:start 启动桌面端，或切换为自建应用模式）'}
                    </p>
                  </div>
                </div>
              ) : draft.feishu.authMode === 'tenant' ? (
                <div className="field-grid-2">
                  <div className="field-group">
                    <label className="field-label">App ID</label>
                    <input
                      type="text"
                      className="input"
                      value={draft.feishu.appId}
                      onChange={(e) =>
                        setDraft({
                          ...draft,
                          feishu: { ...draft.feishu, appId: e.target.value },
                        })
                      }
                      placeholder="cli_xxxxxxxxxx"
                    />
                  </div>
                  <div className="field-group">
                    <label className="field-label">App Secret</label>
                    <div className="input-with-action">
                      <input
                        type={showFeishuSecret ? 'text' : 'password'}
                        className="input"
                        value={draft.feishu.appSecret}
                        onChange={(e) =>
                          setDraft({
                            ...draft,
                            feishu: { ...draft.feishu, appSecret: e.target.value },
                          })
                        }
                        placeholder="应用凭证 Secret"
                        autoComplete="off"
                      />
                      <button
                        type="button"
                        className="btn btn-icon input-action-btn"
                        onClick={() => setShowFeishuSecret((v) => !v)}
                        aria-label="显示或隐藏密钥"
                      >
                        {showFeishuSecret ? <EyeOff size={16} /> : <Eye size={16} />}
                      </button>
                    </div>
                  </div>
                </div>
              ) : (
                <div className="field-group">
                  <label className="field-label">User Access Token</label>
                  <input
                    type="password"
                    className="input"
                    value={draft.feishu.userAccessToken}
                    onChange={(e) =>
                      setDraft({
                        ...draft,
                        feishu: { ...draft.feishu, userAccessToken: e.target.value },
                      })
                    }
                    placeholder="u-xxxxxxxxxxxxxxxx"
                    autoComplete="off"
                  />
                  <span className="field-hint">
                    user_access_token 有效期约 2 小时，过期后需要重新获取；长期使用建议用自建应用模式。
                  </span>
                </div>
              )}

              <div className="field-group">
                <label className="field-label">目标飞书云盘私有文件夹链接（或 token）</label>
                <input
                  type="text"
                  className="input"
                  value={draft.feishu.folderToken}
                  onChange={(e) =>
                    setDraft({
                      ...draft,
                      feishu: { ...draft.feishu, folderToken: e.target.value },
                    })
                  }
                  placeholder="https://xxx.feishu.cn/drive/folder/fldcnXXXX 或 fldcnXXXX"
                />
                {folderParseInfo.error && (
                  <span className="field-error">{folderParseInfo.error}</span>
                )}
                {!folderParseInfo.error && folderParseInfo.token && (
                  <span className="field-hint ok">
                    已解析 folder_token：<code>{folderParseInfo.token}</code>
                    {detectedDomain ? `（域名：${detectedDomain}）` : ''}
                  </span>
                )}
              </div>

              <div className="field-grid-2">
                <div className="field-group">
                  <label className="field-label">飞书网页域名（可选）</label>
                  <input
                    type="text"
                    className="input"
                    value={draft.feishu.domain}
                    onChange={(e) =>
                      setDraft({
                        ...draft,
                        feishu: { ...draft.feishu, domain: e.target.value },
                      })
                    }
                    placeholder={detectedDomain || '留空自动识别，如 https://xxx.feishu.cn'}
                  />
                </div>

                <div className="field-group toggle-field">
                  <label className="field-label">自动归档</label>
                  <label className="checkbox-row">
                    <input
                      type="checkbox"
                      checked={draft.feishu.autoSave}
                      onChange={(e) =>
                        setDraft({
                          ...draft,
                          feishu: { ...draft.feishu, autoSave: e.target.checked },
                        })
                      }
                    />
                    <span>AI 整理完成后自动写入飞书</span>
                  </label>
                  <label className="checkbox-row">
                    <input
                      type="checkbox"
                      checked={draft.includeRawTranscript}
                      onChange={(e) =>
                        setDraft({ ...draft, includeRawTranscript: e.target.checked })
                      }
                    />
                    <span>文档末尾附带原始口述记录</span>
                  </label>
                </div>
              </div>

              <div className="test-connection-row">
                <button
                  type="button"
                  className="btn btn-primary-soft"
                  onClick={handleTestFeishu}
                  disabled={feishuTest.testing || Boolean(folderParseInfo.error)}
                >
                  {feishuTest.testing ? (
                    <Loader2 size={15} className="spin" />
                  ) : (
                    <PlugZap size={15} />
                  )}
                  测试凭证与文件夹权限
                </button>
                {feishuTest.message && (
                  <span className={`test-result ${feishuTest.ok ? 'ok' : 'fail'}`}>
                    {feishuTest.ok ? <CheckCircle2 size={15} /> : <XCircle size={15} />}
                    {feishuTest.message}
                  </span>
                )}
              </div>

              <details className="guide-box" open={!folderParseInfo.token}>
                <summary>飞书自建应用 4 步配置指引（适合浏览器 / 安卓 / 多端通用）</summary>
                <ol className="guide-list">
                  <li>
                    打开{' '}
                    <a
                      href="https://open.feishu.cn/app"
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      飞书开放平台 → 创建企业自建应用
                    </a>
                    ，复制 <code>App ID</code> 与 <code>App Secret</code> 填入上方。
                  </li>
                  <li>
                    进入该应用「权限管理」，开通：<code>docx:document</code>（创建及编辑文档）和{' '}
                    <code>drive:drive</code>（访问云空间文件夹），然后到「版本管理与发布」创建版本并发布。
                  </li>
                  <li>
                    在飞书云盘打开你的私有目标文件夹 → 点击「分享」→ 添加刚才创建的自建应用（或应用机器人）并授予「可编辑」权限。
                  </li>
                  <li>
                    复制该文件夹链接（形如 <code>https://xxx.feishu.cn/drive/folder/fldcn...</code>），粘贴到上方即可。
                  </li>
                </ol>
              </details>
            </div>
          )}

          {activeTab === 'general' && (
            <div className="settings-section">
              <div className="security-note">
                <Shield size={18} />
                <div>
                  <strong>隐私与开源说明</strong>
                  <p>
                    所有 API Key 和飞书凭证仅保存在当前设备的本地存储（localStorage）或本地
                    <code>.env.local</code> 中，不会提交到开源仓库。请勿在公开仓库或截图中泄露密钥。
                  </p>
                </div>
              </div>

              <div className="field-group">
                <label className="field-label">外观主题</label>
                <div className="segmented-control">
                  <button
                    type="button"
                    className={draft.theme === 'dark' ? 'active' : ''}
                    onClick={() => setDraft({ ...draft, theme: 'dark' })}
                  >
                    深色主题
                  </button>
                  <button
                    type="button"
                    className={draft.theme === 'light' ? 'active' : ''}
                    onClick={() => setDraft({ ...draft, theme: 'light' })}
                  >
                    浅色主题
                  </button>
                </div>
              </div>

              <div className="field-group toggle-field">
                <label className="checkbox-row">
                  <input
                    type="checkbox"
                    checked={draft.demoMode}
                    onChange={(e) => setDraft({ ...draft, demoMode: e.target.checked })}
                  />
                  <span>
                    <strong>开启演示模式（Mock）</strong>：不发送任何真实 API
                    请求，使用模拟数据体验录音 → 整理 → 写入飞书的完整流程
                  </span>
                </label>
              </div>

              <div className="field-group">
                <button
                  type="button"
                  className="btn btn-ghost"
                  onClick={() => setDraft(createDefaultSettings())}
                >
                  <RotateCcw size={15} /> 恢复默认配置（清空表单）
                </button>
              </div>
            </div>
          )}
        </div>

        <div className="modal-footer">
          <button type="button" className="btn btn-ghost" onClick={onClose}>
            取消
          </button>
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => {
              onSave(draft);
              onClose();
            }}
          >
            保存设置
          </button>
        </div>
      </div>
    </div>
  );
};
