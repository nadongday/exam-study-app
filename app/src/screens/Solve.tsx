import { useLiveQuery } from 'dexie-react-hooks';
import { useEffect, useRef, useState } from 'react';
import { qdb, sdb, uuid } from '../db/db';
import { recordAttempt, reviseAttempt } from '../data';
import { STATE_LABEL, progressFor } from '../logic/learning';
import type { Attempt, ErrorReason, Question } from '../types';
import { QuestionView, ChoiceList } from '../components/QuestionView';
import { Rich } from '../components/Rich';

export const ERROR_REASONS: { key: ErrorReason; label: string }[] = [
  { key: 'concept', label: '개념 이해 부족' },
  { key: 'formula', label: '공식 암기 부족' },
  { key: 'calc', label: '계산 실수' },
  { key: 'unit', label: '단위 변환 실수' },
  { key: 'misread', label: '지문 오독' },
  { key: 'choice-confusion', label: '선택지 혼동' },
  { key: 'law', label: '법규 암기 부족' },
  { key: 'careless', label: '단순 실수' },
  { key: 'other', label: '기타' },
];

export function Solve({ sessionId, onExit }: { sessionId: string; onExit: () => void }) {
  const session = useLiveQuery(() => sdb.studySessions.get(sessionId), [sessionId]);
  const ids = session?.questionIds ?? [];
  const questions = useLiveQuery(async () => (await qdb.questions.bulkGet(ids)).filter(Boolean) as Question[], [ids.join(',')]);
  const sessionAttempts = useLiveQuery(() => sdb.attempts.where('sessionId').equals(sessionId).toArray(), [sessionId]);
  const [index, setIndex] = useState<number | null>(null);
  const [showGrid, setShowGrid] = useState(false);

  useEffect(() => {
    if (session && index === null) setIndex(Math.min(session.index, session.questionIds.length - 1));
  }, [session, index]);

  if (!session || !questions || index === null || !sessionAttempts) return <div className="pad">불러오는 중…</div>;
  if (questions.length === 0)
    return (
      <div className="pad">
        <p>이 학습에 포함된 문제가 문제 DB에 없습니다. 문제 팩을 다시 불러와 주세요.</p>
        <button className="btn" onClick={onExit}>나가기</button>
      </div>
    );

  const q = questions[index];
  const study = session.mode === 'study';
  const answeredHere = new Map<string, Attempt>();
  for (const a of sessionAttempts.sort((x, y) => x.at.localeCompare(y.at))) answeredHere.set(a.questionId, a);
  const done = answeredHere.size;

  const go = async (i: number) => {
    const n = Math.max(0, Math.min(questions.length - 1, i));
    setIndex(n);
    setShowGrid(false);
    await sdb.studySessions.update(sessionId, { index: n, updatedAt: new Date().toISOString() });
  };
  const finish = async () => {
    await sdb.studySessions.update(sessionId, { finishedAt: new Date().toISOString(), updatedAt: new Date().toISOString() });
    onExit();
  };

  return (
    <div className="solve">
      <header className="solve-top">
        <button className="link" onClick={onExit} aria-label="나가기">✕</button>
        <button className="link solve-title" onClick={() => setShowGrid((v) => !v)}>
          {index + 1} / {questions.length} <span className="muted">· {study ? '공부모드' : `푼 문제 ${done}`}</span> ▾
        </button>
        <span className="muted small">{session.title}</span>
      </header>
      <div className="progress"><div style={{ width: `${((study ? index + 1 : done) / questions.length) * 100}%` }} /></div>
      {showGrid && (
        <div className="grid-jump">
          {questions.map((qq, i) => {
            const a = answeredHere.get(qq.id);
            return (
              <button key={qq.id} className={`cell ${i === index ? 'cur' : ''} ${a ? (a.correct ? 'ok' : 'ng') : ''}`} onClick={() => go(i)}>
                {qq.number}
              </button>
            );
          })}
        </div>
      )}
      <QuestionCard
        key={q.id}
        q={q}
        sessionId={sessionId}
        mode={session.mode}
        previous={answeredHere.get(q.id)}
      />
      <footer className="solve-nav">
        <button className="btn ghost" disabled={index === 0} onClick={() => go(index - 1)}>이전</button>
        {index < questions.length - 1 ? (
          <button className="btn" onClick={() => go(index + 1)}>다음</button>
        ) : (
          <button className="btn" onClick={finish}>{study ? '공부 마치기' : '학습 마치기'}</button>
        )}
      </footer>
    </div>
  );
}

