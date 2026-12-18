// ===== 문제 데이터 (교재에서 온 내용, 문제 DB) =====

export type QuestionType = 'theory' | 'calc' | 'law' | 'figure';
export type VerifyStatus = 'verified' | 'review';

export interface Figure {
  id: string;
  /** data:image/... URL */
  src: string;
  caption?: string;
  /** 형광펜·필기 때문에 그림에 정답이 보일 위험 */
  answerLeak?: boolean;
}

export interface Question {
  /** 절대 바뀌지 않는 ID. 예: bse-2026-1-021 */
  id: string;
  examId: string;
  year: number;
  round: number;
  /** 회차 키. 예: 2026-1 */
  sessionKey: string;
  subjectNo: number;
  subjectName: string;
  unit?: string;
  concepts?: string[];
  /** 원본 문제 번호 */
  number: number;
  /** 지문. 수식은 $...$ 또는 $$...$$ (KaTeX) */
  stem: string;
  choices: [string, string, string, string];
  /** 정답 번호 1~4 */
  answer: 1 | 2 | 3 | 4;
  /** 원본 해설 */
  explanation?: string;
  /** AI가 추가로 작성한 해설 (원본과 구분) */
  aiExplanation?: string;
  type: QuestionType;
  figures?: Figure[];
  /** 선택지 순서를 섞어도 되는가 */
  shuffleable?: boolean;
  /** 법규 문제: 출제 당시 기준과 현행 기준 차이 메모 */
  lawNote?: string;
  source: { file: string; pdfPage: number; bookPage?: number };
  verify: VerifyStatus;
  /** 문제 데이터 수정 시 증가 */
  dataVersion: number;
}

export interface SessionInfo {
  key: string; // 2026-1
  examId: string;
  year: number;
  round: number;
  label: string; // 2026년 1회 (CBT 복원)
  schemeId: string;
  questionCount: number;
  note?: string;
}

export interface QuestionPack {
  format: 'exam-question-pack';
  formatVersion: 1;
  examId: string;
  createdAt: string;
  sessions: SessionInfo[];
  questions: Question[];
}

// ===== 학습 데이터 (내 기록, 학습 DB) =====

/** 예전 버전에서 고르던 확신도. 지금은 쓰지 않지만 옛 기록·백업을 그대로 읽기 위해 남겨 둔다. */
export type Confidence = 'sure' | 'unsure' | 'guess';
/** study = 공부모드(문제→답 보기). 풀이 기록을 남기지 않는다 */
export type StudyMode = 'practice' | 'hidden-choices' | 'review' | 'mock' | 'study';

/** 틀린 횟수로 구분하는 학습 상태 */
export type LearningState =
  | 'known' // 틀린 적 없음
  | 'wrong-1' // 1회 틀림
  | 'wrong-2' // 2회 틀림
  | 'wrong-3plus'; // 3회 이상 틀림

export type ErrorReason =
  | 'concept'
  | 'formula'
  | 'calc'
  | 'unit'
  | 'misread'
  | 'choice-confusion'
  | 'law'
  | 'careless'
  | 'other';

export interface Attempt {
  id: string; // UUID
  questionId: string;
  sessionId: string; // 학습 세션 ID
  at: string; // ISO 시각
  selected: number | null; // 1~4 (원래 번호 기준), null = 미응답
  correct: boolean;
  /** 예전 기록에만 있음(현재는 기록하지 않음) */
  confidence?: Confidence;
  timeMs: number;
  mode: StudyMode;
  isReview: boolean;
  /** 풀기 직전의 복습 단계 */
  reviewStage: number;
  /** 이 풀이로 정해진 다음 복습 예정일 (YYYY-MM-DD) */
  nextDue?: string;
  errorReason?: ErrorReason;
  dataVersion: number;
  /** 정답 확인 뒤 답을 고친 시각. 같은 풀이를 고친 것이므로 기록 수는 늘지 않는다 */
  revisedAt?: string;
}

export interface StudySession {
  id: string;
  mode: StudyMode;
  title: string;
  questionIds: string[];
  index: number;
  startedAt: string;
  updatedAt: string;
  finishedAt?: string;
}

export interface Note {
  questionId: string;
  text: string;
  updatedAt: string;
}

export interface Bookmark {
  questionId: string;
  createdAt: string;
}

export interface IssueReport {
  id: string;
  questionId: string;
  text: string;
  createdAt: string;
  status: 'open' | 'done';
}

export interface MockExam {
  id: string;
  sessionKey: string;
  title: string;
  questionIds: string[];
  answers: Record<string, number>;
  flagged: string[];
  index: number;
  limitSec: number;
  remainingSec: number;
  startedAt: string;
  updatedAt: string;
  submittedAt?: string;
  result?: MockResult;
}

export interface MockResult {
  subjects: { subjectNo: number; name: string; correct: number; total: number; score: number; fail: boolean }[];
  average: number;
  passed: boolean;
}

export interface Settings {
  key: 'main';
  examDate?: string;
  dailyGoal: number;
  fontScale: number;
  theme: 'system' | 'light' | 'dark';
  deviceName: string;
}

export const DEFAULT_SETTINGS: Settings = {
  key: 'main',
  dailyGoal: 40,
  fontScale: 1,
  theme: 'system',
  deviceName: '내 기기',
};
