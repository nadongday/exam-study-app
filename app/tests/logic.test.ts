import { describe, expect, it, beforeEach } from 'vitest';
import { createElement } from 'react';
import { renderToString } from 'react-dom/server';
import { clampDailyGoal, revisedAttempt, dueReviews, levelOf, nextInterval, progressMap, summarize, todayPlan } from '../src/logic/learning';
import { addDays } from '../src/logic/dates';
import { bySubject, overview } from '../src/logic/stats';
import { scoreMock } from '../src/logic/mock';
import { checkPack, importPack } from '../src/logic/pack';
import { makeBackup, mergeBackup, previewMerge } from '../src/logic/backup';
import { QuestionDB, StudyDB, uuid } from '../src/db/db';
import { BSE } from '../src/exams/bse';
import { ChoiceList } from '../src/components/QuestionView';
import { splitMath } from '../src/components/Rich';
import type { Attempt, Question, QuestionPack } from '../src/types';

const DAY = '2026-12-01';

function q(n: number, subjectNo = 1, extra: Partial<Question> = {}): Question {
  return {
    id: `bse-2026-1-${String(n).padStart(3, '0')}`,
    examId: 'bse',
    year: 2026,
    round: 1,
    sessionKey: '2026-1',
    subjectNo,
    subjectName: BSE.schemes[0].subjects[subjectNo - 1].name,
    number: n,
    stem: `문제 ${n}`,
    choices: ['가', '나', '다', '라'],
    answer: 2,
    type: 'theory',
    source: { file: 'x.pdf', pdfPage: 1 },
    verify: 'verified',
    dataVersion: 1,
    ...extra,
  };
}

function att(questionId: string, day: string, correct: boolean, mode: Attempt['mode'] = 'practice'): Attempt {
  return {
    id: uuid(),
    questionId,
    sessionId: 's',
    at: `${day}T10:00:00`,
    selected: correct ? 2 : 1,
    correct,
    timeMs: 30000,
    mode,
    isReview: false,
    reviewStage: 0,
    dataVersion: 1,
  };
}

describe('틀린 횟수로 구분하는 학습 상태', () => {
  it('틀린 횟수 0·1·2·3회 이상으로 구분한다', () => {
    expect(levelOf(0)).toBe('known');
    expect(levelOf(1)).toBe('wrong-1');
    expect(levelOf(2)).toBe('wrong-2');
    expect(levelOf(3)).toBe('wrong-3plus');
    expect(levelOf(7)).toBe('wrong-3plus');
  });
  it('나중에 맞혀도 틀린 횟수는 줄지 않는다', () => {
    const id = 'z';
    const list = [att(id, DAY, false), att(id, addDays(DAY, 1), true), att(id, addDays(DAY, 4), false), att(id, addDays(DAY, 5), true)];
    expect(summarize(id, list).level).toBe('wrong-2');
    expect(summarize(id, [att(id, DAY, true)]).level).toBe('known');
  });
  it('옛 기록에 확신도 값이 남아 있어도 결과에 영향이 없다', () => {
    const id = 'old';
    const legacy = { ...att(id, DAY, false), confidence: 'sure' as const };
    expect(summarize(id, [legacy]).due).toBe(addDays(DAY, 1));
  });
});

describe('복습 예정일 (간격 반복)', () => {
  it('규칙: 오답 다음 날, 3회째 이상 오답은 당일, 처음 정답 7일', () => {
    expect(nextInterval(false, null, 0)).toBe(1);
    expect(nextInterval(false, 1, 1)).toBe(1);
    expect(nextInterval(false, 1, 2)).toBe(0);
    expect(nextInterval(true, null)).toBe(7);
    expect(nextInterval(true, 1, 1)).toBe(3);
  });
  it('반복 성공 시 7 → 14 → 30일로 늘고, 다시 틀리면 처음으로 돌아간다', () => {
    const id = 'x';
    const list = [att(id, DAY, true), att(id, addDays(DAY, 7), true), att(id, addDays(DAY, 21), true)];
    const p = summarize(id, list);
    expect(p.interval).toBe(30);
    expect(p.due).toBe(addDays(DAY, 51));
    const p2 = summarize(id, [...list, att(id, addDays(DAY, 51), false)]);
    expect(p2.interval).toBe(1);
    expect(p2.stage).toBe(0);
    expect(p2.consecWrong).toBe(1);
  });
  it('틀린 뒤 다시 맞히면 1 → 3 → 7일로 간격이 늘어난다', () => {
    const id = 'y';
    const p = summarize(id, [att(id, DAY, false), att(id, addDays(DAY, 1), true)]);
    expect(p.interval).toBe(3);
    const p2 = summarize(id, [att(id, DAY, false), att(id, addDays(DAY, 1), true), att(id, addDays(DAY, 4), true)]);
    expect(p2.interval).toBe(7);
  });
  it('많이 틀린 문제가 복습 우선순위 맨 앞에 온다', () => {
    const a = q(1), b = q(2), c = q(3);
    const qs = new Map([a, b, c].map((x) => [x.id, x]));
    const attempts = [
      att(a.id, DAY, false),
      att(b.id, addDays(DAY, -4), false), att(b.id, addDays(DAY, -3), false), att(b.id, DAY, false),
      att(c.id, addDays(DAY, -8), true),
    ];
    const order = dueReviews(progressMap(attempts), qs, attempts, addDays(DAY, 1));
    expect(order[0]).toBe(b.id);
    expect(order).toHaveLength(3);
  });
  it('오늘 학습은 복습 대상을 먼저, 남는 자리를 새 문제로 채운다', () => {
    const qs = new Map([1, 2, 3, 4, 5].map((n) => [q(n).id, q(n)]));
    const attempts = [att(q(1).id, DAY, false)];
    const plan = todayPlan(progressMap(attempts), qs, attempts, 3, addDays(DAY, 1));
    expect(plan.review).toEqual([q(1).id]);
    expect(plan.fresh).toEqual([q(2).id, q(3).id]);
  });
});

