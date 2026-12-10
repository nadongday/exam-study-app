import type { Question, QuestionPack } from '../types';
import type { QuestionDB } from '../db/db';

export interface PackCheck {
  ok: boolean;
  errors: string[];
  verified: Question[];
  skippedReview: Question[];
}

/** 문제 팩 형식 검사. 검증되지 않은 문제는 학습 DB에 넣지 않는다(요구사항 03-2-11). */
export function checkPack(raw: unknown): PackCheck {
  const errors: string[] = [];
  const pack = raw as QuestionPack;
  if (!pack || pack.format !== 'exam-question-pack') errors.push('문제 팩 파일이 아닙니다.');
  if (pack && pack.formatVersion !== 1) errors.push(`지원하지 않는 팩 형식 버전: ${pack?.formatVersion}`);
  const questions = Array.isArray(pack?.questions) ? pack.questions : [];
  if (!questions.length) errors.push('문제가 없습니다.');
  const ids = new Set<string>();
  const verified: Question[] = [];
  const skippedReview: Question[] = [];
  for (const q of questions) {
    const where = q?.id ?? '(ID 없음)';
    const problems: string[] = [];
    if (!q.id || typeof q.id !== 'string') problems.push('ID 없음');
    if (ids.has(q.id)) problems.push('ID 중복');
    ids.add(q.id);
    if (!Array.isArray(q.choices) || q.choices.length !== 4 || q.choices.some((c) => typeof c !== 'string' || !c.trim()))
      problems.push('선택지가 4개가 아님');
    if (![1, 2, 3, 4].includes(q.answer)) problems.push('정답이 1~4가 아님');
    if (!q.stem?.trim()) problems.push('지문 없음');
    if (!q.sessionKey || !q.year || !q.round) problems.push('회차 정보 없음');
    if (!q.subjectName) problems.push('과목 없음');
    if (problems.length) {
      errors.push(`${where}: ${problems.join(', ')}`);
      continue;
    }
    if (q.verify === 'verified') verified.push(q);
    else skippedReview.push(q);
  }
  return { ok: errors.length === 0, errors, verified, skippedReview };
}

/** 문제 DB에 불러오기. 같은 ID는 덮어쓰고(수정본), 학습 기록은 건드리지 않는다. */
export async function importPack(db: QuestionDB, pack: QuestionPack) {
  const check = checkPack(pack);
  if (!check.ok) throw new Error(check.errors.slice(0, 5).join('\n'));
  const existing = await db.questions.bulkGet(check.verified.map((q) => q.id));
  let added = 0;
  let updated = 0;
  let unchanged = 0;
  existing.forEach((old, i) => {
    const q = check.verified[i];
    if (!old) added++;
    else if ((old.dataVersion ?? 0) < (q.dataVersion ?? 0)) updated++;
    else unchanged++;
  });
  await db.transaction('rw', db.questions, db.sessions, async () => {
    // 같은 ID라도 데이터 버전이 낮은 팩으로는 덮어쓰지 않는다
    const toWrite = check.verified.filter((q, i) => !existing[i] || (existing[i]!.dataVersion ?? 0) <= (q.dataVersion ?? 0));
    await db.questions.bulkPut(toWrite);
    await db.sessions.bulkPut(pack.sessions);
  });
  return { added, updated, unchanged, skippedReview: check.skippedReview.length };
}
