import { describe, expect, it } from 'vitest';
import { markdownToFeishuBlocks, parseInlineElements } from './markdownBlocks';

describe('markdownBlocks', () => {
  it('parses inline bold, code, italic, and strikethrough', () => {
    const elements = parseInlineElements('这是**加粗**和`代码`以及*斜体*和~~删除~~');
    expect(elements).toHaveLength(8);
    expect(elements[0].text_run.content).toBe('这是');
    expect(elements[1].text_run.text_element_style).toEqual({ bold: true });
    expect(elements[1].text_run.content).toBe('加粗');
    expect(elements[3].text_run.text_element_style).toEqual({ inline_code: true });
    expect(elements[5].text_run.text_element_style).toEqual({ italic: true });
    expect(elements[7].text_run.text_element_style).toEqual({ strikethrough: true });
  });

  it('converts markdown blocks to Feishu Docx block types', () => {
    const md = [
      '# 一级标题',
      '## 核心想法',
      '### 子标题',
      '普通段落包含**重点**',
      '',
      '- 要点一',
      '- 要点二',
      '1. 第一步',
      '2. 第二步',
      '- [ ] 未完成待办',
      '- [x] 已完成待办',
      '> 引用说明',
      '---',
      '```ts',
      'const x = 1;',
      'const y = 2;',
      '```',
    ].join('\n');

    const blocks = markdownToFeishuBlocks(md);
    const types = blocks.map((b) => b.block_type);
    expect(types).toEqual([3, 4, 5, 2, 12, 12, 13, 13, 17, 17, 15, 22, 14]);

    expect(blocks[0].heading1?.elements[0].text_run.content).toBe('一级标题');
    expect(blocks[1].heading2?.elements[0].text_run.content).toBe('核心想法');
    expect(blocks[2].heading3?.elements[0].text_run.content).toBe('子标题');

    const todoUnchecked = blocks[8];
    const todoChecked = blocks[9];
    expect(todoUnchecked.todo?.style?.done).toBe(false);
    expect(todoUnchecked.todo?.elements[0].text_run.content).toBe('未完成待办');
    expect(todoChecked.todo?.style?.done).toBe(true);

    const codeBlock = blocks[12];
    expect(codeBlock.code?.elements[0].text_run.content).toBe('const x = 1;\nconst y = 2;');
    expect(codeBlock.code?.style?.wrap).toBe(true);
  });

  it('returns fallback text block for empty markdown', () => {
    const blocks = markdownToFeishuBlocks('   \n\n');
    expect(blocks).toHaveLength(1);
    expect(blocks[0].block_type).toBe(2);
  });
});
