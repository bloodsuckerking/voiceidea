export interface FeishuTextElement {
  text_run: {
    content: string;
    text_element_style?: {
      bold?: boolean;
      italic?: boolean;
      strikethrough?: boolean;
      inline_code?: boolean;
    };
  };
}

export interface FeishuBlock {
  block_type: number;
  text?: { elements: FeishuTextElement[]; style?: Record<string, unknown> };
  heading1?: { elements: FeishuTextElement[] };
  heading2?: { elements: FeishuTextElement[] };
  heading3?: { elements: FeishuTextElement[] };
  heading4?: { elements: FeishuTextElement[] };
  heading5?: { elements: FeishuTextElement[] };
  heading6?: { elements: FeishuTextElement[] };
  bullet?: { elements: FeishuTextElement[] };
  ordered?: { elements: FeishuTextElement[] };
  code?: { elements: FeishuTextElement[]; style?: { language?: number; wrap?: boolean } };
  quote?: { elements: FeishuTextElement[] };
  todo?: { elements: FeishuTextElement[]; style?: { done?: boolean } };
  divider?: Record<string, never>;
}

const FEISHU_BLOCK_TYPE = {
  TEXT: 2,
  HEADING1: 3,
  HEADING2: 4,
  HEADING3: 5,
  HEADING4: 6,
  HEADING5: 7,
  HEADING6: 8,
  BULLET: 12,
  ORDERED: 13,
  CODE: 14,
  QUOTE: 15,
  TODO: 17,
  DIVIDER: 22,
} as const;

/**
 * Parses inline Markdown markers (**bold**, *italic*, `code`, ~~strike~~)
 * into Feishu text_run elements.
 */
