import { useLiveQuery } from 'dexie-react-hooks';
import { useEffect, useRef, useState } from 'react';
import { qdb, sdb, uuid } from '../db/db';
import { recordAttempt, startSession, useAll } from '../data';
import { schemeById, schemeForYear } from '../exams/bse';
import { scoreMock } from '../logic/mock';
import { ChoiceList, QuestionView } from '../components/QuestionView';
import { Rich } from '../components/Rich';
import type { MockExam, Question } from '../types';
import type { Nav } from '../App';

export function MockHome({ nav }: { nav: Nav }) {
  const { loading, sessions, questions } = useAll();
  const mocks = useLiveQuery(() => sdb.mockExams.orderBy('updatedAt').reverse().toArray(), []);
  if (loading || !mocks) return <div className="pad">불러오는 중…</div>;

  const start = async (key: string) => {
    const s = sessions.find((x) => x.key === key)!;
    const scheme = schemeById(s.schemeId) ?? schemeForYear(s.year);
    const qs = questions.filter((q) => q.sessionKey === key).sort((a, b) => a.number - b.number);
    if (!qs.length) return;
    const now = new Date().toISOString();
    const m: MockExam = {
      id: uuid(),
      sessionKey: key,
      title: `${s.label} 모의고사`,
      questionIds: qs.map((q) => q.id),
      answers: {},
      flagged: [],
      index: 0,
      limitSec: scheme.timeLimitMin * 60,
      remainingSec: scheme.timeLimitMin * 60,
      startedAt: now,
      updatedAt: now,
    };
    await sdb.mockExams.put(m);
    nav({ tab: 'mock', mockId: m.id });
  };
  const open = mocks.filter((m) => !m.submittedAt);

  return (
    <div className="pad">
      <h1>실전 모의고사</h1>
      <p className="muted small">CBT처럼 시간 안에 풀고 제출하면 채점됩니다. 제출 전에는 정답과 해설이 보이지 않습니다.</p>
      {open.length > 0 && (
        <>
          <h2>진행 중</h2>
          {open.map((m) => (
            <button key={m.id} className="card resume" onClick={() => nav({ tab: 'mock', mockId: m.id })}>
              <strong>{m.title}</strong>
              <span className="muted small">남은 시간 {Math.floor(m.remainingSec / 60)}분 · 응답 {Object.keys(m.answers).length}/{m.questionIds.length}</span>
            </button>
          ))}
        </>
      )}
      <h2>회차 선택</h2>
      <div className="session-list">
        {sessions.map((s) => {
          const n = questions.filter((q) => q.sessionKey === s.key).length;
          const scheme = schemeById(s.schemeId) ?? schemeForYear(s.year);
          return (
            <button key={s.key} className="sess" onClick={() => start(s.key)} disabled={!n}>
              <strong>{s.label}</strong>
              <span className="muted small">{n}문항 · {scheme.timeLimitMin}분{n < scheme.subjects.length * 20 ? ' · 교재 삭제 문항 제외' : ''}</span>
            </button>
          );
        })}
      </div>
      {mocks.some((m) => m.submittedAt) && (
        <>
          <h2>지난 시험</h2>
          {mocks.filter((m) => m.submittedAt).map((m) => (
            <button key={m.id} className="card resume" onClick={() => nav({ tab: 'mock', mockId: m.id })}>
              <strong>{m.title}</strong>
              <span className="muted small">{m.submittedAt!.slice(0, 10)} · 평균 {m.result?.average}점 · {m.result?.passed ? '합격선 통과' : '불합격'}</span>
            </button>
          ))}
        </>
      )}
      <p className="muted tiny">시험 시간·과락·합격 기준은 Q-Net 공식 자료 확인 전 임시값(과목 40점 미만 과락, 평균 60점 이상 합격)입니다.</p>
    </div>
  );
}

export function MockRun({ mockId, nav }: { mockId: string; nav: Nav }) {
  const mock = useLiveQuery(() => sdb.mockExams.get(mockId), [mockId]);
  const questions = useLiveQuery(
    async () => (mock ? ((await qdb.questions.bulkGet(mock.questionIds)).filter(Boolean) as Question[]) : undefined),
    [mock?.id],
  );
  if (!mock || !questions) return <div className="pad">불러오는 중…</div>;
  if (mock.submittedAt) return <MockResultView mock={mock} questions={questions} nav={nav} />;
  return <MockExamView mock={mock} questions={questions} nav={nav} />;
}

