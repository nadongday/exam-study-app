// 건축설비기사 필기 시험 설정.
// 다른 자격증을 추가할 때는 이 파일과 같은 형식의 설정 파일을 하나 더 만들면 된다.

export interface SubjectScheme {
  id: string;
  label: string;
  years: [number, number]; // 적용 연도 범위 (포함)
  subjects: { no: number; name: string; questions: number }[];
  timeLimitMin: number;
  /** 과목당 과락 기준 (점수 미만이면 과락) */
  subjectFailBelow: number;
  /** 평균 합격 기준 (이상이면 합격) */
  passAverage: number;
  /** 공식 기준 확인 여부 */
  officialChecked: boolean;
}

export interface ExamConfig {
  id: string;
  name: string;
  schemes: SubjectScheme[];
}

// 주의: 시험 시간·과락·합격 기준은 교재 표기와 일반 기사 기준(과목 40점, 평균 60점)을 따른
// 임시값이다. Q-Net 공식 출제기준으로 확인한 뒤 officialChecked 를 true 로 바꾼다.
export const BSE: ExamConfig = {
  id: 'bse',
  name: '건축설비기사 필기',
  schemes: [
    {
      id: 'bse-2026',
      label: '2026년~ (4과목)',
      years: [2026, 2099],
      subjects: [
        { no: 1, name: '건축설비 계획', questions: 20 },
        { no: 2, name: '건축설비 설계', questions: 20 },
        { no: 3, name: '전기설비 및 소방시설 일반', questions: 20 },
        { no: 4, name: '건축설비 관련 법규', questions: 20 },
      ],
      timeLimitMin: 120,
      subjectFailBelow: 40,
      passAverage: 60,
      officialChecked: false,
    },
    {
      id: 'bse-2020',
      label: '2020~2025년 (5과목)',
      years: [2020, 2025],
      subjects: [
        { no: 1, name: '건축일반', questions: 20 },
        { no: 2, name: '위생설비', questions: 20 },
        { no: 3, name: '공기조화설비', questions: 20 },
        { no: 4, name: '소방 및 전기설비', questions: 20 },
        { no: 5, name: '건축설비 관계법규', questions: 20 },
      ],
      timeLimitMin: 150,
      subjectFailBelow: 40,
      passAverage: 60,
      officialChecked: false,
    },
  ],
};

export function schemeForYear(year: number, exam: ExamConfig = BSE): SubjectScheme {
  return exam.schemes.find((s) => year >= s.years[0] && year <= s.years[1]) ?? exam.schemes[0];
}

export function schemeById(id: string, exam: ExamConfig = BSE): SubjectScheme | undefined {
  return exam.schemes.find((s) => s.id === id);
}
