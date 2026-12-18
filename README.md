# 건축설비기사 필기 학습 앱

개인 학습용 기출문제 풀이 앱(PWA)입니다. 폰과 PC에서 홈 화면에 설치해 쓰고, 설치 후에는 인터넷 없이도 문제를 풀 수 있습니다.

**교재 문제는 이 저장소에 들어 있지 않습니다.** 문제는 `private/packs/`의 문제 팩 파일(.json)로 따로 관리하고, 각 기기에서 앱의 설정 › "문제 팩 불러오기"로 한 번 불러옵니다. `private/` 폴더는 `.gitignore`로 GitHub에 올라가지 않습니다.

## 폴더

| 폴더 | 내용 | GitHub 공개 |
| --- | --- | --- |
| `app/` | 앱 소스 코드 (React + TypeScript + Vite) | 예 |
| `.github/` | 자동 테스트·배포 설정 (GitHub Actions) | 예 |
| `README.md`, `CHANGELOG.md` | 사용 안내, 변경 이력 | 예 |
| `pipeline/` | 스캔 → 문제 팩 변환·검증 스크립트 | **아니오** (PC에만 보관) |
| 그 밖의 `*.md` | 설계 문서·개발 지침 | **아니오** (PC에만 보관) |
| `private/` | 원본 PDF, 판독 작업 파일, 문제 팩 | **아니오** |

공개 여부는 루트의 `.gitignore`가 정합니다. 환경변수(`.env`)·인증서·API Key 파일도 여기서 막습니다.

## 처음 한 번: PC에 개발 도구 설치 (Windows)

1. [Node.js](https://nodejs.org) LTS 버전을 설치합니다. (앱을 빌드하는 프로그램)
2. [Git](https://git-scm.com/download/win)을 설치합니다. (버전 관리 프로그램)
3. 파일 탐색기에서 `exam-study-app` 안의 **`app` 폴더**를 열고, 주소창에 `cmd`를 입력해 명령 창을 엽니다. 명령 창 맨 끝이 `...\exam-study-app\app>`이면 맞습니다.
4. 아래를 입력합니다. (처음 한 번만, 1~3분)

```
npm install
```

`'npm'은(는) ... 아닙니다`가 나오면 Node.js 설치 후 명령 창을 새로 여세요.

## PC에서 미리 보기

`app` 폴더의 명령 창에서:

```
npm run dev
```

화면에 나오는 주소(예: `http://localhost:5173`)를 브라우저로 엽니다. 끄려면 명령 창에서 `Ctrl + C`.

## 테스트

`app` 폴더의 명령 창에서:

```
npx vitest run
```

정답 판정, 복습 일정, 답 고치기, 통계, 모의고사 채점, 백업 합치기 등 22개 항목을 자동으로 확인합니다.

## 배포 전 검사

`.gitignore`는 GitHub에 올라가는 파일만 막습니다. `app/public/`에 넣은 파일은 빌드할 때 그대로 배포되고, 소스 코드에서 불러온 데이터는 앱 안에 함께 묶이므로 따로 검사합니다. `app` 폴더의 명령 창에서:

```
npm run build
npm run check:deploy
```

`public/`·`dist/`·`src/`에 문제 팩·백업 파일, PDF, JSON, 교재 문장, 개인 PC 경로, API Key 같은 흔적이 있으면 "실패"와 함께 파일 이름을 알려줍니다. PC에 `private/packs/`가 있으면 실제 문제 팩 문장과도 대조합니다. GitHub Actions도 배포 직전에 같은 검사를 하고, 실패하면 배포하지 않습니다.

**`app/public/`에는 아이콘 외의 파일을 넣지 마세요.**

## 인터넷에 올리기 (GitHub Pages, 무료)

1. GitHub에 가입하고 새 저장소(예: `exam-study-app`)를 만듭니다. **Public**이어도 됩니다. 교재 내용은 올라가지 않습니다.
2. 저장소 Settings › Pages › Source를 **GitHub Actions**로 바꿉니다.
3. 이 폴더에서 (`git add .`는 쓰지 말고 공개할 것만 지정):

```
git add .gitignore .github app README.md CHANGELOG.md
git status
git commit -m "첫 공개"
git remote add origin https://github.com/내아이디/exam-study-app.git
git push -u origin main
```

4. 몇 분 뒤 `https://내아이디.github.io/exam-study-app/` 에서 앱이 열립니다. 이후에는 `git push`만 하면 자동으로 테스트 → 빌드 → 배포 전 검사 → 배포 순서로 진행되고, 하나라도 실패하면 배포하지 않습니다.

올리기 전에 `git status`로 `private/`이나 `.pdf`, `.json` 문제 팩이 목록에 없는지 확인하세요.

## 폰에 설치 (갤럭시)

1. 크롬이나 삼성 인터넷으로 앱 주소를 엽니다.
2. 메뉴 › **홈 화면에 추가**(또는 "앱 설치")를 누릅니다.
3. 설치한 앱에서 설정 › **문제 팩 불러오기**로 `bse-2026-1.json` 등을 엽니다. 파일은 구글 드라이브나 카카오톡 '나에게 보내기'로 폰에 옮기면 됩니다.
4. 설정 › **기록 영구 보관 요청**을 한 번 눌러 둡니다.

## 백업과 기기 이전

- 설정 › **백업 파일 만들기** → JSON 파일이 저장됩니다.
- 다른 기기에서 설정 › **백업 파일로 복구·합치기** → 무엇이 몇 건 합쳐지는지 먼저 보여주고, 같은 기록은 한 번만 들어갑니다.
- 일주일에 한 번 백업을 권장합니다. 백업 파일에는 학습 기록만 있고 교재 문제는 없습니다.

## 업데이트

- 앱 수정 → `git push` → 폰에서 앱을 열면 상단에 "새 버전이 있습니다" → 업데이트.
- 문제 추가·수정 → 새 문제 팩을 다시 불러오기. 학습 기록은 그대로 유지됩니다.

## 문서

아래 문서는 PC에만 보관하며 GitHub에는 올라가지 않습니다.

[PRD](PRD.md) · [구조](ARCHITECTURE.md) · [DB 설계](DATABASE_SCHEMA.md) · [로드맵](ROADMAP.md) · [문제 데이터 등록](DATA_IMPORT_GUIDE.md) · [테스트 계획](TEST_PLAN.md) · [변경 이력](CHANGELOG.md) · [개발 지침](CLAUDE.md) · [교차 검증 지침](AGENTS.md)
