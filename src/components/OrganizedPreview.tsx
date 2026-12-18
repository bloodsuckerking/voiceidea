import React, { useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ClipboardCopy,
  Code2,
  Eye,
  ExternalLink,
  FileCheck2,
  Loader2,
  Plus,
  Save,
  Send,
  Tag,
  Trash2,
  X,
} from 'lucide-react';
import type { IdeaSyncStatus, OrganizedIdea } from '../types';
import { MarkdownPreview } from './MarkdownPreview';
import { composeFeishuMarkdown } from '../services/feishu';
import { formatDateTime } from '../lib/format';

interface OrganizedPreviewProps {
  rawTranscript: string;
  onRawTranscriptChange: (value: string) => void;
  organized: OrganizedIdea;
  createdAt: string;
  onChange: (next: OrganizedIdea) => void;
  publishStatus: IdeaSyncStatus;
  publishError?: string;
  feishuDocUrl?: string;
  isPublishing: boolean;
  includeRawTranscript: boolean;
  onPublish: () => void;
  onSaveLocal: () => void;
  onCopyMarkdown: () => void;
}

export const OrganizedPreview: React.FC<OrganizedPreviewProps> = ({
  rawTranscript,
  onRawTranscriptChange,
  organized,
  createdAt,
  onChange,
  publishStatus,
  publishError,
  feishuDocUrl,
  isPublishing,
  includeRawTranscript,
  onPublish,
  onSaveLocal,
  onCopyMarkdown,
}) => {
  const [editorTab, setEditorTab] = useState<'edit' | 'preview'>('edit');
  const [tagInput, setTagInput] = useState('');
  const [showRaw, setShowRaw] = useState(false);

  const addTags = (raw: string) => {
    const pieces = raw
      .split(/[,，\s]+/)
      .map((s) => s.trim().replace(/^#+/, ''))
      .filter(Boolean);
    if (pieces.length === 0) return;
    const next = [...organized.tags];
    for (const tag of pieces) {
      if (!next.includes(tag) && next.length < 8) {
        next.push(tag);
      }
    }
    onChange({ ...organized, tags: next });
    setTagInput('');
  };

  const removeTag = (tag: string) => {
    onChange({ ...organized, tags: organized.tags.filter((t) => t !== tag) });
  };

  const updateAction = (idx: number, value: string) => {
    const next = [...organized.nextActions];
    next[idx] = value;
    onChange({ ...organized, nextActions: next });
  };

  const removeAction = (idx: number) => {
    onChange({
      ...organized,
      nextActions: organized.nextActions.filter((_, i) => i !== idx),
    });
  };

  const addAction = () => {
    onChange({ ...organized, nextActions: [...organized.nextActions, ''] });
  };

  return (
    <section className="card preview-card">
      <div className="card-header">
        <div>
          <h2 className="card-title">AI 整理结果</h2>
          <p className="card-desc">
            记录时间：{formatDateTime(createdAt)} · 可自由微调标题、标签与正文后再写入飞书
          </p>
        </div>
        <div className="preview-mode-tabs" role="tablist">
          <button
            type="button"
            role="tab"
            aria-selected={editorTab === 'edit'}
            className={`tab-btn ${editorTab === 'edit' ? 'active' : ''}`}
            onClick={() => setEditorTab('edit')}
          >
            <Code2 size={14} /> 编辑
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={editorTab === 'preview'}
            className={`tab-btn ${editorTab === 'preview' ? 'active' : ''}`}
            onClick={() => setEditorTab('preview')}
          >
            <Eye size={14} /> 预览
          </button>
        </div>
      </div>

      <div className="field-group">
        <label className="field-label" htmlFor="idea-title">
          文档标题
        </label>
        <input
          id="idea-title"
          type="text"
          className="input input-title"
          value={organized.title}
          onChange={(e) => onChange({ ...organized, title: e.target.value })}
          placeholder="输入灵感标题..."
        />
      </div>

      <div className="field-group">
        <label className="field-label" htmlFor="idea-summary">
          一句话摘要
        </label>
        <input
          id="idea-summary"
          type="text"
          className="input"
          value={organized.summary}
          onChange={(e) => onChange({ ...organized, summary: e.target.value })}
          placeholder="一句话概括核心想法..."
        />
      </div>

      <div className="field-group">
        <label className="field-label">
          <Tag size={13} /> 标签
        </label>
        <div className="tags-editor">
          {organized.tags.map((tag) => (
            <span key={tag} className="tag-chip">
              #{tag}
              <button type="button" onClick={() => removeTag(tag)} aria-label={`移除标签 ${tag}`}>
                <X size={12} />
              </button>
            </span>
          ))}
          <input
            type="text"
            className="tag-input"
            value={tagInput}
            onChange={(e) => setTagInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ',' || e.key === '，') {
                e.preventDefault();
                addTags(tagInput);
              }
            }}
            onBlur={() => addTags(tagInput)}
            placeholder="输入标签后按回车添加..."
          />
        </div>
      </div>

      {editorTab === 'edit' ? (
        <div className="field-group">
          <label className="field-label" htmlFor="idea-markdown">
            结构化正文 (Markdown)
          </label>
          <textarea
            id="idea-markdown"
            className="textarea textarea-code"
            rows={12}
            value={organized.markdown}
            onChange={(e) => onChange({ ...organized, markdown: e.target.value })}
            placeholder="AI 整理后的 Markdown 正文..."
          />
        </div>
      ) : (
        <div className="preview-surface">
          <MarkdownPreview markdown={organized.markdown} />
        </div>
      )}

      <div className="field-group">
        <div className="field-label-row">
          <label className="field-label">下一步行动（可选）</label>
          <button type="button" className="btn-link" onClick={addAction}>
            <Plus size={13} /> 添加一项
          </button>
        </div>
        {organized.nextActions.length > 0 ? (
          <div className="actions-list">
            {organized.nextActions.map((action, idx) => (
              <div key={idx} className="action-row">
                <span className="action-bullet">→</span>
                <input
                  type="text"
                  className="input input-sm"
                  value={action}
                  onChange={(e) => updateAction(idx, e.target.value)}
                  placeholder="填写可执行的下一步..."
                />
                <button
                  type="button"
                  className="btn btn-icon btn-sm"
                  onClick={() => removeAction(idx)}
                  aria-label="删除该行动项"
                >
                  <Trash2 size={14} />
                </button>
              </div>
            ))}
          </div>
        ) : (
          <p className="muted-small">暂无待办项，可点击右上角「添加一项」。</p>
        )}
      </div>

      <div className="raw-transcript-collapse">
        <button
          type="button"
          className="collapse-toggle-btn"
          onClick={() => setShowRaw((v) => !v)}
        >
          {showRaw ? '收起原始语音转写文字' : '展开/修改原始语音转写文字'}
        </button>
        {showRaw && (
          <textarea
            className="textarea textarea-sm"
            rows={4}
            value={rawTranscript}
            onChange={(e) => onRawTranscriptChange(e.target.value)}
            placeholder="原始语音转写内容..."
          />
        )}
      </div>

      {publishStatus === 'synced' && feishuDocUrl && (
        <div className="banner banner-success">
          <CheckCircle2 size={18} />
          <div className="banner-content">
            <strong>已成功写入飞书文档！</strong>
            <div className="banner-actions">
              <a
                href={feishuDocUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="btn btn-success btn-sm"
              >
                打开飞书文档 <ExternalLink size={14} />
              </a>
              <span className="muted-small">文档已新建在你的目标文件夹中</span>
            </div>
          </div>
        </div>
      )}

      {publishStatus === 'failed' && publishError && (
        <div className="banner banner-error" role="alert">
          <AlertTriangle size={18} />
          <div className="banner-content">
            <strong>写入飞书失败</strong>
            <p>{publishError}</p>
            {feishuDocUrl && (
              <a
                href={feishuDocUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="btn-link"
              >
                文档已创建但正文未写完，点击查看 <ExternalLink size={13} />
              </a>
            )}
          </div>
        </div>
      )}

      <div className="preview-footer">
        <button
          type="button"
          className="btn btn-primary btn-lg"
          onClick={onPublish}
          disabled={isPublishing}
        >
          {isPublishing ? (
            <>
              <Loader2 size={17} className="spin" /> 正在写入飞书文档...
            </>
          ) : publishStatus === 'synced' ? (
            <>
              <FileCheck2 size={17} /> 再次写入一篇新文档
            </>
          ) : (
            <>
              <Send size={17} /> 写入飞书文档
            </>
          )}
        </button>

        <div className="preview-secondary-actions">
          <button type="button" className="btn btn-ghost" onClick={onCopyMarkdown}>
            <ClipboardCopy size={15} /> 复制 Markdown
          </button>
          <button type="button" className="btn btn-ghost" onClick={onSaveLocal}>
            <Save size={15} /> 保存到本地记录
          </button>
        </div>
      </div>

      <details className="feishu-preview-details">
        <summary>预览即将写入飞书文档的完整 Markdown</summary>
        <pre className="full-md-preview">
          {composeFeishuMarkdown(organized, rawTranscript, createdAt, {
            includeRawTranscript,
          })}
        </pre>
      </details>
    </section>
  );
};
