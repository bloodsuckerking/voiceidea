import React from 'react';

function renderInline(text: string, keyPrefix: string): React.ReactNode[] {
  const tokenRegex = /(\*\*[^*]+\*\*|`[^`]+`|~~[^~]+~~|\*[^*\s][^*]*\*)/g;
  const parts: React.ReactNode[] = [];
  let lastIndex = 0;
  let match: RegExpExecArray | null = tokenRegex.exec(text);
  let idx = 0;

  while (match !== null) {
    if (match.index > lastIndex) {
      parts.push(text.slice(lastIndex, match.index));
    }
    const token = match[0];
    const key = `${keyPrefix}-${idx}`;
    if (token.startsWith('**') && token.endsWith('**')) {
      parts.push(<strong key={key}>{token.slice(2, -2)}</strong>);
    } else if (token.startsWith('`') && token.endsWith('`')) {
      parts.push(<code key={key}>{token.slice(1, -1)}</code>);
    } else if (token.startsWith('~~') && token.endsWith('~~')) {
      parts.push(<del key={key}>{token.slice(2, -2)}</del>);
    } else if (token.startsWith('*') && token.endsWith('*')) {
      parts.push(<em key={key}>{token.slice(1, -1)}</em>);
    } else {
      parts.push(token);
    }
    idx += 1;
    lastIndex = match.index + token.length;
    match = tokenRegex.exec(text);
  }

  if (lastIndex < text.length) {
    parts.push(text.slice(lastIndex));
  }
  return parts;
}

interface MarkdownPreviewProps {
  markdown: string;
}

export const MarkdownPreview: React.FC<MarkdownPreviewProps> = ({ markdown }) => {
  const lines = markdown.replace(/\r\n/g, '\n').split('\n');
  const nodes: React.ReactNode[] = [];
  let inCode = false;
  let codeBuffer: string[] = [];
  let listBuffer: { ordered: boolean; items: string[] } | null = null;

  const flushList = (key: string) => {
    if (!listBuffer) return;
    if (listBuffer.ordered) {
      nodes.push(
        <ol key={key} className="md-list">
          {listBuffer.items.map((item, i) => (
            <li key={i}>{renderInline(item, `${key}-${i}`)}</li>
          ))}
        </ol>,
      );
    } else {
      nodes.push(
        <ul key={key} className="md-list">
          {listBuffer.items.map((item, i) => (
            <li key={i}>{renderInline(item, `${key}-${i}`)}</li>
          ))}
        </ul>,
      );
    }
    listBuffer = null;
  };

  lines.forEach((rawLine, index) => {
    const line = rawLine.trimEnd();
    const trimmed = line.trim();

    if (/^\s*```/.test(line)) {
      if (inCode) {
        nodes.push(
          <pre key={`code-${index}`} className="md-code">
            <code>{codeBuffer.join('\n')}</code>
          </pre>,
        );
        codeBuffer = [];
        inCode = false;
      } else {
        flushList(`list-${index}`);
        inCode = true;
        codeBuffer = [];
      }
      return;
    }

    if (inCode) {
      codeBuffer.push(rawLine);
      return;
    }

    if (!trimmed) {
      flushList(`list-${index}`);
      return;
    }

    if (/^(-{3,}|\*{3,}|_{3,})$/.test(trimmed)) {
      flushList(`list-${index}`);
      nodes.push(<hr key={`hr-${index}`} className="md-hr" />);
      return;
    }

    const heading = trimmed.match(/^(#{1,6})\s+(.+)$/);
    if (heading) {
      flushList(`list-${index}`);
      const level = heading[1].length;
      const content = renderInline(heading[2].replace(/\s+#+\s*$/, '').trim(), `h-${index}`);
      if (level === 1) nodes.push(<h1 key={`h-${index}`}>{content}</h1>);
      else if (level === 2) nodes.push(<h2 key={`h-${index}`}>{content}</h2>);
      else if (level === 3) nodes.push(<h3 key={`h-${index}`}>{content}</h3>);
      else nodes.push(<h4 key={`h-${index}`}>{content}</h4>);
      return;
    }

    const quote = trimmed.match(/^>\s?(.*)$/);
    if (quote) {
      flushList(`list-${index}`);
      nodes.push(
        <blockquote key={`q-${index}`} className="md-quote">
          {renderInline(quote[1], `q-${index}`)}
        </blockquote>,
      );
      return;
    }

    const todo = trimmed.match(/^[-*+]\s+\[([ xX])\]\s+(.+)$/);
    if (todo) {
      flushList(`list-${index}`);
      const checked = todo[1].toLowerCase() === 'x';
      nodes.push(
        <div key={`todo-${index}`} className={`md-todo ${checked ? 'done' : ''}`}>
          <span className="md-checkbox" aria-hidden="true">
            {checked ? '✓' : ''}
          </span>
          <span>{renderInline(todo[2], `todo-${index}`)}</span>
        </div>,
      );
      return;
    }

    const bullet = trimmed.match(/^[-*+]\s+(.+)$/);
    if (bullet) {
      if (!listBuffer || listBuffer.ordered) {
        flushList(`list-${index}`);
        listBuffer = { ordered: false, items: [] };
      }
      listBuffer.items.push(bullet[1]);
      return;
    }

    const ordered = trimmed.match(/^\d+[.)]\s+(.+)$/);
    if (ordered) {
      if (!listBuffer || !listBuffer.ordered) {
        flushList(`list-${index}`);
        listBuffer = { ordered: true, items: [] };
      }
      listBuffer.items.push(ordered[1]);
      return;
    }

    flushList(`list-${index}`);
    nodes.push(<p key={`p-${index}`}>{renderInline(trimmed, `p-${index}`)}</p>);
  });

  flushList('list-end');
  if (inCode && codeBuffer.length > 0) {
    nodes.push(
      <pre key="code-end" className="md-code">
        <code>{codeBuffer.join('\n')}</code>
      </pre>,
    );
  }

  return <div className="md-preview">{nodes}</div>;
};
