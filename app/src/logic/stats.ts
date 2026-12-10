import type { Attempt, LearningState, Question } from '../types';
import { dayOf, addDays, ymd } from './dates';
import type { QuestionProgress } from './learning';

export interface Ratio {
  correct: number;
  total: number;
}
export const pct = (r: Ratio) => (r.total ? Math.round((r.correct / r.total) * 1000) / 10 : null);

/** 모의고사 기록은 일반 학습 통계와 분리한다(요구사항 10항). */
export function studyAttempts(attempts: Attempt[]) {
  return attempts.filter((a) => a.mode !== 'mock');
}

export interface Overview {
  totalQuestions: number;
  solvedUnique: number;
  unsolved: number;
  totalAttempts: number;
  cumulative: Ratio; // 모든 풀이
  firstTry: Ratio; // 문제별 첫 풀이만
  repeat: Ratio; // 두 번째 이후 풀이만
  recent7: Ratio; // 최근 7일
  totalTimeMs: number;
  repeatWrongCount: number; // 2회 이상 틀린 문제 수
  masteredCount: number;
}

export function overview(
  questions: Question[],
  attemptsAll: Attempt[],
  progress: Map<string, QuestionProgress>,
  today = ymd(),
): Overview {
  const attempts = studyAttempts(attemptsAll);
  const qset = new Set(questions.map((q) => q.id));
  const sorted = [...attempts].filter((a) => qset.has(a.questionId)).sort((a, b) => a.at.localeCompare(b.at));
  const seen = new Set<string>();
  const cumulative = { correct: 0, total: 0 };
  const firstTry = { correct: 0, total: 0 };
  const repeat = { correct: 0, total: 0 };
  const recent7 = { correct: 0, total: 0 };
  const from = addDays(today, -6);
  let time = 0;
  for (const a of sorted) {
    cumulative.total++;
    if (a.correct) cumulative.correct++;
    const bucket = seen.has(a.questionId) ? repeat : firstTry;
    bucket.total++;
    if (a.correct) bucket.correct++;
    seen.add(a.questionId);
    if (dayOf(a.at) >= from) {
      recent7.total++;
      if (a.correct) recent7.correct++;
    }
    time += a.timeMs;
  }
  let repeatWrong = 0;
  let mastered = 0;
  for (const p of progress.values()) {
    if (!qset.has(p.questionId)) continue;
    if (p.wrong >= 2) repeatWrong++;
    if (p.mastered) mastered++;
  }
  return {
    totalQuestions: questions.length,
    solvedUnique: seen.size,
    unsolved: questions.length - seen.size,
    totalAttempts: sorted.length,
    cumulative,
    firstTry,
    repeat,
    recent7,
    totalTimeMs: time,
    repeatWrongCount: repeatWrong,
    masteredCount: mastered,
  };
}

export interface SubjectStat {
  subject: string;
  questions: number;
  solved: number;
  accuracy: Ratio;
}

export function bySubject(questions: Question[], attemptsAll: Attempt[]): SubjectStat[] {
  const attempts = studyAttempts(attemptsAll);
  const byQ = new Map(questions.map((q) => [q.id, q]));
  const m = new Map<string, SubjectStat>();
  for (const q of questions) {
    const s = m.get(q.subjectName) ?? { subject: q.subjectName, questions: 0, solved: 0, accuracy: { correct: 0, total: 0 } };
    s.questions++;
    m.set(q.subjectName, s);
  }
  const solved = new Map<string, Set<string>>();
  for (const a of attempts) {
    const q = byQ.get(a.questionId);
    if (!q) continue;
    const s = m.get(q.subjectName)!;
    s.accuracy.total++;
    if (a.correct) s.accuracy.correct++;
    const set = solved.get(q.subjectName) ?? new Set();
    set.add(q.id);
    solved.set(q.subjectName, set);
  }
  for (const [k, set] of solved) m.get(k)!.solved = set.size;
  return [...m.values()];
}

export function byKey(
  questions: Question[],
  attemptsAll: Attempt[],
  keyOf: (q: Question) => string | string[] | undefined,
): { key: string; accuracy: Ratio }[] {
  const attempts = studyAttempts(attemptsAll);
  const byQ = new Map(questions.map((q) => [q.id, q]));
  const m = new Map<string, Ratio>();
  for (const a of attempts) {
    const q = byQ.get(a.questionId);
    if (!q) continue;
    const ks = keyOf(q);
    if (!ks) continue;
    for (const k of Array.isArray(ks) ? ks : [ks]) {
      const r = m.get(k) ?? { correct: 0, total: 0 };
      r.total++;
      if (a.correct) r.correct++;
      m.set(k, r);
    }
  }
  return [...m.entries()].map(([key, accuracy]) => ({ key, accuracy }));
}

/** 푼 문제를 틀린 횟수(0·1·2·3회 이상)로 나눈 개수 */
export function stateDistribution(progress: Map<string, QuestionProgress>): Record<LearningState, number> {
  const d: Record<LearningState, number> = { known: 0, 'wrong-1': 0, 'wrong-2': 0, 'wrong-3plus': 0 };
  for (const p of progress.values()) d[p.level]++;
  return d;
}

export function dailySeries(attemptsAll: Attempt[], days = 14, today = ymd()) {
  const attempts = studyAttempts(attemptsAll);
  const out: { day: string; total: number; correct: number }[] = [];
  for (let i = days - 1; i >= 0; i--) out.push({ day: addDays(today, -i), total: 0, correct: 0 });
  const idx = new Map(out.map((d, i) => [d.day, i]));
  for (const a of attempts) {
    const i = idx.get(dayOf(a.at));
    if (i === undefined) continue;
    out[i].total++;
    if (a.correct) out[i].correct++;
  }
  return out;
}
