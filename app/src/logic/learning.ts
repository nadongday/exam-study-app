import type { Attempt, LearningState, Question } from '../types';
import { addDays, dayOf, daysBetween, ymd } from './dates';

// ===== 1. 틀린 횟수 → 학습 상태 =====
// 사용자 결정(2026-12-10): 확신도 선택을 없애고, 틀린 횟수로만 아는/모르는 정도를 구분한다.

export function levelOf(wrongCount: number): LearningState {
  if (wrongCount <= 0) return 'known';
  if (wrongCount === 1) return 'wrong-1';
  if (wrongCount === 2) return 'wrong-2';
  return 'wrong-3plus';
}

export const STATE_LABEL: Record<LearningState, string> = {
  known: '틀린 적 없음',
  'wrong-1': '1회 틀림',
  'wrong-2': '2회 틀림',
  'wrong-3plus': '3회 이상 틀림',
};

// ===== 2. 간격 반복 규칙 =====
// 이 상수만 바꾸면 규칙이 바뀌고, 과거 기록으로 다시 계산된다.
export const SRS_RULES = {
  wrong: 1, // 오답: 다음 날
  wrongMany: 0, // 3회 이상 틀린 문제를 또 틀림: 당일 다시
  firstCorrect: 7, // 처음 풀어 정답: 7일 후
  ladder: [1, 3, 7, 14, 30, 60, 120], // 정답을 이어갈 때마다 간격 확대
  masteredInterval: 14, // 이 간격 이상 + 연속 3회 정답이면 '숙지 확인'
};

export function nextLadder(prev: number): number {
  for (const step of SRS_RULES.ladder) if (step > prev) return step;
  return SRS_RULES.ladder[SRS_RULES.ladder.length - 1];
}

/** 한 번의 풀이 결과로 다음 복습 간격(일)을 정한다. wrongBefore = 이 풀이 전까지 틀린 횟수 */
export function nextInterval(correct: boolean, prevInterval: number | null, wrongBefore = 0): number {
  if (!correct) return wrongBefore + 1 >= 3 ? SRS_RULES.wrongMany : SRS_RULES.wrong;
  if (prevInterval === null) return SRS_RULES.firstCorrect;
  return nextLadder(prevInterval);
}

// ===== 3. 문제별 학습 이력 요약 (풀이 이력에서 언제든 다시 계산) =====

export interface QuestionProgress {
  questionId: string;
  total: number;
  correct: number;
  wrong: number;
  consecCorrect: number;
  consecWrong: number;
  firstCorrect: boolean;
  lastCorrect: boolean;
  lastAt: string;
  /** 틀린 횟수로 정한 현재 상태 */
  level: LearningState;
  avgTimeMs: number;
  interval: number;
  due: string;
  stage: number;
  everWrong: boolean;
  mastered: boolean;
  lastWrongAt?: string;
}

export function progressFor(questionId: string, attempts: Attempt[]): QuestionProgress | undefined {
  const list = attempts.filter((a) => a.questionId === questionId).sort((a, b) => a.at.localeCompare(b.at));
  if (list.length === 0) return undefined;
  return summarize(questionId, list);
}

/** 정렬된 같은 문제의 풀이 목록으로 요약을 만든다. */
export function summarize(questionId: string, list: Attempt[]): QuestionProgress {
  let interval: number | null = null;
  let due = '';
  let consecCorrect = 0;
  let consecWrong = 0;
  let correct = 0;
  let timeSum = 0;
  let stage = 0;
  let lastWrongAt: string | undefined;
  let wrongSoFar = 0;
  for (const a of list) {
    const next = nextInterval(a.correct, interval, wrongSoFar);
    interval = next;
    due = addDays(dayOf(a.at), next);
    if (a.correct) {
      correct++;
      consecCorrect++;
      consecWrong = 0;
      stage = Math.min(stage + 1, SRS_RULES.ladder.length);
    } else {
      consecWrong++;
      consecCorrect = 0;
      stage = 0;
      lastWrongAt = a.at;
      wrongSoFar++;
    }
    timeSum += a.timeMs;
  }
  const last = list[list.length - 1];
  const finalInterval = interval ?? 0;
  return {
    questionId,
    total: list.length,
    correct,
    wrong: list.length - correct,
    consecCorrect,
    consecWrong,
    firstCorrect: list[0].correct,
    lastCorrect: last.correct,
    lastAt: last.at,
    level: levelOf(wrongSoFar),
    avgTimeMs: timeSum / list.length,
    interval: finalInterval,
    due,
    stage,
    everWrong: list.some((a) => !a.correct),
    mastered: finalInterval >= SRS_RULES.masteredInterval && consecCorrect >= 3,
    lastWrongAt,
  };
}

