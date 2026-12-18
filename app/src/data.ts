import { useLiveQuery } from 'dexie-react-hooks';
import { useMemo } from 'react';
import { qdb, sdb, uuid } from './db/db';
import { progressMap, progressFor } from './logic/learning';
import { nextInterval, revisedAttempt } from './logic/learning';
import { addDays, dayOf } from './logic/dates';
import { DEFAULT_SETTINGS, type Attempt, type Question, type Settings, type StudyMode, type StudySession } from './types';

export function useSettings(): Settings {
  const s = useLiveQuery(() => sdb.settings.get('main'), []);
  return { ...DEFAULT_SETTINGS, ...(s ?? {}) };
}

export async function saveSettings(patch: Partial<Settings>) {
  const cur = (await sdb.settings.get('main')) ?? DEFAULT_SETTINGS;
  await sdb.settings.put({ ...cur, ...patch, key: 'main' });
}

export function useAll() {
  const questions = useLiveQuery(() => qdb.questions.toArray(), []);
  const sessions = useLiveQuery(() => qdb.sessions.toArray(), []);
  const attempts = useLiveQuery(() => sdb.attempts.toArray(), []);
  const qmap = useMemo(() => new Map((questions ?? []).map((q) => [q.id, q])), [questions]);
  const progress = useMemo(() => progressMap(attempts ?? []), [attempts]);
  const loading = questions === undefined || sessions === undefined || attempts === undefined;
  return {
    loading,
    questions: questions ?? [],
    sessions: (sessions ?? []).sort((a, b) => b.year - a.year || b.round - a.round),
    attempts: attempts ?? [],
    qmap,
    progress,
  };
}

export async function startSession(mode: StudyMode, title: string, questionIds: string[]): Promise<string> {
  const now = new Date().toISOString();
  const s: StudySession = { id: uuid(), mode, title, questionIds, index: 0, startedAt: now, updatedAt: now };
  await sdb.studySessions.put(s);
  return s.id;
}

/** 풀이 한 건을 기록한다. 기존 기록은 절대 지우지 않고 쌓기만 한다. */
export async function recordAttempt(args: {
  question: Question;
  sessionId: string;
  selected: number | null;
  timeMs: number;
  mode: StudyMode;
}): Promise<Attempt> {
  const prev = await sdb.attempts.where('questionId').equals(args.question.id).toArray();
  const p = progressFor(args.question.id, prev);
  const correct = args.selected === args.question.answer;
  const at = new Date().toISOString();
  const interval = nextInterval(correct, p ? p.interval : null, p ? p.wrong : 0);
  const a: Attempt = {
    id: uuid(),
    questionId: args.question.id,
    sessionId: args.sessionId,
    at,
    selected: args.selected,
    correct,
    timeMs: Math.round(args.timeMs),
    mode: args.mode,
    isReview: !!p,
    reviewStage: p?.stage ?? 0,
    nextDue: addDays(dayOf(at), interval),
    dataVersion: args.question.dataVersion,
  };
  await sdb.attempts.add(a);
  return a;
}

/** 정답 확인 뒤 답을 고친다. 같은 풀이 기록을 고쳐 쓰므로 풀이 횟수는 그대로다. */
export async function reviseAttempt(question: Question, attempt: Attempt, newSelected: number): Promise<Attempt> {
  const history = await sdb.attempts.where('questionId').equals(question.id).toArray();
  const a = revisedAttempt(attempt, question.answer, newSelected, history);
  await sdb.attempts.put(a);
  return a;
}
