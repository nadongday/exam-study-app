import { useEffect, useState } from 'react';
import { useRegisterSW } from 'virtual:pwa-register/react';
import { useSettings } from './data';
import { Home } from './screens/Home';
import { Practice } from './screens/Practice';
import { Solve } from './screens/Solve';
import { WrongNote } from './screens/WrongNote';
import { Stats } from './screens/Stats';
import { SettingsScreen } from './screens/Settings';
import { MockHome, MockRun } from './screens/Mock';

export type Route =
  | { tab: 'home' }
  | { tab: 'practice' }
  | { tab: 'solve'; sessionId: string }
  | { tab: 'wrong' }
  | { tab: 'stats' }
  | { tab: 'settings' }
  | { tab: 'mock'; mockId?: string };
export type Nav = (r: Route) => void;

const TABS: { tab: Route['tab']; label: string; icon: string }[] = [
  { tab: 'home', label: '홈', icon: '⌂' },
  { tab: 'practice', label: '문제풀이', icon: '✎' },
  { tab: 'wrong', label: '오답노트', icon: '✗' },
  { tab: 'stats', label: '통계', icon: '▤' },
  { tab: 'settings', label: '설정', icon: '⚙' },
];

// 화면 이동은 주소의 # 뒤에 기록해서, 뒤로 가기 버튼과 새로고침에도 위치가 유지된다.
function parse(hash: string): Route {
  const [tab, id] = hash.replace(/^#\/?/, '').split('/');
  if (tab === 'solve' && id) return { tab: 'solve', sessionId: id };
  if (tab === 'mock') return { tab: 'mock', mockId: id || undefined };
  if (['practice', 'wrong', 'stats', 'settings'].includes(tab)) return { tab } as Route;
  return { tab: 'home' };
}
function toHash(r: Route): string {
  if (r.tab === 'solve') return `#/solve/${r.sessionId}`;
  if (r.tab === 'mock') return r.mockId ? `#/mock/${r.mockId}` : '#/mock';
  return `#/${r.tab}`;
}

export default function App() {
  const [route, setRoute] = useState<Route>(() => parse(location.hash));
  const settings = useSettings();
  const { needRefresh: [needRefresh], updateServiceWorker } = useRegisterSW();

  useEffect(() => {
    const on = () => setRoute(parse(location.hash));
    addEventListener('hashchange', on);
    return () => removeEventListener('hashchange', on);
  }, []);
  useEffect(() => {
    const root = document.documentElement;
    root.style.setProperty('--fs', String(settings.fontScale));
    const mq = matchMedia('(prefers-color-scheme: dark)');
    const apply = () => {
      const dark = settings.theme === 'dark' || (settings.theme === 'system' && mq.matches);
      root.dataset.theme = dark ? 'dark' : 'light';
    };
    apply();
    mq.addEventListener('change', apply);
    return () => mq.removeEventListener('change', apply);
  }, [settings.fontScale, settings.theme]);

  const nav: Nav = (r) => {
    location.hash = toHash(r);
    window.scrollTo(0, 0);
  };
  const immersive = route.tab === 'solve' || (route.tab === 'mock' && !!route.mockId);

  let screen;
  switch (route.tab) {
    case 'home': screen = <Home nav={nav} />; break;
    case 'practice': screen = <Practice nav={nav} />; break;
    case 'solve': screen = <Solve sessionId={route.sessionId} onExit={() => history.length > 1 ? history.back() : nav({ tab: 'home' })} />; break;
    case 'wrong': screen = <WrongNote nav={nav} />; break;
    case 'stats': screen = <Stats />; break;
    case 'settings': screen = <SettingsScreen />; break;
    case 'mock': screen = route.mockId ? <MockRun mockId={route.mockId} nav={nav} /> : <MockHome nav={nav} />; break;
  }

  return (
    <div className={`app ${immersive ? 'immersive' : ''}`}>
      {needRefresh && (
        <div className="update-bar">
          새 버전이 있습니다.
          <button className="btn small" onClick={() => updateServiceWorker(true)}>업데이트</button>
        </div>
      )}
      <div className="content">{screen}</div>
      {!immersive && (
        <nav className="tabbar">
          {TABS.map((t) => (
            <button
              key={t.tab}
              className={route.tab === t.tab || (t.tab === 'practice' && route.tab === 'mock') ? 'on' : ''}
              onClick={() => nav({ tab: t.tab } as Route)}
            >
              <span className="ico" aria-hidden>{t.icon}</span>
              <span>{t.label}</span>
            </button>
          ))}
        </nav>
      )}
    </div>
  );
}