describe('정답 확인 뒤 답 고치기', () => {
  it('찍어서 맞힌 문제를 오답으로 고치면 오답·다음 날 복습이 되고 풀이 횟수는 그대로다', () => {
    const first = att('x', DAY, true); // 정답 2번을 골라 맞힘
    const fixed = revisedAttempt(first, 2, 1, [first], '2026-12-01T10:05:00');
    expect(fixed.id).toBe(first.id);
    expect(fixed.correct).toBe(false);
    expect(fixed.selected).toBe(1);
    expect(fixed.nextDue).toBe(addDays(DAY, 1));
    expect(fixed.revisedAt).toBe('2026-12-01T10:05:00');
    const p = progressMap([fixed]).get('x')!;
    expect(p.total).toBe(1);
    expect(p.wrong).toBe(1);
    expect(p.level).toBe('wrong-1');
  });
  it('다음 복습일은 그 풀이 이전 기록만으로 다시 계산한다', () => {
    const w1 = att('y', DAY, false);
    const w2 = att('y', addDays(DAY, 1), false);
    const now = att('y', addDays(DAY, 2), true);
    // 이미 2번 틀린 문제를 이번에 고쳐서 오답 처리 → 3회째 오답이므로 당일 다시
    const fixed = revisedAttempt(now, 2, 3, [w1, w2, now]);
    expect(fixed.nextDue).toBe(addDays(DAY, 2));
    // 오답을 정답으로 고치면 틀린 이유는 지운다
    const back = revisedAttempt({ ...fixed, errorReason: 'calc' }, 2, 2, [w1, w2, fixed]);
    expect(back.correct).toBe(true);
    expect(back.errorReason).toBeUndefined();
  });
});

describe('하루 목표 입력', () => {
  it('입력을 마치면 5~300 범위로 맞추고, 비었거나 숫자가 아니면 원래 값을 둔다', () => {
    expect(clampDailyGoal('100')).toBe(100);
    expect(clampDailyGoal('3')).toBe(5);
    expect(clampDailyGoal('999')).toBe(300);
    expect(clampDailyGoal('')).toBeNull();
    expect(clampDailyGoal('abc')).toBeNull();
    expect(clampDailyGoal(' 60 ')).toBe(60);
  });
});

describe('통계', () => {
  it('미풀이 문제는 오답으로 세지 않고, 최초 풀이와 반복 풀이를 구분한다', () => {
    const qs = [q(1, 1), q(2, 1), q(3, 2)];
    const attempts = [att(qs[0].id, DAY, false), att(qs[0].id, addDays(DAY, 1), true), att(qs[2].id, DAY, true)];
    const ov = overview(qs, attempts, progressMap(attempts), addDays(DAY, 1));
    expect(ov.solvedUnique).toBe(2);
    expect(ov.unsolved).toBe(1);
    expect(ov.firstTry).toEqual({ correct: 1, total: 2 });
    expect(ov.repeat).toEqual({ correct: 1, total: 1 });
    expect(ov.cumulative).toEqual({ correct: 2, total: 3 });
  });
  it('과목별 정답률을 계산하고 모의고사 기록은 일반 통계에서 뺀다', () => {
    const qs = [q(1, 1), q(2, 2)];
    const attempts = [att(qs[0].id, DAY, true), att(qs[1].id, DAY, false), att(qs[1].id, DAY, true, 'mock')];
    const s = bySubject(qs, attempts);
    expect(s.find((x) => x.subject === qs[0].subjectName)!.accuracy).toEqual({ correct: 1, total: 1 });
    expect(s.find((x) => x.subject === qs[1].subjectName)!.accuracy).toEqual({ correct: 0, total: 1 });
  });
});

