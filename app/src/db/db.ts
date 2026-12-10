import Dexie, { type Table } from 'dexie';
import type {
  Attempt,
  Bookmark,
  IssueReport,
  MockExam,
  Note,
  Question,
  SessionInfo,
  Settings,
  StudySession,
} from '../types';

// 문제 DB: 교재에서 온 내용. 문제 팩을 불러올 때만 바뀐다.
export class QuestionDB extends Dexie {
  questions!: Table<Question, string>;
  sessions!: Table<SessionInfo, string>;
  constructor(name = 'exam-questions') {
    super(name);
    this.version(1).stores({
      questions: 'id, sessionKey, subjectNo, year, verify, type',
      sessions: 'key, year',
    });
  }
}

// 학습 DB: 내가 푼 기록. 문제 DB와 완전히 분리되어 문제를 고쳐도 지워지지 않는다.
export class StudyDB extends Dexie {
  attempts!: Table<Attempt, string>;
  studySessions!: Table<StudySession, string>;
  notes!: Table<Note, string>;
  bookmarks!: Table<Bookmark, string>;
  issueReports!: Table<IssueReport, string>;
  mockExams!: Table<MockExam, string>;
  settings!: Table<Settings, string>;
  constructor(name = 'exam-study') {
    super(name);
    this.version(1).stores({
      attempts: 'id, questionId, sessionId, at, mode',
      studySessions: 'id, updatedAt, finishedAt',
      notes: 'questionId',
      bookmarks: 'questionId',
      issueReports: 'id, questionId, status',
      mockExams: 'id, updatedAt, submittedAt',
      settings: 'key',
    });
  }
}

export const qdb = new QuestionDB();
export const sdb = new StudyDB();

export function uuid(): string {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) return crypto.randomUUID();
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    return (c === 'x' ? r : (r & 0x3) | 0x8).toString(16);
  });
}
