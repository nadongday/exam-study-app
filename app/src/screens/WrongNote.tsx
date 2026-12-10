import { useState } from 'react';
import { startSession, useAll } from '../data';
import { ymd } from '../logic/dates';
import { STATE_LABEL, type QuestionProgress } from '../logic/learning';
import { Rich } from '../components/Rich';
import type { Question } from '../types';
import type { Nav } from '../App';

type Quick = 'all' | 'wrong-1' | 'wrong-2' | 'wrong-3plus' | 'overdue' | 'not-reviewed';
const QUICK: { key: Quick; label: string }[] = [
  { key: 'all', label: '전체' },
  { key: 'wrong-3plus', label: '3회 이상 틀림' },
  { key: 'wrong-2', label: '2회 틀림' },
  { key: 'wrong-1', label: '1회 틀림' },
  { key: 'overdue', label: '복습일 지남' },
  { key: 'not-reviewed', label: '아직 복습 안 함' },
];
type Sort = 'due' | 'wrongCount' | 'wrongRate' | 'recentWrong' | 'consecWrong';
const SORTS: { key: Sort; label: string }[] = [
  { key: 'due', label: '복습 예정일' },
  { key: 'wrongCount', label: '누적 오답' },
  { key: 'wrongRate', label: '오답률' },
  { key: 'recentWrong', label: '최근 오답' },
  { key: 'consecWrong', label: '연속 오답' },
];

export function WrongNote({ nav }: { nav: Nav }) {
  const { loading, questions, sessions, progress } = useAll();
  const [quick, setQuick] = useState<Quick>('all');
  const [subject, setSubject] = useState('all');
  const [year, setYear] = useState('all');
  const [sessionKey, setSessionKey] = useState('all');
  const [sort, setSort] = useState<Sort>('due');
  const [open, setOpen] = useState<string | null>(null);

  if (loading) return <div className="pad">불러오는 중…</div>;
  const today = ymd();

  // 오답노트 대상: 한 번이라도 틀린 문제. 복습에 성공해도 목록과 기록은 남는다.
  let rows: { q: Question; p: QuestionProgress }[] = [];
  for (const q of questions) {
    const p = progress.get(q.id);
    if (p && p.everWrong) rows.push({ q, p });
  }
  rows = rows.filter(
    ({ q, p }) =>
      (subject === 'all' || q.subjectName === subject) &&
      (year === 'all' || String(q.year) === year) &&
      (sessionKey === 'all' || q.sessionKey === sessionKey) &&
      (quick === 'all' ||
        (quick === p.level) ||
        (quick === 'overdue' && p.due <= today) ||
        (quick === 'not-reviewed' && !p.lastCorrect && p.lastWrongAt === p.lastAt)),
  );
  rows.sort((a, b) => {
    switch (sort) {
      case 'due':
        return a.p.due.localeCompare(b.p.due);
      case 'wrongCount':
        return b.p.wrong - a.p.wrong;
      case 'wrongRate':
        return b.p.wrong / b.p.total - a.p.wrong / a.p.total;
      case 'recentWrong':
        return (b.p.lastWrongAt ?? '').localeCompare(a.p.lastWrongAt ?? '');
      case 'consecWrong':
        return b.p.consecWrong - a.p.consecWrong;
    }
  });

  const subjects = [...new Set(questions.map((q) => q.subjectName))];
  const years = [...new Set(questions.map((q) => q.year))].sort((a, b) => b - a);

  const solveAll = async () => {
    if (!rows.length) return;
    const id = await startSession('review', `오답노트 · ${QUICK.find((x) => x.key === quick)!.label} (${rows.length})`, rows.map((r) => r.q.id));
    nav({ tab: 'solve', sessionId: id });
  };

  return (
    <div className="pad">
      <h1>오답노트</h1>
      <div className="chips">
        {QUICK.map((x) => (
          <button key={x.key} className={`chip ${quick === x.key ? 'on' : ''}`} onClick={() => setQuick(x.key)}>{x.label}</button>
        ))}
      </div>
      <div className="filters">
        <select value={subject} onChange={(e) => setSubject(e.target.value)} aria-label="과목">
          <option value="all">모든 과목</option>
          {subjects.map((s) => <option key={s}>{s}</option>)}
        </select>
        <select value={year} onChange={(e) => setYear(e.target.value)} aria-label="연도">
          <option value="all">모든 연도</option>
          {years.map((y) => <option key={y} value={y}>{y}년</option>)}
        </select>
        <select value={sessionKey} onChange={(e) => setSessionKey(e.target.value)} aria-label="회차">
          <option value="all">모든 회차</option>
          {sessions.map((s) => <option key={s.key} value={s.key}>{s.label}</option>)}
        </select>
        <select value={sort} onChange={(e) => setSort(e.target.value as Sort)} aria-label="정렬">
          {SORTS.map((s) => <option key={s.key} value={s.key}>{s.label}순</option>)}
        </select>
      </div>

      <div className="row between">
        <span className="muted small">{rows.length}문제</span>
        <button className="btn primary" disabled={!rows.length} onClick={solveAll}>이 목록 다시 풀기</button>
      </div>

      <ul className="wn-list">
        {rows.map(({ q, p }) => (
          <li key={q.id} className="wn">
            <button className="wn-head" onClick={() => setOpen(open === q.id ? null : q.id)}>
              <span className="small muted">{q.year}-{q.round}회 {q.number}번 · {q.subjectName}</span>
              <span className="wn-stem">{q.stem.replace(/\$[^$]*\$/g, '[수식]').slice(0, 60)}</span>
              <span className="kv tiny">
                <span>오답 {p.wrong}/{p.total}</span>
                <span>연속오답 {p.consecWrong}</span>
                <span className={p.due <= today ? 'warn' : ''}>복습 {p.due}</span>
                <span className={`tag st-${p.level}`}>{STATE_LABEL[p.level]}</span>
                {p.mastered && <span className="tag ok">숙지 확인</span>}
              </span>
            </button>
            {open === q.id && (
              <div className="wn-body">
                <Rich text={q.stem} />
                <div className="kv small">
                  <span>총 {p.total}회</span>
                  <span>정답 {p.correct}</span>
                  <span>오답률 {Math.round((p.wrong / p.total) * 100)}%</span>
                  <span>연속 정답 {p.consecCorrect}</span>
                  <span>처음 {p.firstCorrect ? '정답' : '오답'}</span>
                  <span>최근 {p.lastCorrect ? '정답' : '오답'} ({p.lastAt.slice(0, 10)})</span>
                  <span>평균 {Math.round(p.avgTimeMs / 1000)}초</span>
                </div>
                <button
                  className="btn ghost"
                  onClick={async () => {
                    const id = await startSession('review', `한 문제 복습 · ${q.id}`, [q.id]);
                    nav({ tab: 'solve', sessionId: id });
                  }}
                >
                  이 문제 풀기
                </button>
              </div>
            )}
          </li>
        ))}
      </ul>
      {!rows.length && <p className="muted">해당하는 문제가 없습니다.</p>}
    </div>
  );
}
