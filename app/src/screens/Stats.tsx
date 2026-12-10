import { useLiveQuery } from 'dexie-react-hooks';
import { sdb } from '../db/db';
import { useAll } from '../data';
import { STATE_LABEL } from '../logic/learning';
import { byKey, bySubject, dailySeries, overview, pct, stateDistribution, studyAttempts } from '../logic/stats';
import { ERROR_REASONS } from './Solve';
import { fmt } from './Home';
import type { LearningState } from '../types';

const TYPE_LABEL: Record<string, string> = { theory: '이론형', calc: '계산형', law: '법규형', figure: '그림형' };

export function Stats() {
  const { loading, questions, attempts, progress, qmap } = useAll();
  const mocks = useLiveQuery(() => sdb.mockExams.orderBy('updatedAt').toArray(), []);
  if (loading || !mocks) return <div className="pad">불러오는 중…</div>;
  if (!attempts.length) return <div className="pad"><h1>통계</h1><p className="muted">아직 풀이 기록이 없습니다.</p></div>;

  const ov = overview(questions, attempts, progress);
  const subjects = bySubject(questions, attempts);
  const dist = stateDistribution(progress);
  const series = dailySeries(attempts, 14);
  const maxDay = Math.max(1, ...series.map((d) => d.total));
  const types = byKey(questions, attempts, (q) => q.type);
  const units = byKey(questions, attempts, (q) => q.unit)
    .filter((u) => u.accuracy.total >= 3)
    .sort((a, b) => (pct(a.accuracy) ?? 0) - (pct(b.accuracy) ?? 0))
    .slice(0, 10);
  const reasons = new Map<string, number>();
  for (const a of studyAttempts(attempts)) if (a.errorReason) reasons.set(a.errorReason, (reasons.get(a.errorReason) ?? 0) + 1);
  const topWrong = [...progress.values()]
    .filter((p) => p.wrong > 0 && qmap.has(p.questionId))
    .sort((a, b) => b.wrong - a.wrong || b.wrong / b.total - a.wrong / a.total)
    .slice(0, 20);
  const submitted = mocks.filter((m) => m.result);

  return (
    <div className="pad stats">
      <h1>학습 분석</h1>
      <p className="muted small">미풀이 문제는 오답으로 세지 않습니다. 모의고사 기록은 아래 모의고사 항목에만 반영됩니다. 누적 정답률은 합격 확률이 아닙니다.</p>

      <h2>전체</h2>
      <table className="tbl">
        <tbody>
          <tr><th>전체 문제</th><td>{ov.totalQuestions}</td></tr>
          <tr><th>풀이한 문제 / 미풀이</th><td>{ov.solvedUnique} / {ov.unsolved}</td></tr>
          <tr><th>총 풀이 횟수</th><td>{ov.totalAttempts}</td></tr>
          <tr><th>최초 풀이 정답률</th><td>{fmt(pct(ov.firstTry))} <span className="muted tiny">n={ov.firstTry.total}, 문제별 첫 풀이</span></td></tr>
          <tr><th>반복 풀이 정답률</th><td>{fmt(pct(ov.repeat))} <span className="muted tiny">n={ov.repeat.total}, 두 번째 이후</span></td></tr>
          <tr><th>최근 7일 정답률</th><td>{fmt(pct(ov.recent7))} <span className="muted tiny">n={ov.recent7.total}</span></td></tr>
          <tr><th>누적 정답률</th><td>{fmt(pct(ov.cumulative))} <span className="muted tiny">n={ov.cumulative.total}</span></td></tr>
          <tr><th>총 학습 시간</th><td>{Math.round(ov.totalTimeMs / 60000)}분</td></tr>
          <tr><th>숙지 확인 문제</th><td>{ov.masteredCount} <span className="muted tiny">간격 14일 이상 + 연속 3회 정답</span></td></tr>
        </tbody>
      </table>

      <h2>최근 14일 학습량</h2>
      <div className="daybars" role="img" aria-label="최근 14일 일별 풀이 수">
        {series.map((d) => (
          <div key={d.day} className="daybar" title={`${d.day}: ${d.total}회, 정답 ${d.correct}`}>
            <div className="daybar-fill" style={{ height: `${(d.total / maxDay) * 100}%` }}>
              <div className="daybar-ok" style={{ height: `${d.total ? (d.correct / d.total) * 100 : 0}%` }} />
            </div>
            <span className="tiny muted">{d.day.slice(8)}</span>
          </div>
        ))}
      </div>
      <p className="tiny muted">막대 높이 = 풀이 수, 진한 부분 = 정답</p>

      <h2>과목별</h2>
      <table className="tbl">
        <thead><tr><th>과목</th><th>진행</th><th>정답률</th></tr></thead>
        <tbody>
          {subjects.map((s) => (
            <tr key={s.subject}><td>{s.subject}</td><td>{s.solved}/{s.questions}</td><td>{fmt(pct(s.accuracy))} <span className="muted tiny">n={s.accuracy.total}</span></td></tr>
          ))}
        </tbody>
      </table>

      <h2>문제 유형별</h2>
      <table className="tbl">
        <tbody>
          {types.map((t) => (
            <tr key={t.key}><th>{TYPE_LABEL[t.key] ?? t.key}</th><td>{fmt(pct(t.accuracy))} <span className="muted tiny">n={t.accuracy.total}</span></td></tr>
          ))}
        </tbody>
      </table>

      {units.length > 0 && (
        <>
          <h2>취약 단원 TOP 10</h2>
          <table className="tbl">
            <tbody>
              {units.map((u) => (
                <tr key={u.key}><th>{u.key}</th><td>{fmt(pct(u.accuracy))} <span className="muted tiny">n={u.accuracy.total}</span></td></tr>
              ))}
            </tbody>
          </table>
        </>
      )}

      <h2>틀린 횟수별 문제</h2>
      <p className="muted small">푼 문제 {progress.size}개를 지금까지 틀린 횟수로 나눴습니다. 많이 틀린 문제일수록 복습 순서가 앞당겨집니다.</p>
      <table className="tbl">
        <tbody>
          {(Object.keys(dist) as LearningState[]).map((s) => (
            <tr key={s}>
              <th><span className={`tag st-${s}`}>{STATE_LABEL[s]}</span></th>
              <td>{dist[s]}문제 <span className="muted tiny">{progress.size ? Math.round((dist[s] / progress.size) * 100) : 0}%</span></td>
            </tr>
          ))}
        </tbody>
      </table>

      {reasons.size > 0 && (
        <>
          <h2>오답 원인</h2>
          <table className="tbl">
            <tbody>
              {[...reasons.entries()].sort((a, b) => b[1] - a[1]).map(([k, n]) => (
                <tr key={k}><th>{ERROR_REASONS.find((r) => r.key === k)?.label ?? k}</th><td>{n}회</td></tr>
              ))}
            </tbody>
          </table>
        </>
      )}

      <h2>가장 많이 틀린 문제 TOP 20</h2>
      <table className="tbl">
        <thead><tr><th>문제</th><th>오답/풀이</th></tr></thead>
        <tbody>
          {topWrong.map((p) => {
            const q = qmap.get(p.questionId)!;
            return (
              <tr key={p.questionId}><td>{q.year}-{q.round}회 {q.number}번 <span className="muted tiny">{q.subjectName}</span></td><td>{p.wrong}/{p.total}</td></tr>
            );
          })}
        </tbody>
      </table>

      <h2>모의고사</h2>
      {submitted.length ? (
        <table className="tbl">
          <thead><tr><th>날짜</th><th>시험</th><th>평균</th><th>판정</th></tr></thead>
          <tbody>
            {submitted.map((m) => (
              <tr key={m.id}><td>{m.submittedAt!.slice(0, 10)}</td><td>{m.title}</td><td>{m.result!.average}</td><td>{m.result!.passed ? '합격선' : '불합격'}</td></tr>
            ))}
          </tbody>
        </table>
      ) : (
        <p className="muted">아직 제출한 모의고사가 없습니다.</p>
      )}
    </div>
  );
}
