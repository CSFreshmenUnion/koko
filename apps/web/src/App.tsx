import { useEffect, useState } from 'react';
import LoginPage from './LoginPage';

type Health = { status: string; service: string; timestamp: string };

export default function App() {
  if (['/login', '/onboarding'].includes(window.location.pathname)) return <LoginPage />;
  return <DevelopmentOverview />;
}

function DevelopmentOverview() {
  const [health, setHealth] = useState<Health | null>(null);
  const [apiError, setApiError] = useState(false);

  useEffect(() => {
    fetch('/api/health')
      .then((response) => { if (!response.ok) throw new Error('API unavailable'); return response.json() as Promise<Health>; })
      .then(setHealth)
      .catch(() => setApiError(true));
  }, []);

  return (
    <main className="shell">
      <div className="topline"><span className="brand-mark">K</span><span>KARNO / DEVELOPMENT SYSTEM</span><span className="topline-status"><i /> LOCAL ENVIRONMENT</span></div>
      <section className="hero">
        <p className="eyebrow">MONOREPO STARTER · NODE 22 · PNPM</p>
        <h1>Build the{' '}<br /><em>next thing.</em></h1>
        <a className="primary" href="/login">LoGeekにログイン</a>
        <p className="intro">Web、API、コンポーネント開発、テストをひとつのワークスペースから。</p>
        <div className="actions"><a className="primary" href="http://localhost:47312" target="_blank" rel="noreferrer">Storybook を開く <span>↗</span></a><a className="secondary" href="http://localhost:47311/api/health" target="_blank" rel="noreferrer">API ヘルスを確認 <span>↗</span></a></div>
      </section>
      <section className="grid" aria-label="サービスの状態">
        <article className="card"><div className="card-head"><span>01 / WEB</span><span className="dot live" /></div><h2>React + Vite</h2><p>高速なフロントエンド開発環境。</p><code>localhost:47310</code></article>
        <article className="card"><div className="card-head"><span>02 / API</span><span className={`dot ${health ? 'live' : apiError ? 'offline' : ''}`} /></div><h2>FastAPI</h2><p>{health ? 'API は正常に応答しています。' : apiError ? 'API に接続できません。' : 'API の状態を確認しています…'}</p><code>{health ? `status: ${health.status}` : 'localhost:47311'}</code></article>
        <article className="card"><div className="card-head"><span>03 / COMPONENTS</span><span className="dot live" /></div><h2>Storybook</h2><p>UI を独立して構築、確認。</p><code>localhost:47312</code></article>
      </section>
      <footer><span>© KARNO DEVELOPMENT SYSTEM</span><span>READY TO BUILD <b>✳</b></span></footer>
    </main>
  );
}