describe('모의고사 채점', () => {
  const scheme = BSE.schemes[0];
  const qs = [1, 2, 3, 4].flatMap((s) => Array.from({ length: 5 }, (_, i) => q(s * 100 + i, s)));
  it('과목 40점 미만이면 과락, 평균 60점 이상이면 합격', () => {
    const answers: Record<string, number> = {};
    for (const x of qs) answers[x.id] = x.subjectNo === 1 ? (x.number % 100 < 1 ? 2 : 1) : 2; // 1과목 1/5 = 20점
    const r = scoreMock(qs, answers, scheme);
    expect(r.subjects[0].score).toBe(20);
    expect(r.subjects[0].fail).toBe(true);
    expect(r.passed).toBe(false);
    const all: Record<string, number> = Object.fromEntries(qs.map((x) => [x.id, 2]));
    expect(scoreMock(qs, all, scheme)).toMatchObject({ average: 100, passed: true });
  });
  it('미응답은 오답으로 채점한다', () => {
    const r = scoreMock(qs, {}, scheme);
    expect(r.average).toBe(0);
    expect(r.passed).toBe(false);
  });
});

describe('정답 확인 전 비노출', () => {
  it('reveal=false 이면 정답 표시가 화면에 그려지지 않는다', () => {
    const html = renderToString(createElement(ChoiceList, { q: q(1), selected: 1, reveal: false }));
    expect(html).not.toContain('correct');
    expect(html).not.toContain('wrong');
    const shown = renderToString(createElement(ChoiceList, { q: q(1), selected: 1, reveal: true }));
    expect(shown).toContain('correct');
    expect(shown).toContain('wrong');
  });
  it('수식 구간을 나눈다', () => {
    expect(splitMath('값 $R.T = K\\frac{V}{A}$ 이다')).toEqual([
      { kind: 'text', value: '값 ' },
      { kind: 'inline', value: 'R.T = K\\frac{V}{A}' },
      { kind: 'text', value: ' 이다' },
    ]);
  });
});

describe('문제 팩과 학습 기록 보존', () => {
  let qdb: QuestionDB;
  let sdb: StudyDB;
  beforeEach(() => {
    qdb = new QuestionDB(`q-${uuid()}`);
    sdb = new StudyDB(`s-${uuid()}`);
  });
  const pack = (qs: Question[]): QuestionPack => ({
    format: 'exam-question-pack',
    formatVersion: 1,
    examId: 'bse',
    createdAt: DAY,
    sessions: [{ key: '2026-1', examId: 'bse', year: 2026, round: 1, label: '2026년 1회', schemeId: 'bse-2026', questionCount: qs.length }],
    questions: qs,
  });
  it('검토 필요 문제는 불러오지 않는다', async () => {
    const r = await importPack(qdb, pack([q(1), q(2, 1, { verify: 'review' })]));
    expect(r).toMatchObject({ added: 1, skippedReview: 1 });
    expect(await qdb.questions.count()).toBe(1);
  });
  it('형식이 잘못된 팩은 거부한다', () => {
    const bad = pack([q(1, 1, { answer: 5 as never })]);
    expect(checkPack(bad).ok).toBe(false);
  });
  it('문제를 수정해 다시 불러와도 학습 기록은 그대로다', async () => {
    await importPack(qdb, pack([q(1)]));
    await sdb.attempts.add(att(q(1).id, DAY, false));
    const r = await importPack(qdb, pack([q(1, 1, { stem: '고친 지문', dataVersion: 2 })]));
    expect(r.updated).toBe(1);
    expect((await qdb.questions.get(q(1).id))!.stem).toBe('고친 지문');
    expect(await sdb.attempts.count()).toBe(1);
  });
  it('백업을 두 번 합쳐도 같은 기록은 한 번만 들어간다', async () => {
    await sdb.attempts.bulkAdd([att('a', DAY, true), att('b', DAY, false)]);
    const backup = await makeBackup(sdb, 'PC');
    const other = new StudyDB(`s-${uuid()}`);
    await other.attempts.add(att('c', DAY, true));
    expect((await previewMerge(other, backup)).newAttempts).toBe(2);
    await mergeBackup(other, backup);
    await mergeBackup(other, backup);
    expect(await other.attempts.count()).toBe(3);
    expect((await previewMerge(other, backup)).dupAttempts).toBe(2);
  });

  it('다른 기기에서 나중에 답을 고친 기록은 합칠 때 고친 쪽으로 맞춰진다', async () => {
    const a = att('a', DAY, true);
    await sdb.attempts.add(a);
    const other = new StudyDB(`s-${uuid()}`);
    await other.attempts.add(a);
    await sdb.attempts.put(revisedAttempt(a, 2, 1, [a], '2026-12-01T11:00:00'));
    await mergeBackup(other, await makeBackup(sdb, 'PC'));
    expect((await other.attempts.get(a.id))!.correct).toBe(false);
    expect(await other.attempts.count()).toBe(1);
    // 고치기 전 백업을 나중에 합쳐도 고친 기록이 되돌아가지 않는다
    const old = new StudyDB(`s-${uuid()}`);
    await old.attempts.add(a);
    await mergeBackup(other, await makeBackup(old, '폰'));
    expect((await other.attempts.get(a.id))!.correct).toBe(false);
  });
});