export function progressMap(attempts: Attempt[]): Map<string, QuestionProgress> {
  const groups = new Map<string, Attempt[]>();
  for (const a of attempts) {
    const g = groups.get(a.questionId);
    if (g) g.push(a);
    else groups.set(a.questionId, [a]);
  }
  const out = new Map<string, QuestionProgress>();
  for (const [qid, list] of groups) {
    list.sort((a, b) => a.at.localeCompare(b.at));
    out.set(qid, summarize(qid, list));
  }
  return out;
}

// ===== 4. 오늘의 복습 =====

export function subjectAccuracy(
  attempts: Attempt[],
  questions: Map<string, Question>,
): Map<string, { correct: number; total: number }> {
  const m = new Map<string, { correct: number; total: number }>();
  for (const a of attempts) {
    const q = questions.get(a.questionId);
    if (!q) continue;
    const k = q.subjectName;
    const v = m.get(k) ?? { correct: 0, total: 0 };
    v.total++;
    if (a.correct) v.correct++;
    m.set(k, v);
  }
  return m;
}

/** 복습 우선순위 점수. 클수록 먼저. */
export function priorityScore(
  p: QuestionProgress,
  today: string,
  subjectWeakness: number, // 0~1, 과목 오답률
): number {
  const overdue = Math.max(0, daysBetween(p.due, today));
  const wrongRate = p.total ? p.wrong / p.total : 0;
  return (
    overdue * 1 +
    p.wrong * 1 +
    p.consecWrong * 2 +
    wrongRate * 3 +
    (p.wrong >= 3 ? 3 : p.wrong === 2 ? 1.5 : 0) +
    (p.lastCorrect ? 0 : 2) +
    subjectWeakness * 2
  );
}

export function dueReviews(
  progress: Map<string, QuestionProgress>,
  questions: Map<string, Question>,
  attempts: Attempt[],
  today: string = ymd(),
): string[] {
  const subj = subjectAccuracy(attempts, questions);
  const due: { id: string; score: number }[] = [];
  for (const p of progress.values()) {
    const q = questions.get(p.questionId);
    if (!q) continue; // 문제 DB에 없는 문제(삭제·미검증)는 건너뜀. 기록은 유지됨.
    if (p.due > today) continue;
    const s = subj.get(q.subjectName);
    const weak = s && s.total ? 1 - s.correct / s.total : 0;
    due.push({ id: p.questionId, score: priorityScore(p, today, weak) });
  }
  due.sort((a, b) => b.score - a.score);
  return due.map((d) => d.id);
}

/**
 * 정답 확인 뒤 답을 고친다(예: 찍어서 맞힌 문제를 오답으로).
 * 같은 풀이 기록 하나를 고치는 것이므로 풀이 횟수는 늘지 않는다.
 * 다음 복습일은 이 풀이 이전 기록만으로 다시 계산한다.
 */
export function revisedAttempt(attempt: Attempt, answer: number, newSelected: number, history: Attempt[], now = new Date().toISOString()): Attempt {
  const before = history.filter((a) => a.id !== attempt.id && a.at < attempt.at);
  const p = progressFor(attempt.questionId, before);
  const correct = newSelected === answer;
  const interval = nextInterval(correct, p ? p.interval : null, p ? p.wrong : 0);
  return {
    ...attempt,
    selected: newSelected,
    correct,
    nextDue: addDays(dayOf(attempt.at), interval),
    errorReason: correct ? undefined : attempt.errorReason,
    revisedAt: now,
  };
}

/** 하루 목표 문제 수의 허용 범위 */
export const DAILY_GOAL_MIN = 5;
export const DAILY_GOAL_MAX = 300;

/**
 * 입력 칸에 적은 하루 목표를 저장할 값으로 바꾼다.
 * 입력하는 도중에는 고치지 않고, 입력을 마쳤을 때(칸을 벗어나거나 완료) 한 번만 범위에 맞춘다.
 * 숫자가 아니거나 비어 있으면 null → 원래 값을 그대로 둔다.
 */
export function clampDailyGoal(raw: string): number | null {
  const n = Number.parseInt(raw.replace(/[^0-9]/g, ''), 10);
  if (!Number.isFinite(n)) return null;
  return Math.min(DAILY_GOAL_MAX, Math.max(DAILY_GOAL_MIN, n));
}

/** 오늘 학습: 복습 대상 우선, 부족하면 안 푼 문제로 채움 */
export function todayPlan(
  progress: Map<string, QuestionProgress>,
  questions: Map<string, Question>,
  attempts: Attempt[],
  dailyGoal: number,
  today: string = ymd(),
): { review: string[]; fresh: string[] } {
  const review = dueReviews(progress, questions, attempts, today).slice(0, dailyGoal);
  const remain = Math.max(0, dailyGoal - review.length);
  const fresh = [...questions.values()]
    .filter((q) => !progress.has(q.id))
    .sort((a, b) => b.year - a.year || b.round - a.round || a.number - b.number)
    .slice(0, remain)
    .map((q) => q.id);
  return { review, fresh };
}
