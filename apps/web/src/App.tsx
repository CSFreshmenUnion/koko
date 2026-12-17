import { lazy, Suspense } from 'react';
import LoginPage from './LoginPage';

const Preview = import.meta.env.DEV ? lazy(() => import('./pages/HomePreview')) : null;

export default function App() {
  if (Preview && location.pathname === '/preview/home') {
    return <Suspense fallback="読み込み中…"><Preview /></Suspense>;
  }
  return <LoginPage />;
}
