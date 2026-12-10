import { useLiveQuery } from 'dexie-react-hooks';
import { useState } from 'react';
import { qdb, sdb } from '../db/db';
import { saveSettings, useSettings } from '../data';
import { importPack } from '../logic/pack';
import { makeBackup, mergeBackup, previewMerge, type MergePreview } from '../logic/backup';
import { ymd } from '../logic/dates';
import { clampDailyGoal, DAILY_GOAL_MAX, DAILY_GOAL_MIN } from '../logic/learning';

/**
 * 하루 목표 입력 칸.
 * 예전에는 한 글자 칠 때마다 바로 5 이상으로 고쳐 저장해서, 휴대폰에서 칸을 비우거나
 * 두 자리 이상을 새로 입력할 수 없었다. 이제 입력하는 동안은 적은 그대로 두고,
 * 칸을 벗어나거나 키보드의 완료/엔터를 누를 때 한 번만 5~300 범위로 맞춰 저장한다.
 */
function DailyGoalInput({ value }: { value: number }) {
  const [draft, setDraft] = useState(String(value));
  const commit = () => {
    const n = clampDailyGoal(draft);
    if (n === null) {
      setDraft(String(value));
      return;
    }
    setDraft(String(n));
    if (n !== value) saveSettings({ dailyGoal: n });
  };
  return (
    <input
      type="text"
      inputMode="numeric"
      pattern="[0-9]*"
      enterKeyHint="done"
      aria-label={`하루 목표 문제 수 (${DAILY_GOAL_MIN}~${DAILY_GOAL_MAX})`}
      value={draft}
      onChange={(e) => setDraft(e.target.value.replace(/[^0-9]/g, '').slice(0, 3))}
      onFocus={(e) => e.target.select()}
      onBlur={commit}
      onKeyDown={(e) => {
        if (e.key === 'Enter') e.currentTarget.blur();
      }}
    />
  );
}

async function readJsonFile(file: File): Promise<unknown> {
  return JSON.parse(await file.text());
}

