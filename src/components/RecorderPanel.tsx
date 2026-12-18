import React from 'react';
import { Keyboard, Mic, Square, X, Loader2, Wand2, Sparkles } from 'lucide-react';
import { formatDuration } from '../lib/format';

export type PipelineStep = 'idle' | 'transcribing' | 'organizing' | 'publishing';

interface RecorderPanelProps {
  recording: boolean;
  recordingMode: 'new' | 'append';
  elapsedSec: number;
  audioLevel: number;
  transcribedChunksCount: number;
  pipelineStep: PipelineStep;
  demoMode: boolean;
  hasTranscript: boolean;
  hasOrganized: boolean;
  hasFeishuLink: boolean;
  customInstruction: string;
  onCustomInstructionChange: (value: string) => void;
  onToggleRecord: () => void;
  onContinueRecord: () => void;
  onCancelRecord: () => void;
  onOrganize: () => void;
  onClear: () => void;
}

export const RecorderPanel: React.FC<RecorderPanelProps> = ({
  recording,
  recordingMode,
  elapsedSec,
  audioLevel,
  transcribedChunksCount,
  pipelineStep,
  demoMode,
  hasTranscript,
  hasOrganized,
  hasFeishuLink,
  customInstruction,
  onCustomInstructionChange,
  onToggleRecord,
  onContinueRecord,
  onCancelRecord,
  onOrganize,
  onClear,
}) => {
  const isBusy = pipelineStep !== 'idle';
  const scale = 1 + audioLevel * 0.48;

  const steps: Array<{ key: string; label: string; state: 'pending' | 'active' | 'done' }> = [
    {
      key: 'record',
      label: '1. 语音录音',
      state: recording ? 'active' : hasTranscript || hasOrganized ? 'done' : 'pending',
    },
    {
      key: 'stt',
      label: '2. Whisper 分段转写',
      state:
        pipelineStep === 'transcribing' || (recording && hasTranscript)
          ? 'active'
          : hasTranscript && !recording
            ? 'done'
            : 'pending',
    },
    {
      key: 'llm',
      label: '3. DeepSeek 整理',
      state:
        pipelineStep === 'organizing'
          ? 'active'
          : hasOrganized
            ? 'done'
            : 'pending',
    },
    {
      key: 'feishu',
      label: '4. 写入飞书',
      state:
        pipelineStep === 'publishing'
          ? 'active'
          : hasFeishuLink
            ? 'done'
            : 'pending',
    },
  ];

  return (
    <section className="card recorder-card">
      <div className="card-header">
        <div>
          <h2 className="card-title">语音捕捉灵感</h2>
          <p className="card-desc">
            {recording
              ? recordingMode === 'append'
                ? '正在续录补充，每 90 秒自动分段转写并追加到原文，结束后会自动重新整理完整笔记'
                : '正在聆听，每 90 秒自动分段转写并实时保存，长录音也不会丢失内容'
              : '点一下开始说话；长录音自动分段转写，录完后还可以继续说话追加补充'}
          </p>
        </div>
        <div className="recorder-header-tags">
          {recording && recordingMode === 'append' && (
            <span className="tag tag-accent">续录追加中</span>
          )}
          {demoMode && <span className="tag tag-accent">演示模式已开启</span>}
        </div>
      </div>

      <div className="recorder-stage">
        <div className="mic-control-wrap">
          {recording && (
            <>
              <span
                className="pulse-ring ring-1"
                style={{ transform: `scale(${scale})`, opacity: 0.35 + audioLevel * 0.35 }}
              />
              <span
                className="pulse-ring ring-2"
                style={{ transform: `scale(${1 + audioLevel * 0.8})`, opacity: 0.2 + audioLevel * 0.25 }}
              />
            </>
          )}
          <button
            type="button"
            className={`mic-button ${recording ? 'recording' : ''}`}
            onClick={onToggleRecord}
            disabled={isBusy}
            title={recording ? '停止录音' : '开始新灵感录音'}
            aria-label={recording ? '停止录音' : '开始新灵感录音'}
          >
            {isBusy ? (
              <Loader2 size={34} className="spin" />
            ) : recording ? (
              <Square size={28} fill="currentColor" />
            ) : (
              <Mic size={36} />
            )}
          </button>
        </div>

        <div className="recorder-meta">
          {recording ? (
            <div className="recording-timer">
              <span className="red-dot" />
              <span>{formatDuration(elapsedSec)}</span>
              {recordingMode === 'append' && <span className="tag tag-accent">续录追加</span>}
              {transcribedChunksCount > 0 && (
                <span className="chunk-counter">已分段转写 {transcribedChunksCount} 段</span>
              )}
              <button type="button" className="btn btn-danger-ghost btn-sm" onClick={onCancelRecord}>
                <X size={14} />
                取消
              </button>
            </div>
          ) : pipelineStep === 'transcribing' ? (
            <div className="processing-text">
              <Loader2 size={15} className="spin" /> 正在转写剩余语音片段...
            </div>
          ) : pipelineStep === 'organizing' ? (
            <div className="processing-text">
              <Loader2 size={15} className="spin" /> DeepSeek 正在整理灵感...
            </div>
          ) : pipelineStep === 'publishing' ? (
            <div className="processing-text">
              <Loader2 size={15} className="spin" /> 正在写入飞书文档...
            </div>
          ) : (
            <div className="shortcut-hint">
              <Keyboard size={14} />
              <span>桌面端可按空格键快捷开始新录音 / 停止录音</span>
            </div>
          )}
        </div>

        <div className="wave-bars" aria-hidden="true">
          {Array.from({ length: 24 }).map((_, i) => {
            const wave = Math.sin((i + 1) * 0.75);
            const height = recording
              ? Math.max(12, Math.round(12 + (audioLevel * 70 + wave * 14) * (0.5 + (i % 3) * 0.25)))
              : 10;
            return (
              <span
                key={i}
                className={`wave-bar ${recording ? 'active' : ''}`}
                style={{ height: `${Math.min(68, height)}px` }}
              />
            );
          })}
        </div>
      </div>

      <div className="pipeline-steps" aria-label="处理流程">
        {steps.map((step) => (
          <div key={step.key} className={`pipeline-step ${step.state}`}>
            <span className="pipeline-dot" />
            {step.label}
          </div>
        ))}
      </div>

      <details className="manual-organize-box">
        <summary>
          <span>
            <Wand2 size={14} /> 本次整理偏好（可选，例如：偏商业拆解 / 整理成待办清单）
          </span>
        </summary>
        <input
          type="text"
          className="input"
          value={customInstruction}
          onChange={(e) => onCustomInstructionChange(e.target.value)}
          placeholder="留空使用默认灵感笔记整理模板；也可单独针对当前内容指定风格..."
        />
      </details>

      {!recording && (hasTranscript || hasOrganized) && (
        <div className="recorder-quick-actions">
          {hasTranscript && (
            <button
              type="button"
              className="btn btn-primary"
              onClick={onOrganize}
              disabled={isBusy}
            >
              {pipelineStep === 'organizing' ? (
                <>
                  <Loader2 size={16} className="spin" /> DeepSeek 正在整理...
                </>
              ) : (
                <>
                  <Sparkles size={16} /> 用 DeepSeek 整理
                </>
              )}
            </button>
          )}
          <button
            type="button"
            className="btn btn-primary-soft"
            onClick={onContinueRecord}
            disabled={isBusy}
            title="保留当前内容，继续录音并自动追加到后面"
          >
            <Mic size={16} /> 继续说话（追加补充）
          </button>
          <button type="button" className="btn btn-ghost" onClick={onClear} disabled={isBusy}>
            清空当前内容
          </button>
        </div>
      )}

      {!recording && !hasTranscript && !hasOrganized && (
        <p className="recorder-long-hint">
          支持长时间头脑风暴：每 90 秒自动分段转写并实时保存，1 小时以上也能稳定输出
        </p>
      )}
    </section>
  );
};
