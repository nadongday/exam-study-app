import { useLiveQuery } from 'dexie-react-hooks';
import { useState } from 'react';
import { sdb } from '../db/db';
import { startSession, useAll } from '../data';
import type { Question, StudyMode } from '../types';
import type { Nav } from '../App';

type Scope = 'all' | 'unsolved' | 'wrong' | 'random' | 'bookmarked';
const SCOPES: { key: Scope; label: string }[] = [
  { key: 'all', label: '전체' },
  { key: 'unsolved', label: '미풀이만' },
  { key: 'wrong', label: '틀렸던 문제만' },
  { key: 'random', label: '랜덤 순서' },
  { key: 'bookmarked', label: '즐겨찾기' },
];

export function Practice({ nav }: { nav: Nav }) {
  const { loading, questions, sessions, progress } = useAll();
  const bookmarks = useLiveQuery(() => sdb.bookmarks.toArray(), []);
  const [sessionKey, setSessionKey] = useState<string>('all');
  const [subject, setSubject] = useState<string>('all');
  const [scope, setScope] = useState<Scope>('all');
  const [mode, setMode] = useState<StudyMode>('practice');

  if (loading || !bookmarks) return <div className="pad">불러오는 중…</div>;
  if (!questions.length) return <div className="pad"><p>문제 데이터가 없습니다. 설정에서 문제 팩을 불러와 주세요.</p></div>;

  const bm = new Set(bookmarks.map((b) => b.questionId));
  const subjects = [...new Set(questions.filter((q) => sessionKey === 'all' || q.sessionKey === sessionKey).map((q) => q.subjectName))];
  let pool: Question[] = questions.filter(
    (q) => (sessionKey === 'all' || q.sessionKey === sessionKey) && (subject === 'all' || q.subjectName === subject),
  );
  if (scope === 'unsolved') pool = pool.filter((q) => !progress.has(q.id));
  if (scope === 'wrong') pool = pool.filter((q) => progress.get(q.id)?.everWrong);
  if (scope === 'bookmarked') pool = pool.filter((q) => bm.has(q.id));
  pool.sort((a, b) => b.year - a.year || b.round - a.round || a.number - b.number);
  if (scope === 'random') pool = shuffle(pool);

  const start = async (asStudy = false) => {
    if (!pool.length) return;
    const parts = [
      asStudy ? '공부모드' : '',
      sessionKey === 'all' ? '전체 회차' : sessions.find((s) => s.key === sessionKey)?.label ?? sessionKey,
      subject === 'all' ? '' : subject,
      SCOPES.find((s) => s.key === scope)!.label,
      !asStudy && mode === 'hidden-choices' ? '선택지 숨김' : '',
    ].filter(Boolean);
    const id = await startSession(asStudy ? 'study' : mode, parts.join(' · '), pool.map((q) => q.id));
    nav({ tab: 'solve', sessionId: id });
  };

  return (
    <div className="pad">
      <h1>문제풀이</h1>

      <h2>회차</h2>
      <div className="session-list">
        <button className={`sess ${sessionKey === 'all' ? 'on' : ''}`} onClick={() => { setSessionKey('all'); setSubject('all'); }}>
          <strong>전체 회차</strong>
          <span className="muted small">{questions.length}문항</span>
        </button>
        {sessions.map((s) => {
          const qs = questions.filter((q) => q.sessionKey === s.key);
          const solved = qs.filter((q) => progress.has(q.id)).length;
          return (
            <button key={s.key} className={`sess ${sessionKey === s.key ? 'on' : ''}`} onClick={() => { setSessionKey(s.key); setSubject('all'); }}>
              <strong>{s.label}</strong>
              <span className="muted small">{solved}/{qs.length} 풀이</span>
              <div className="bar"><div style={{ width: `${qs.length ? (solved / qs.length) * 100 : 0}%` }} /></div>
            </button>
          );
        })}
      </div>

      <h2>과목</h2>
      <div className="chips">
        <button className={`chip ${subject === 'all' ? 'on' : ''}`} onClick={() => setSubject('all')}>전체</button>
        {subjects.map((s) => (
          <button key={s} className={`chip ${subject === s ? 'on' : ''}`} onClick={() => setSubject(s)}>{s}</button>
        ))}
      </div>

      <h2>범위</h2>
      <div className="chips">
        {SCOPES.map((s) => (
          <button key={s.key} className={`chip ${scope === s.key ? 'on' : ''}`} onClick={() => setScope(s.key)}>{s.label}</button>
        ))}
      </div>

      <h2>방식 <span className="muted small">(문제 풀기에 적용)</span></h2>
      <div className="chips">
        <button className={`chip ${mode === 'practice' ? 'on' : ''}`} onClick={() => setMode('practice')}>일반 연습</button>
        <button className={`chip ${mode === 'hidden-choices' ? 'on' : ''}`} onClick={() => setMode('hidden-choices')}>선택지 숨김 (먼저 떠올리기)</button>
      </div>

      <div className="sticky-bottom">
        <button className="btn primary wide" disabled={!pool.length} onClick={() => start()}>
          {pool.length ? `${pool.length}문제 풀기` : '해당하는 문제가 없습니다'}
        </button>
        <button className="btn wide" disabled={!pool.length} onClick={() => start(true)}>
          공부모드 (문제→답){pool.length ? ` · ${pool.length}문제` : ''}
        </button>
        <button className="btn ghost wide" onClick={() => nav({ tab: 'mock' })}>실전 모의고사 →</button>
      </div>
    </div>
  );
}

export function shuffle<T>(arr: T[]): T[] {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}
