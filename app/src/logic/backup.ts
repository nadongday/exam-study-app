import type { StudyDB } from '../db/db';
import type { Attempt, Bookmark, IssueReport, MockExam, Note, Settings, StudySession } from '../types';

export interface BackupFile {
  format: 'exam-study-backup';
  formatVersion: 1;
  createdAt: string;
  device: string;
  data: {
    attempts: Attempt[];
    studySessions: StudySession[];
    notes: Note[];
    bookmarks: Bookmark[];
    issueReports: IssueReport[];
    mockExams: MockExam[];
    settings: Settings[];
  };
}

export async function makeBackup(db: StudyDB, device: string): Promise<BackupFile> {
  return {
    format: 'exam-study-backup',
    formatVersion: 1,
    createdAt: new Date().toISOString(),
    device,
    data: {
      attempts: await db.attempts.toArray(),
      studySessions: await db.studySessions.toArray(),
      notes: await db.notes.toArray(),
      bookmarks: await db.bookmarks.toArray(),
      issueReports: await db.issueReports.toArray(),
      mockExams: await db.mockExams.toArray(),
      settings: await db.settings.toArray(),
    },
  };
}

export interface MergePreview {
  newAttempts: number;
  dupAttempts: number;
  newSessions: number;
  notes: number;
  bookmarks: number;
  issues: number;
  mocks: number;
}

function checkBackup(raw: unknown): BackupFile {
  const b = raw as BackupFile;
  if (!b || b.format !== 'exam-study-backup') throw new Error('백업 파일이 아닙니다.');
  if (b.formatVersion !== 1) throw new Error(`지원하지 않는 백업 버전: ${b.formatVersion}`);
  if (!b.data || !Array.isArray(b.data.attempts)) throw new Error('백업 내용이 손상되었습니다.');
  return b;
}

export async function previewMerge(db: StudyDB, raw: unknown): Promise<MergePreview> {
  const b = checkBackup(raw);
  const have = new Set(await db.attempts.toCollection().primaryKeys());
  const newAttempts = b.data.attempts.filter((a) => !have.has(a.id)).length;
  const haveS = new Set(await db.studySessions.toCollection().primaryKeys());
  return {
    newAttempts,
    dupAttempts: b.data.attempts.length - newAttempts,
    newSessions: b.data.studySessions.filter((s) => !haveS.has(s.id)).length,
    notes: b.data.notes.length,
    bookmarks: b.data.bookmarks.length,
    issues: b.data.issueReports.length,
    mocks: b.data.mockExams.length,
  };
}

/**
 * 백업 합치기. 기존 기록은 지우지 않는다.
 * - 풀이 이력: 같은 ID는 한 번만 (중복 방지). 단, 답을 나중에 고친 기록(revisedAt)은 고친 쪽으로
 * - 학습 세션·모의고사: 더 최근에 갱신된 쪽
 * - 메모: 더 최근에 수정된 쪽
 * - 설정: 현재 기기 설정 유지
 */
export async function mergeBackup(db: StudyDB, raw: unknown) {
  const b = checkBackup(raw);
  await db.transaction(
    'rw',
    [db.attempts, db.studySessions, db.notes, db.bookmarks, db.issueReports, db.mockExams],
    async () => {
      const have = new Set(await db.attempts.toCollection().primaryKeys());
      await db.attempts.bulkAdd(b.data.attempts.filter((a) => !have.has(a.id)));
      // 같은 풀이를 다른 기기에서 나중에 고쳤으면(답 수정) 고친 쪽으로 맞춘다
      for (const a of b.data.attempts) {
        if (!have.has(a.id) || !a.revisedAt) continue;
        const old = await db.attempts.get(a.id);
        if (old && (old.revisedAt ?? '') < a.revisedAt) await db.attempts.put(a);
      }
      for (const s of b.data.studySessions) {
        const old = await db.studySessions.get(s.id);
        if (!old || old.updatedAt < s.updatedAt) await db.studySessions.put(s);
      }
      for (const n of b.data.notes) {
        const old = await db.notes.get(n.questionId);
        if (!old || old.updatedAt < n.updatedAt) await db.notes.put(n);
      }
      for (const bm of b.data.bookmarks) if (!(await db.bookmarks.get(bm.questionId))) await db.bookmarks.put(bm);
      for (const r of b.data.issueReports) {
        const old = await db.issueReports.get(r.id);
        if (!old || (old.status === 'open' && r.status === 'done')) await db.issueReports.put(r);
      }
      for (const m of b.data.mockExams) {
        const old = await db.mockExams.get(m.id);
        if (!old || old.updatedAt < m.updatedAt) await db.mockExams.put(m);
      }
    },
  );
}