function download(name: string, data: unknown) {
  const blob = new Blob([JSON.stringify(data)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function SettingsScreen() {
  const s = useSettings();
  const counts = useLiveQuery(async () => ({
    q: await qdb.questions.count(),
    a: await sdb.attempts.count(),
  }), []);
  const issues = useLiveQuery(() => sdb.issueReports.toArray(), []);
  const [msg, setMsg] = useState('');
  const [pending, setPending] = useState<{ raw: unknown; preview: MergePreview } | null>(null);
  const [persisted, setPersisted] = useState<boolean | null>(null);

  const onPack = async (f?: File) => {
    if (!f) return;
    try {
      const r = await importPack(qdb, (await readJsonFile(f)) as never);
      setMsg(`문제 불러오기 완료: 새 문제 ${r.added}, 수정 ${r.updated}, 변경 없음 ${r.unchanged}, 검토 필요로 제외 ${r.skippedReview}. 학습 기록은 그대로입니다.`);
    } catch (e) {
      setMsg(`불러오기 실패: ${(e as Error).message}`);
    }
  };
  const onBackup = async () => {
    const b = await makeBackup(sdb, s.deviceName);
    download(`학습기록백업_${s.deviceName}_${ymd()}.json`, b);
    setMsg(`백업 파일을 만들었습니다 (풀이 ${b.data.attempts.length}건).`);
  };
  const onRestorePick = async (f?: File) => {
    if (!f) return;
    try {
      const raw = await readJsonFile(f);
      setPending({ raw, preview: await previewMerge(sdb, raw) });
    } catch (e) {
      setMsg(`복구 실패: ${(e as Error).message}`);
    }
  };

  return (
    <div className="pad settings">
      <h1>설정</h1>

      <h2>학습</h2>
      <label className="field">
        <span>시험일</span>
        <input type="date" value={s.examDate ?? ''} onChange={(e) => saveSettings({ examDate: e.target.value || undefined })} />
      </label>
      <label className="field">
        <span>하루 목표 문제 수</span>
        <DailyGoalInput key={s.dailyGoal} value={s.dailyGoal} />
        <span className="muted tiny">{DAILY_GOAL_MIN}~{DAILY_GOAL_MAX}문제. 입력 후 다른 곳을 누르거나 완료를 누르면 저장됩니다.</span>
      </label>

      <h2>화면</h2>
      <label className="field">
        <span>글자 크기 {Math.round(s.fontScale * 100)}%</span>
        <input type="range" min={0.85} max={1.4} step={0.05} value={s.fontScale} onChange={(e) => saveSettings({ fontScale: Number(e.target.value) })} />
      </label>
      <label className="field">
        <span>테마</span>
        <select value={s.theme} onChange={(e) => saveSettings({ theme: e.target.value as never })}>
          <option value="system">기기 설정 따라가기</option>
          <option value="light">라이트</option>
          <option value="dark">다크</option>
        </select>
      </label>

      <h2>문제 데이터</h2>
      <p className="muted small">현재 문제 {counts?.q ?? 0}개. 문제 팩(.json)을 불러오면 같은 문제는 수정본으로 바뀌고, 학습 기록은 유지됩니다.</p>
      <label className="btn wide file">
        문제 팩 불러오기
        <input type="file" accept=".json,application/json" onChange={(e) => onPack(e.target.files?.[0])} hidden />
      </label>

      <h2>백업과 기기 이전</h2>
      <p className="muted small">풀이 기록 {counts?.a ?? 0}건. 백업 파일을 다른 기기에서 복구하면 기록이 합쳐집니다. 같은 기록은 한 번만 들어갑니다.</p>
      <label className="field">
        <span>이 기기 이름</span>
        <input value={s.deviceName} onChange={(e) => saveSettings({ deviceName: e.target.value })} />
      </label>
      <button className="btn wide" onClick={onBackup}>백업 파일 만들기</button>
      <label className="btn ghost wide file">
        백업 파일로 복구·합치기
        <input type="file" accept=".json,application/json" onChange={(e) => onRestorePick(e.target.files?.[0])} hidden />
      </label>
      {pending && (
        <div className="card">
          <p><strong>이렇게 합쳐집니다</strong></p>
          <ul className="small">
            <li>새 풀이 기록 {pending.preview.newAttempts}건 (이미 있는 {pending.preview.dupAttempts}건은 건너뜀)</li>
            <li>새 학습 세션 {pending.preview.newSessions}건</li>
            <li>메모 {pending.preview.notes} · 즐겨찾기 {pending.preview.bookmarks} · 오류 신고 {pending.preview.issues} · 모의고사 {pending.preview.mocks}</li>
          </ul>
          <p className="muted tiny">기존 기록은 지워지지 않습니다.</p>
          <div className="row end">
            <button className="btn ghost" onClick={() => setPending(null)}>취소</button>
            <button
              className="btn primary"
              onClick={async () => {
                await mergeBackup(sdb, pending.raw);
                setPending(null);
                setMsg('복구를 마쳤습니다.');
              }}
            >
              합치기
            </button>
          </div>
        </div>
      )}
      <button
        className="btn ghost wide"
        onClick={async () => setPersisted(navigator.storage?.persist ? await navigator.storage.persist() : false)}
      >
        기록 영구 보관 요청
      </button>
      {persisted !== null && (
        <p className="small muted">{persisted ? '브라우저가 이 앱의 기록을 자동으로 지우지 않도록 설정했습니다.' : '브라우저가 요청을 받아들이지 않았습니다. 앱을 홈 화면에 설치한 뒤 다시 눌러 보세요. 주기적인 백업을 권장합니다.'}</p>
      )}

      {msg && <p className="notice">{msg}</p>}

      <h2>오류 신고 목록</h2>
      {issues?.length ? (
        <ul className="issue-list">
          {issues.map((i) => (
            <li key={i.id} className={i.status}>
              <span className="small">{i.questionId}</span>
              <span>{i.text}</span>
              <button className="link small" onClick={() => sdb.issueReports.update(i.id, { status: i.status === 'open' ? 'done' : 'open' })}>
                {i.status === 'open' ? '처리 완료로' : '다시 열기'}
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="muted small">신고한 문제가 없습니다.</p>
      )}
      <p className="muted tiny">앱 버전 {__APP_VERSION__}</p>
    </div>
  );
}
