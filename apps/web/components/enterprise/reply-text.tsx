import type { ReactNode } from 'react';

// The Agent's reply is plain text with the light markdown models reach for: paragraphs, "-" or "1." lists, "#" headings
// and **bold**. Rendered as React elements (never as HTML), so nothing in the reply can inject markup.

const inline = (text: string): ReactNode[] => text.split(/(\*\*[^*\n]+\*\*)/g).map((part, i) =>
  part.length > 4 && part.startsWith('**') && part.endsWith('**') ? <b key={i}>{part.slice(2, -2)}</b> : part);

const bullet = /^\s*[-*•]\s+/, numbered = /^\s*\d+[.、)]\s+/, heading = /^#{1,6}\s+/;

type Block = { kind: 'p'; text: string } | { kind: 'h'; text: string } | { kind: 'ul' | 'ol'; items: string[] };

function blocksOf(text: string): Block[] {
  const blocks: Block[] = [];
  for (const line of text.replace(/\r\n/g, '\n').split('\n')) {
    const last = blocks.at(-1);
    if (!line.trim()) { blocks.push({ kind: 'p', text: '' }); continue; }
    const list = bullet.test(line) ? 'ul' : numbered.test(line) ? 'ol' : null;
    if (list) {
      const item = line.replace(list === 'ul' ? bullet : numbered, '');
      if (last?.kind === list) blocks[blocks.length - 1] = { kind: list, items: [...last.items, item] };
      else blocks.push({ kind: list, items: [item] });
    } else if (heading.test(line)) blocks.push({ kind: 'h', text: line.replace(heading, '') });
    else if (last?.kind === 'p' && last.text) blocks[blocks.length - 1] = { kind: 'p', text: `${last.text}\n${line}` };
    else blocks.push({ kind: 'p', text: line });
  }
  return blocks.filter(block => block.kind !== 'p' || block.text);
}

function BlockView({ block }: { block: Block }) {
  if (block.kind === 'p') return <p>{inline(block.text)}</p>;
  if (block.kind === 'h') return <p><b>{inline(block.text)}</b></p>;
  const items = block.items.map((item, j) => <li key={j}>{inline(item)}</li>);
  return block.kind === 'ul' ? <ul>{items}</ul> : <ol>{items}</ol>;
}

export function ReplyText({ text, className }: { text: string; className?: string }) {
  return <div className={className}>{blocksOf(text).map((block, i) => <BlockView key={i} block={block}/>)}</div>;
}
