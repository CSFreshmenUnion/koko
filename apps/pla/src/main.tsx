import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { PlasmicImg } from '@plasmicapp/react-web';
import '@plasmicapp/react-web/lib/plasmic.css';

function App() {
  return (
    <main style={{ fontFamily: 'system-ui, sans-serif', maxWidth: 960, margin: '0 auto', padding: 24 }}>
      <h1>Karno Pla</h1>
      <p>Plasmic の部品（@plasmicapp/react-web）で表示しているページです。</p>
      <PlasmicImg
        src={{ src: 'https://img.plasmic.app/img-optimizer/v1/img/07a7153536a89fef14e0075c7632d6b3.jpg', fullWidth: 3840, fullHeight: 2160 }}
        displayWidth="100%"
        displayHeight="auto"
        loading="eager"
        alt="サンプル画像"
      />
    </main>
  );
}

createRoot(document.getElementById('root')!).render(<StrictMode><App /></StrictMode>);