export function parseInlineElements(text: string): FeishuTextElement[] {
  const elements: FeishuTextElement[] = [];
  const pattern = /(\*\*[^*]+\*\*|`[^`]+`|~~[^~]+~~|\*[^*\s][^*]*\*)/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null = pattern.exec(text);

  const pushPlain = (content: string) => {
    if (!content) return;
    elements.push({
      text_run: {
        content,
      },
    });
  };

  while (match !== null) {
    if (match.index > lastIndex) {
      pushPlain(text.slice(lastIndex, match.index));
    }
    const token = match[0];
    if (token.startsWith('**') && token.endsWith('**')) {
      elements.push({
        text_run: {
          content: token.slice(2, -2),
          text_element_style: { bold: true },
        },
      });
    } else if (token.startsWith('`') && token.endsWith('`')) {
      elements.push({
        text_run: {
          content: token.slice(1, -1),
          text_element_style: { inline_code: true },
        },
      });
    } else if (token.startsWith('~~') && token.endsWith('~~')) {
      elements.push({
        text_run: {
          content: token.slice(2, -2),
          text_element_style: { strikethrough: true },
        },
      });
    } else if (token.startsWith('*') && token.endsWith('*')) {
      elements.push({
        text_run: {
          content: token.slice(1, -1),
          text_element_style: { italic: true },
        },
      });
    } else {
      pushPlain(token);
    }
    lastIndex = match.index + token.length;
    match = pattern.exec(text);
  }

  if (lastIndex < text.length) {
    pushPlain(text.slice(lastIndex));
  }

  // Merge adjacent plain text runs for cleaner payload
  const merged: FeishuTextElement[] = [];
  for (const el of elements) {
    const prev = merged[merged.length - 1];
    if (
      prev &&
      !prev.text_run.text_element_style &&
      !el.text_run.text_element_style
    ) {
      prev.text_run.content += el.text_run.content;
    } else {
      merged.push(el);
    }
  }

  return merged;
}

function headingBlock(level: number, elements: FeishuTextElement[]): FeishuBlock {
  const clamped = Math.min(6, Math.max(1, level));
  switch (clamped) {
    case 1:
      return { block_type: FEISHU_BLOCK_TYPE.HEADING1, heading1: { elements } };
    case 2:
      return { block_type: FEISHU_BLOCK_TYPE.HEADING2, heading2: { elements } };
    case 3:
      return { block_type: FEISHU_BLOCK_TYPE.HEADING3, heading3: { elements } };
    case 4:
      return { block_type: FEISHU_BLOCK_TYPE.HEADING4, heading4: { elements } };
    case 5:
      return { block_type: FEISHU_BLOCK_TYPE.HEADING5, heading5: { elements } };
    default:
      return { block_type: FEISHU_BLOCK_TYPE.HEADING6, heading6: { elements } };
  }
}

/**
 * Converts Markdown text into Feishu Docx v1 block objects suitable for
 * POST /docx/v1/documents/:document_id/blocks/:block_id/children.
 */
export function markdownToFeishuBlocks(markdown: string): FeishuBlock[] {
  const lines = markdown.replace(/\r\n/g, '\n').split('\n');
  const blocks: FeishuBlock[] = [];
  let inCodeBlock = false;
  let codeLines: string[] = [];

  const flushCodeBlock = () => {
    const codeContent = codeLines.join('\n').trimEnd();
    if (codeContent) {
      blocks.push({
        block_type: FEISHU_BLOCK_TYPE.CODE,
        code: {
          elements: [{ text_run: { content: codeContent } }],
          style: { language: 1, wrap: true },
        },
      });
    }
    codeLines = [];
    inCodeBlock = false;
  };

  for (const rawLine of lines) {
    const line = rawLine.trimEnd();

    if (/^\s*```/.test(line)) {
      if (inCodeBlock) {
        flushCodeBlock();
      } else {
        inCodeBlock = true;
        codeLines = [];
      }
      continue;
    }

    if (inCodeBlock) {
      codeLines.push(rawLine);
      continue;
    }

    const trimmed = line.trim();
    if (!trimmed) {
      continue;
    }

    if (/^(-{3,}|\*{3,}|_{3,})$/.test(trimmed)) {
      blocks.push({ block_type: FEISHU_BLOCK_TYPE.DIVIDER, divider: {} });
      continue;
    }

    const headingMatch = trimmed.match(/^(#{1,6})\s+(.+)$/);
    if (headingMatch) {
      const level = headingMatch[1].length;
      const content = headingMatch[2].replace(/\s+#+\s*$/, '').trim();
      const elements = parseInlineElements(content);
      if (elements.length > 0) {
        blocks.push(headingBlock(level, elements));
      }
      continue;
    }

    const quoteMatch = trimmed.match(/^>\s?(.*)$/);
    if (quoteMatch) {
      const content = quoteMatch[1].trim();
      if (content) {
        blocks.push({
          block_type: FEISHU_BLOCK_TYPE.QUOTE,
          quote: { elements: parseInlineElements(content) },
        });
      }
      continue;
    }

    const todoMatch = trimmed.match(/^[-*+]\s+\[([ xX])\]\s+(.+)$/);
    if (todoMatch) {
      const done = todoMatch[1].toLowerCase() === 'x';
      blocks.push({
        block_type: FEISHU_BLOCK_TYPE.TODO,
        todo: {
          elements: parseInlineElements(todoMatch[2].trim()),
          style: { done },
        },
      });
      continue;
    }

    const bulletMatch = trimmed.match(/^[-*+]\s+(.+)$/);
    if (bulletMatch) {
      blocks.push({
        block_type: FEISHU_BLOCK_TYPE.BULLET,
        bullet: { elements: parseInlineElements(bulletMatch[1].trim()) },
      });
      continue;
    }

    const orderedMatch = trimmed.match(/^\d+[.)]\s+(.+)$/);
    if (orderedMatch) {
      blocks.push({
        block_type: FEISHU_BLOCK_TYPE.ORDERED,
        ordered: { elements: parseInlineElements(orderedMatch[1].trim()) },
      });
      continue;
    }

    blocks.push({
      block_type: FEISHU_BLOCK_TYPE.TEXT,
      text: { elements: parseInlineElements(trimmed) },
    });
  }

  if (inCodeBlock) {
    flushCodeBlock();
  }

  if (blocks.length === 0) {
    blocks.push({
      block_type: FEISHU_BLOCK_TYPE.TEXT,
      text: { elements: [{ text_run: { content: ' ' } }] },
    });
  }

  return blocks;
}