function QuestionCard({
  q,
  sessionId,
  mode,
  previous,
}: {
  q: Question;
  sessionId: string;
  mode: Attempt['mode'];
  previous?: Attempt;
}) {
  const [selected, setSelected] = useState<number | null>(previous?.selected ?? null);
  const [attempt, setAttempt] = useState<Attempt | undefined>(previous);
  const [choicesShown, setChoicesShown] = useState(mode !== 'hidden-choices' || !!previous);
  // 정답 확인 뒤 답 고치기 (예: 찍어서 맞힌 문제를 오답으로)
  const [editing, setEditing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const start = useRef(performance.now());
  const study = mode === 'study';
  const revealed = !!attempt || study;

  useEffect(() => {
    if (revealed) return;
    const t = setInterval(() => setElapsed(Math.floor((performance.now() - start.current) / 1000)), 1000);
    return () => clearInterval(t);
  }, [revealed]);

  const canCheck = selected !== null;
  const check = async () => {
    if (!canCheck) return;
    const a = await recordAttempt({
      question: q,
      sessionId,
      selected,
      timeMs: performance.now() - start.current,
      mode,
    });
    setAttempt(a);
  };

  if (study) {
    // 공부모드: 문제와 정답·해설을 바로 보여 준다. 풀이 기록은 남기지 않는다.
    return (
      <main className="solve-body">
        <QuestionView q={q} />
        <ChoiceList q={q} selected={q.answer} reveal />
        <AfterAnswer q={q} />
      </main>
    );
  }

  const saveRevision = async () => {
    if (!attempt || selected === null) return;
    setSaving(true);
    try {
      if (selected !== attempt.selected) setAttempt(await reviseAttempt(q, attempt, selected));
      setEditing(false);
    } finally {
      setSaving(false);
    }
  };

  return (
    <main className="solve-body">
      <QuestionView q={q} />
      {!choicesShown ? (
        <div className="recall">
          <p className="muted">선택지를 보기 전에 답을 먼저 떠올려 보세요.</p>
          <button className="btn" onClick={() => setChoicesShown(true)}>떠올렸어요 · 선택지 보기</button>
        </div>
      ) : (
        <ChoiceList
          q={q}
          selected={selected}
          onSelect={!revealed || editing ? setSelected : undefined}
          reveal={revealed}
        />
      )}
      {!revealed && choicesShown && (
        <div className="check-area">
          <div className="row between">
            <span className="muted small">⏱ {Math.floor(elapsed / 60)}:{String(elapsed % 60).padStart(2, '0')}</span>
            <button className="btn primary" disabled={!canCheck} onClick={check}>정답 확인</button>
          </div>
        </div>
      )}
      {revealed && attempt && (
        <div className="revise">
          {editing ? (
            <>
              <p className="muted small">고칠 답을 누른 뒤 저장하세요. 정답·오답과 복습 일정이 다시 계산됩니다 (풀이 횟수는 그대로).</p>
              <div className="row end">
                <button
                  className="btn ghost"
                  onClick={() => {
                    setSelected(attempt.selected);
                    setEditing(false);
                  }}
                >
                  취소
                </button>
                <button className="btn primary" disabled={selected === null || saving} onClick={saveRevision}>
                  고친 답으로 저장
                </button>
              </div>
            </>
          ) : (
            <div className="row between">
              <span className="muted small">{attempt.revisedAt ? '답을 고친 기록입니다.' : '찍어서 맞혔거나 잘못 눌렀다면'}</span>
              <button className="btn ghost" onClick={() => setEditing(true)}>답 다시 고르기</button>
            </div>
          )}
        </div>
      )}
      {revealed && attempt && !editing && (
        <AfterAnswer q={q} attempt={attempt} onReason={(r) => setAttempt({ ...attempt, errorReason: r })} />
      )}
    </main>
  );
}

function AfterAnswer({ q, attempt, onReason }: { q: Question; attempt?: Attempt; onReason?: (r: ErrorReason) => void }) {
  const history = useLiveQuery(() => sdb.attempts.where('questionId').equals(q.id).toArray(), [q.id]);
  const note = useLiveQuery(() => sdb.notes.get(q.id), [q.id]);
  const bookmark = useLiveQuery(() => sdb.bookmarks.get(q.id), [q.id]);
  const [noteText, setNoteText] = useState<string | null>(null);
  const [report, setReport] = useState('');
  const [reported, setReported] = useState(false);
  const p = history ? progressFor(q.id, history) : undefined;
  const state = p?.level;

  const setReason = async (r: ErrorReason) => {
    if (!attempt) return;
    await sdb.attempts.update(attempt.id, { errorReason: r });
    onReason?.(r);
  };

  return (
    <section className="after">
      {attempt ? (
        <div className={`result ${attempt.correct ? 'ok' : 'ng'}`}>
          <strong>{attempt.correct ? '정답' : attempt.selected === null ? '미응답' : '오답'}</strong>
          <span>정답 {'①②③④'[q.answer - 1]}</span>
          {state && <span className={`tag st-${state}`}>{STATE_LABEL[state]}</span>}
          {attempt.nextDue && <span className="muted small">다음 복습 {attempt.nextDue}</span>}
        </div>
      ) : (
        <div className="result study">
          <strong>정답 {'①②③④'[q.answer - 1]}</strong>
          {state && <span className={`tag st-${state}`}>{STATE_LABEL[state]}</span>}
          <span className="muted small">공부모드는 풀이 기록에 들어가지 않습니다</span>
        </div>
      )}

      {attempt && !attempt.correct && (
        <div className="reasons">
          <span className="muted small">틀린 이유 (선택)</span>
          <div className="chips">
            {ERROR_REASONS.map((r) => (
              <button key={r.key} className={`chip ${attempt.errorReason === r.key ? 'on' : ''}`} onClick={() => setReason(r.key)}>
                {r.label}
              </button>
            ))}
          </div>
        </div>
      )}

      {q.explanation && (
        <div className="explain">
          <div className="explain-h">해설 <span className="muted small">교재 원본</span></div>
          <Rich text={q.explanation} />
        </div>
      )}
      {q.aiExplanation && (
        <div className="explain ai">
          <div className="explain-h">보충 해설 <span className="muted small">AI 작성 · 원본 아님</span></div>
          <Rich text={q.aiExplanation} />
        </div>
      )}
      {q.lawNote && (
        <div className="explain law">
          <div className="explain-h">법규 기준 메모</div>
          <Rich text={q.lawNote} />
        </div>
      )}

      {p && (
        <div className="history">
          <div className="explain-h">이 문제 학습 이력</div>
          <div className="kv">
            <span className={`tag st-${p.level}`}>{STATE_LABEL[p.level]}</span>
            <span>풀이 {p.total}회</span>
            <span>정답 {p.correct} · 오답 {p.wrong}</span>
            <span>정답률 {Math.round((p.correct / p.total) * 100)}%</span>
            <span>연속 정답 {p.consecCorrect} · 연속 오답 {p.consecWrong}</span>
            <span>처음 결과 {p.firstCorrect ? '정답' : '오답'}</span>
            <span>평균 {Math.round(p.avgTimeMs / 1000)}초</span>
            <span>다음 복습 {p.due}</span>
          </div>
        </div>
      )}

      <div className="tools">
        <button className="chip" onClick={async () => (bookmark ? sdb.bookmarks.delete(q.id) : sdb.bookmarks.put({ questionId: q.id, createdAt: new Date().toISOString() }))}>
          {bookmark ? '★ 즐겨찾기됨' : '☆ 즐겨찾기'}
        </button>
        <button className="chip" onClick={() => setNoteText(note?.text ?? '')}>✎ 메모{note ? ' (있음)' : ''}</button>
      </div>
      {noteText !== null && (
        <div className="note-edit">
          <textarea value={noteText} onChange={(e) => setNoteText(e.target.value)} rows={3} placeholder="이 문제에 대한 내 메모" />
          <div className="row end">
            <button className="btn ghost" onClick={() => setNoteText(null)}>취소</button>
            <button
              className="btn"
              onClick={async () => {
                if (noteText.trim()) await sdb.notes.put({ questionId: q.id, text: noteText, updatedAt: new Date().toISOString() });
                else await sdb.notes.delete(q.id);
                setNoteText(null);
              }}
            >
              저장
            </button>
          </div>
        </div>
      )}
      {note && noteText === null && <div className="note-view"><Rich text={note.text} /></div>}

      <details className="report">
        <summary>문제 오류 신고</summary>
        {reported ? (
          <p className="muted small">신고를 저장했습니다. 설정 › 오류 신고 목록에서 볼 수 있습니다.</p>
        ) : (
          <>
            <textarea value={report} onChange={(e) => setReport(e.target.value)} rows={2} placeholder="예: ③번 선택지 단위가 원본과 다름" />
            <button
              className="btn ghost"
              disabled={!report.trim()}
              onClick={async () => {
                await sdb.issueReports.put({ id: uuid(), questionId: q.id, text: report, createdAt: new Date().toISOString(), status: 'open' });
                setReported(true);
              }}
            >
              신고 저장
            </button>
          </>
        )}
      </details>
      <div className="muted tiny">
        {q.id} · 출처 PDF {q.source.pdfPage}쪽{q.source.bookPage ? ` · 교재 ${q.source.bookPage}쪽` : ''}
      </div>
    </section>
  );
}
