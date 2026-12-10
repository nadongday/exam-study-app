import type { MockResult, Question } from '../types';
import type { SubjectScheme } from '../exams/bse';

/**
 * 모의고사 채점. 과목 점수 = 그 과목 정답 수 / 그 과목 문항 수 × 100.
 * 교재가 삭제한 문항 때문에 문항 수가 20개가 아닐 수 있어 실제 수록 문항 수로 나눈다.
 */
export function scoreMock(
  questions: Question[],
  answers: Record<string, number>,
  scheme: SubjectScheme,
): MockResult {
  const subjects = scheme.subjects
    .map((s) => {
      const qs = questions.filter((q) => q.subjectNo === s.no);
      const correct = qs.filter((q) => answers[q.id] === q.answer).length;
      const total = qs.length;
      const score = total ? Math.round((correct / total) * 1000) / 10 : 0;
      return { subjectNo: s.no, name: s.name, correct, total, score, fail: total > 0 && score < scheme.subjectFailBelow };
    })
    .filter((s) => s.total > 0);
  const average = subjects.length
    ? Math.round((subjects.reduce((sum, s) => sum + s.score, 0) / subjects.length) * 10) / 10
    : 0;
  const passed = subjects.length > 0 && !subjects.some((s) => s.fail) && average >= scheme.passAverage;
  return { subjects, average, passed };
}
