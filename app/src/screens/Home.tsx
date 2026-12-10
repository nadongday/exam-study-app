import { useLiveQuery } from 'dexie-react-hooks';
import { sdb } from '../db/db';
import { startSession, useAll, useSettings } from '../data';
import { daysBetween, dayOf, ymd } from '../logic/dates';
import { todayPlan } from '../logic/learning';
import { bySubject, overview, pct } from '../logic/stats';
import type { Nav } from '../App';

export function Home({ nav }: { nav: Nav }) {
  const settings = useSettings();
  const { loading, questions, attempts, qmap, progress } = useAll();
  const lastSession = useLiveQuery(
    () => sdb.studySessions.orderBy('updatedAt').reverse().filter((s) => !s.finishedAt).first(),
    [],
  );
  const lastMock = useLiveQuery(() => sdb.mockExams.orderBy('updatedAt').reverse().filter((m) => !!m.submittedAt).first(), []);

  if (loading) return <div className="pad">불러오는 중…</div>;
  if (questions.length === 0)
    return (
      <div className="pad">
        <h1>건축설비기사 필기</h1>
        <div className="card">
          <p><strong>문제 데이터가 아직 없습니다.</strong></p>
          <p className="muted">교재 문제는 개인 학습용이라 앱에 들어 있지 않습니다. 받아 두신 문제 팩 파일(.json)을 설정에서 불러와 주세요.</p>
          <button className="btn primary" onClick={() => nav({ tab: 'settings' })}>설정에서 문제 불러오기</button>
        </div>
      </div>
    );

  const today = ymd();
  const plan = todayPlan(progress, qmap, attempts, settings.dailyGoal, today);
  const todayAttempts = attempts.filter((a) => dayOf(a.at) === today);
  const ov = overview(questions, attempts, progress, today);
  const subjects = bySubject(questions, attempts);
  const weakest = subjects
    .filter((s) => s.accuracy.total >= 10)
    .sort((a, b) => (pct(a.accuracy) ?? 100) - (pct(b.accuracy) ?? 100))[0];
  const dday = settings.examDate ? daysBetween(today, settings.examDate) : null;

  const startToday = async () => {
    const ids = [...plan.review, ...plan.fresh];
    if (!ids.length) return;
    const id = await startSession('review', `오늘의 학습 (복습 ${plan.review.length} + 새 문제 ${plan.fresh.length})`, ids);
    nav({ tab: 'solve', sessionId: id });
  };

  return (
    <div className="pad home">
      <div className="row between">
        <h1>오늘의 학습</h1>
        {dday !== null ? (
          <span className="dday">{dday > 0 ? `D-${dday}` : dday === 0 ? 'D-DAY' : `D+${-dday}`}</span>
        ) : (
          <button className="link small" onClick={() => nav({ tab: 'settings' })}>시험일 설정</button>
        )}
      </div>

      <button className="hero" onClick={startToday} disabled={!plan.review.length && !plan.fresh.length}>
        <span className="hero-big">{plan.review.length + plan.fresh.length}문제 시작</span>
        <span>복습 {plan.review.length} · 새 문제 {plan.fresh.length} · 하루 목표 {settings.dailyGoal}</span>
      </button>

      {lastSession && (
        <button className="card resume" onClick={() => nav({ tab: 'solve', sessionId: lastSession.id })}>
          <span>이어하기</span>
          <strong>{lastSession.title}</strong>
          <span className="muted small">{lastSession.index + 1} / {lastSession.questionIds.length}번째 문제</span>
        </button>
      )}

      <div className="tiles">
        <Tile label="오늘 푼 문제" value={todayAttempts.length} />
        <Tile label="오늘 복습 대상" value={plan.review.length} sub="예정일 지난 문제" />
        <Tile label="반복 오답" value={ov.repeatWrongCount} sub="2회 이상 틀림" />
        <Tile label="풀이한 문제" value={`${ov.solvedUnique}/${ov.totalQuestions}`} sub={`미풀이 ${ov.unsolved}`} />
        <Tile label="최초 풀이 정답률" value={fmt(pct(ov.firstTry))} sub={`${ov.firstTry.total}문항 기준`} />
        <Tile label="최근 7일 정답률" value={fmt(pct(ov.recent7))} sub={`${ov.recent7.total}회 풀이 기준`} />
        <Tile label="누적 정답률" value={fmt(pct(ov.cumulative))} sub={`${ov.cumulative.total}회 풀이 기준`} />
        <Tile
          label="최근 모의고사"
          value={lastMock?.result ? `${lastMock.result.average}점` : '–'}
          sub={lastMock?.result ? (lastMock.result.passed ? '합격선 통과' : '불합격') : '아직 없음'}
        />
      </div>

      <h2>과목별 진행</h2>
      <div className="card">
        {subjects.map((s) => (
          <div key={s.subject} className="subj">
            <div className="row between small">
              <span>{s.subject}</span>
              <span className="muted">
                {s.solved}/{s.questions} · 정답률 {fmt(pct(s.accuracy))}
              </span>
            </div>
            <div className="bar"><div style={{ width: `${(s.solved / s.questions) * 100}%` }} /></div>
          </div>
        ))}
        {weakest && (
          <p className="small">
            가장 취약한 과목: <strong>{weakest.subject}</strong> ({fmt(pct(weakest.accuracy))}, {weakest.accuracy.total}회 풀이 기준)
          </p>
        )}
      </div>
    </div>
  );
}

export const fmt = (v: number | null) => (v === null ? '–' : `${v}%`);

function Tile({ label, value, sub }: { label: string; value: string | number; sub?: string }) {
  return (
    <div className="tile">
      <span className="muted small">{label}</span>
      <strong>{value}</strong>
      {sub && <span className="muted tiny">{sub}</span>}
    </div>
  );
}