function MockExamView({ mock, questions, nav }: { mock: MockExam; questions: Question[]; nav: Nav }) {
  const [index, setIndex] = useState(mock.index);
  const [remaining, setRemaining] = useState(mock.remainingSec);
  const [grid, setGrid] = useState(false);
  const submitting = useRef(false);
  const q = questions[index];

  // 1초마다 남은 시간 감소, 10초마다 저장 (앱을 닫아도 이어서 볼 수 있게)
  useEffect(() => {
    const t = setInterval(() => setRemaining((r) => r - 1), 1000);
    return () => clearInterval(t);
  }, []);
  useEffect(() => {
    if (remaining % 10 === 0) sdb.mockExams.update(mock.id, { remainingSec: Math.max(0, remaining), updatedAt: new Date().toISOString() });
    if (remaining <= 0) submit(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [remaining]);

  const answer = async (n: number) => {
    await sdb.mockExams.update(mock.id, { answers: { ...mock.answers, [q.id]: n }, updatedAt: new Date().toISOString() });
  };
  const flag = async () => {
    const f = mock.flagged.includes(q.id) ? mock.flagged.filter((x) => x !== q.id) : [...mock.flagged, q.id];
    await sdb.mockExams.update(mock.id, { flagged: f });
  };
  const go = async (i: number) => {
    setIndex(i);
    setGrid(false);
    await sdb.mockExams.update(mock.id, { index: i, remainingSec: remaining });
  };
  const submit = async (timeout = false) => {
    if (submitting.current) return;
    const unanswered = questions.filter((qq) => !mock.answers[qq.id]).length;
    if (!timeout && !window.confirm(`제출할까요?${unanswered ? ` 미응답 ${unanswered}문항이 있습니다.` : ''}`)) return;
    submitting.current = true;
    const scheme = schemeForYear(questions[0].year);
    const result = scoreMock(questions, mock.answers, scheme);
    const sessionId = await startSession('mock', mock.title, mock.questionIds);
    const per = (mock.limitSec - remaining) * 1000 / Math.max(1, questions.length);
    for (const qq of questions) {
      await recordAttempt({ question: qq, sessionId, selected: mock.answers[qq.id] ?? null, timeMs: per, mode: 'mock' });
    }
    await sdb.studySessions.update(sessionId, { finishedAt: new Date().toISOString() });
    await sdb.mockExams.update(mock.id, { submittedAt: new Date().toISOString(), remainingSec: Math.max(0, remaining), result });
  };

  const mm = Math.max(0, Math.floor(remaining / 60));
  const ss = Math.max(0, remaining % 60);
  const answered = Object.keys(mock.answers).length;

  return (
    <div className="solve">
      <header className="solve-top">
        <button className="link" onClick={() => nav({ tab: 'mock' })} aria-label="나가기 (시간은 저장됨)">✕</button>
        <button className="link solve-title" onClick={() => setGrid((g) => !g)}>
          {index + 1} / {questions.length} <span className="muted">· 응답 {answered}</span> ▾
        </button>
        <span className={`timer ${remaining < 600 ? 'warn' : ''}`}>{mm}:{String(ss).padStart(2, '0')}</span>
      </header>
      <div className="progress"><div style={{ width: `${(answered / questions.length) * 100}%` }} /></div>
      {grid && (
        <div className="grid-jump">
          {questions.map((qq, i) => (
            <button
              key={qq.id}
              className={`cell ${i === index ? 'cur' : ''} ${mock.answers[qq.id] ? 'done' : 'empty'} ${mock.flagged.includes(qq.id) ? 'flag' : ''}`}
              onClick={() => go(i)}
            >
              {qq.number}
            </button>
          ))}
          <p className="tiny muted full">흰 칸 = 미응답, 주황 테두리 = 검토 표시</p>
        </div>
      )}
      <main className="solve-body">
        <QuestionView q={q} />
        <ChoiceList q={q} selected={mock.answers[q.id] ?? null} onSelect={answer} reveal={false} />
        <button className={`chip ${mock.flagged.includes(q.id) ? 'on' : ''}`} onClick={flag}>⚑ 검토 필요 표시</button>
      </main>
      <footer className="solve-nav">
        <button className="btn ghost" disabled={index === 0} onClick={() => go(index - 1)}>이전</button>
        {index < questions.length - 1 ? (
          <button className="btn" onClick={() => go(index + 1)}>다음</button>
        ) : (
          <button className="btn primary" onClick={() => submit(false)}>제출</button>
        )}
      </footer>
    </div>
  );
}

function MockResultView({ mock, questions, nav }: { mock: MockExam; questions: Question[]; nav: Nav }) {
  const [onlyWrong, setOnlyWrong] = useState(true);
  const r = mock.result!;
  const list = questions.filter((q) => !onlyWrong || mock.answers[q.id] !== q.answer);
  return (
    <div className="pad">
      <button className="link" onClick={() => nav({ tab: 'mock' })}>← 모의고사</button>
      <h1>{mock.title}</h1>
      <div className={`result big ${r.passed ? 'ok' : 'ng'}`}>
        <strong>{r.passed ? '합격선 통과' : '불합격'}</strong>
        <span>평균 {r.average}점</span>
      </div>
      <table className="tbl">
        <thead><tr><th>과목</th><th>정답</th><th>점수</th></tr></thead>
        <tbody>
          {r.subjects.map((s) => (
            <tr key={s.subjectNo} className={s.fail ? 'fail' : ''}>
              <td>{s.subjectNo}. {s.name}</td>
              <td>{s.correct}/{s.total}</td>
              <td>{s.score}{s.fail ? ' (과락)' : ''}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="muted tiny">과목 점수 = 정답 수 ÷ 수록 문항 수 × 100. 교재가 삭제한 문항은 제외됩니다.</p>
      <div className="row between">
        <h2>{onlyWrong ? '틀린 문제' : '전체 문제'} ({list.length})</h2>
        <button className="link small" onClick={() => setOnlyWrong((v) => !v)}>{onlyWrong ? '전체 보기' : '틀린 것만'}</button>
      </div>
      {list.map((q) => (
        <div key={q.id} className="card">
          <QuestionView q={q} />
          <ChoiceList q={q} selected={mock.answers[q.id] ?? null} reveal />
          {q.explanation && <div className="explain"><div className="explain-h">해설</div><Rich text={q.explanation} /></div>}
        </div>
      ))}
    </div>
  );
}
