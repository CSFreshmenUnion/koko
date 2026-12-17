import { useState, type ComponentProps, type ReactNode } from 'react';
import Sidebar from './Sidebar';

export default function Layout({ children, ...props }: ComponentProps<typeof Sidebar> & { children: ReactNode }) {
  const [hidden, setHidden] = useState(false);
  return <div className={hidden ? 'timeline collapsed' : 'timeline'}>
    {!hidden && <Sidebar {...props} />}
    <main>
      <button className="menu-toggle" aria-expanded={!hidden} onClick={() => setHidden(!hidden)}>
        {hidden ? 'サイドバーを表示' : 'サイドバーを隠す'}
      </button>
      {children}
    </main>
  </div>;
}
