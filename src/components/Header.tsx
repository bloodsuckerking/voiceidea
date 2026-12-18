import React from 'react';
import { Mic, Moon, Settings, Sparkles, Sun } from 'lucide-react';
import type { AppSettings } from '../types';
import { isLocalEndpoint } from '../lib/format';

interface HeaderProps {
  settings: AppSettings;
  onOpenSettings: () => void;
  onToggleTheme: () => void;
  onToggleDemoMode: () => void;
}

export const Header: React.FC<HeaderProps> = ({
  settings,
  onOpenSettings,
  onToggleTheme,
  onToggleDemoMode,
}) => {
  const sttReady =
    Boolean(settings.stt.baseUrl.trim()) &&
    (Boolean(settings.stt.apiKey.trim()) || isLocalEndpoint(settings.stt.baseUrl));
  const llmReady =
    Boolean(settings.llm.baseUrl.trim()) &&
    (Boolean(settings.llm.apiKey.trim()) || isLocalEndpoint(settings.llm.baseUrl));
  const feishuReady =
    Boolean(settings.feishu.folderToken.trim()) &&
    (settings.feishu.authMode === 'tenant'
      ? Boolean(settings.feishu.appId.trim() && settings.feishu.appSecret.trim())
      : settings.feishu.authMode === 'lark_cli'
        ? typeof window !== 'undefined' && Boolean(window.voiceideaDesktop?.feishuLarkCliCreate)
        : Boolean(settings.feishu.userAccessToken.trim()));

  return (
    <header className="app-header">
      <div className="brand">
        <div className="brand-logo" aria-hidden="true">
          <Mic size={20} strokeWidth={2.4} />
        </div>
        <div>
          <div className="brand-title">
            VoiceIdea <span className="brand-badge">开源</span>
          </div>
          <div className="brand-subtitle">语音记录灵感 · Whisper 转写 · DeepSeek 整理 · 飞书归档</div>
        </div>
      </div>

      <div className="header-actions">
        <div className="status-pills" aria-label="服务配置状态">
          <span className={`status-pill ${settings.demoMode ? 'demo' : sttReady ? 'ok' : 'warn'}`}>
            <i className="dot" />
            Whisper
          </span>
          <span className={`status-pill ${settings.demoMode ? 'demo' : llmReady ? 'ok' : 'warn'}`}>
            <i className="dot" />
            DeepSeek
          </span>
          <span className={`status-pill ${settings.demoMode ? 'demo' : feishuReady ? 'ok' : 'warn'}`}>
            <i className="dot" />
            飞书
          </span>
        </div>

        <button
          type="button"
          className={`btn btn-ghost demo-toggle ${settings.demoMode ? 'active' : ''}`}
          onClick={onToggleDemoMode}
          title="开启后不发起真实 API 请求，使用模拟数据体验完整流程"
        >
          <Sparkles size={15} />
          {settings.demoMode ? '演示模式：开' : '演示模式'}
        </button>

        <button
          type="button"
          className="btn btn-icon"
          onClick={onToggleTheme}
          title={settings.theme === 'dark' ? '切换浅色主题' : '切换深色主题'}
          aria-label="切换主题"
        >
          {settings.theme === 'dark' ? <Sun size={18} /> : <Moon size={18} />}
        </button>

        <button type="button" className="btn btn-primary-soft" onClick={onOpenSettings}>
          <Settings size={16} />
          <span>设置</span>
        </button>
      </div>
    </header>
  );
};
