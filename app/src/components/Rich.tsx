import katex from 'katex';
import 'katex/dist/katex.min.css';
import { Fragment, useMemo, type ReactNode } from 'react';

// 문제·해설 텍스트 표시:
//  - $...$ 본문 수식, $$...$$ 독립 수식 (KaTeX)
//  - **굵게**
//  - | 칸 | 칸 | 으로 시작하는 연속된 줄은 표
// 그 밖의 내용은 HTML로 해석하지 않고 글자 그대로 보여준다.
type Part = { kind: 'text' | 'inline' | 'block'; value: string };

export function splitMath(src: string): Part[] {
  const parts: Part[] = [];
  const re = /\$\$([\s\S]+?)\$\$|\$([^$\n]+?)\$/g;
  let last = 0;
  let m: RegExpExecArray | null;
  while ((m = re.exec(src))) {
    if (m.index > last) parts.push({ kind: 'text', value: src.slice(last, m.index) });
    if (m[1] !== undefined) parts.push({ kind: 'block', value: m[1] });
    else parts.push({ kind: 'inline', value: m[2] });
    last = re.lastIndex;
  }
  if (last < src.length) parts.push({ kind: 'text', value: src.slice(last) });
  return parts;
}

function Tex({ value, block }: { value: string; block: boolean }) {
  const html = useMemo(() => {
    try {
      return katex.renderToString(value, { displayMode: block, throwOnError: true, strict: 'ignore' });
    } catch {
      return null;
    }
  }, [value, block]);
  if (html === null) return <code className="tex-error">{value}</code>;
  return block ? (
    <div className="tex-block" dangerouslySetInnerHTML={{ __html: html }} />
  ) : (
    <span dangerouslySetInnerHTML={{ __html: html }} />
  );
}

function boldText(text: string, key: string): ReactNode[] {
  return text.split(/\*\*(.+?)\*\*/g).map((t, i) => (i % 2 ? <strong key={`${key}b${i}`}>{t}</strong> : <Fragment key={`${key}t${i}`}>{t}</Fragment>));
}

function Inline({ text }: { text: string }) {
  return (
    <>
      {splitMath(text).map((p, i) =>
        p.kind === 'text' ? <Fragment key={i}>{boldText(p.value, String(i))}</Fragment> : <Tex key={i} value={p.value} block={p.kind === 'block'} />,
      )}
    </>
  );
}

function cells(line: string): string[] {
  return line.trim().replace(/^\|/, '').replace(/\|$/, '').split('|').map((c) => c.trim());
}

export function Rich({ text, className }: { text?: string; className?: string }) {
  if (!text) return null;
  const lines = text.split('\n');
  const blocks: ReactNode[] = [];
  for (let i = 0; i < lines.length; i++) {
    if (lines[i].trim().startsWith('|')) {
      const rows: string[][] = [];
      while (i < lines.length && lines[i].trim().startsWith('|')) {
        if (!/^\|?\s*-{3}/.test(lines[i].trim())) rows.push(cells(lines[i]));
        i++;
      }
      i--;
      blocks.push(
        <div className="rich-table" key={`t${i}`}>
          <table>
            <tbody>
              {rows.map((r, ri) => (
                <tr key={ri}>
                  {r.map((c, ci) => (ri === 0 ? <th key={ci}><Inline text={c} /></th> : <td key={ci}><Inline text={c} /></td>))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>,
      );
    } else {
      blocks.push(
        <div className="rich-line" key={`l${i}`}>
          {lines[i] ? <Inline text={lines[i]} /> : ' '}
        </div>,
      );
    }
  }
  return <div className={className ?? 'rich'}>{blocks}</div>;
}
