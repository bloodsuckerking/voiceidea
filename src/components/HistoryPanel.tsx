import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Download,
  ExternalLink,
  FileText,
  Loader2,
  Plus,
  Search,
  Trash2,
} from 'lucide-react';
import type { IdeaRecord } from '../types';
import { formatDateTime } from '../lib/format';

interface HistoryPanelProps {
  ideas: IdeaRecord[];
  selectedId: string | null;
  onSelect: (idea: IdeaRecord) => void;
  onDelete: (id: string) => void;
  onNew: () => void;
  onExport: () => void;
}

export const HistoryPanel: React.FC<HistoryPanelProps> = ({
  ideas,
  selectedId,
  onSelect,
  onDelete,
  onNew,
  onExport,
}) => {
  const [query, setQuery] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const sorted = [...ideas].sort(
      (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
    );
    if (!q) return sorted;
    return sorted.filter((item) => {
      const haystack = [
        item.organized?.title ?? '',
        item.organized?.summary ?? '',
        item.organized?.markdown ?? '',
        item.rawTranscript,
        ...(item.organized?.tags ?? []),
      ]
        .join(' ')
        .toLowerCase();
      return haystack.includes(q);
    });
  }, [ideas, query]);

  const renderStatus = (idea: IdeaRecord) => {
    if (idea.feishuStatus === 'synced') {
      return (
        <span className="badge badge-success">
          <CheckCircle2 size={12} /> 已同步飞书
        </span>
      );
    }
    if (idea.feishuStatus === 'syncing') {
      return (
        <span className="badge badge-info">
          <Loader2 size={12} className="spin" /> 写入中
        </span>
      );
    }
    if (idea.feishuStatus === 'failed') {
      return (
        <span className="badge badge-error">
          <AlertCircle size={12} /> 同步失败
        </span>
      );
    }
    return <span className="badge badge-muted">仅本地</span>;
  };

  return (
    <aside className="card history-card">
      <div className="card-header history-header">
        <div>
          <h2 className="card-title">灵感记录 ({ideas.length})</h2>
          <p className="card-desc">保存在本机，可随时继续编辑或重试同步</p>
        </div>
        <div className="history-header-btns">
          <button
            type="button"
            className="btn btn-primary-soft btn-sm"
            onClick={onNew}
            title="开始一条新的灵感记录"
          >
            <Plus size={15} /> 新建
          </button>
          <button
            type="button"
            className="btn btn-icon btn-sm"
            onClick={onExport}
            disabled={ideas.length === 0}
            title="导出全部灵感为 JSON 备份"
            aria-label="导出 JSON"
          >
            <Download size={15} />
          </button>
        </div>
      </div>

      <div className="search-box">
        <Search size={15} className="search-icon" />
        <input
          type="text"
          className="input input-sm search-input"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="搜索标题、标签、内容..."
        />
      </div>

      {filtered.length === 0 ? (
        <div className="empty-state">
          <FileText size={28} />
          <p>{ideas.length === 0 ? '还没有保存的灵感' : '没有匹配的记录'}</p>
          <span className="muted-small">
            {ideas.length === 0 ? '点击左侧麦克风说话，整理完成后会自动保存在这里' : '换个关键词试试'}
          </span>
        </div>
      ) : (
        <div className="history-list">
          {filtered.map((idea) => {
            const isSelected = idea.id === selectedId;
            const title = idea.organized?.title || '未整理的口述草稿';
            const summary = idea.organized?.summary || idea.rawTranscript.slice(0, 72);
            const tags = idea.organized?.tags ?? [];
            const isConfirming = confirmDeleteId === idea.id;

            return (
              <article
                key={idea.id}
                className={`history-item ${isSelected ? 'selected' : ''}`}
                onClick={() => onSelect(idea)}
              >
                <div className="history-item-top">
                  <h3 className="history-item-title">{title}</h3>
                  <div className="history-item-actions" onClick={(e) => e.stopPropagation()}>
                    {idea.feishuDocUrl && (
                      <a
                        href={idea.feishuDocUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="icon-link"
                        title="打开飞书文档"
                      >
                        <ExternalLink size={14} />
                      </a>
                    )}
                    {isConfirming ? (
                      <>
                        <button
                          type="button"
                          className="btn btn-danger btn-xs"
                          onClick={() => {
                            onDelete(idea.id);
                            setConfirmDeleteId(null);
                          }}
                        >
                          确认删除
                        </button>
                        <button
                          type="button"
                          className="btn btn-ghost btn-xs"
                          onClick={() => setConfirmDeleteId(null)}
                        >
                          取消
                        </button>
                      </>
                    ) : (
                      <button
                        type="button"
                        className="btn btn-icon btn-xs danger-hover"
                        onClick={() => setConfirmDeleteId(idea.id)}
                        title="删除这条记录"
                        aria-label="删除记录"
                      >
                        <Trash2 size={14} />
                      </button>
                    )}
                  </div>
                </div>

                {summary && <p className="history-item-summary">{summary}</p>}

                {tags.length > 0 && (
                  <div className="history-item-tags">
                    {tags.slice(0, 4).map((tag) => (
                      <span key={tag} className="mini-tag">
                        #{tag}
                      </span>
                    ))}
                  </div>
                )}

                <div className="history-item-meta">
                  <span className="muted-small">{formatDateTime(idea.createdAt)}</span>
                  {renderStatus(idea)}
                </div>
              </article>
            );
          })}
        </div>
      )}
    </aside>
  );
};
