import { useState } from 'react';
import type { Question } from '../types';
import { Rich } from './Rich';

const NUMS = ['①', '②', '③', '④'];
const TYPE_LABEL: Record<Question['type'], string> = { theory: '이론', calc: '계산', law: '법규', figure: '그림' };

export function QuestionView({ q }: { q: Question }) {
  const [zoom, setZoom] = useState<string | null>(null);
  return (
    <div className="qview">
      <div className="qmeta">
        <span>{q.year}년 {q.round}회</span>
        <span>{q.subjectNo}과목 {q.subjectName}</span>
        <span className="tag">{TYPE_LABEL[q.type]}</span>
      </div>
      <div className="qstem">
        <span className="qnum">{String(q.number).padStart(2, '0')}</span>
        <Rich text={q.stem} />
      </div>
      {q.figures?.map((f) => (
        <figure key={f.id} className="qfig">
          <img src={f.src} alt={f.caption ?? '문제 그림'} onClick={() => setZoom(f.src)} />
          <figcaption className="muted small">
            {f.caption} {f.answerLeak && <span className="warn">· 원본 필기 표시가 있어 정답이 보일 수 있음</span>} · 눌러서 확대
          </figcaption>
        </figure>
      ))}
      {zoom && (
        <div className="zoom" onClick={() => setZoom(null)}>
          <img src={zoom} alt="확대 그림" />
          <span className="zoom-close">닫기 ✕</span>
        </div>
      )}
    </div>
  );
}

export function ChoiceList({
  q,
  selected,
  onSelect,
  reveal,
}: {
  q: Question;
  selected: number | null;
  onSelect?: (n: number) => void;
  reveal: boolean;
}) {
  return (
    <ol className="choices">
      {q.choices.map((c, i) => {
        const n = i + 1;
        let cls = 'choice';
        if (selected === n) cls += ' sel';
        // 정답은 reveal 이 참일 때만 화면에 표시된다.
        if (reveal && n === q.answer) cls += ' correct';
        if (reveal && selected === n && n !== q.answer) cls += ' wrong';
        return (
          <li key={n}>
            <button className={cls} onClick={() => onSelect?.(n)} disabled={!onSelect} aria-pressed={selected === n}>
              <span className="cnum">{NUMS[i]}</span>
              <Rich text={c} className="ctext" />
            </button>
          </li>
        );
      })}
    </ol>
  );
}
