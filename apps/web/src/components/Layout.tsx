import { useEffect, useRef, useState, type ComponentProps, type ReactNode, type Touch } from 'react';
import Sidebar, { Icon } from './Sidebar';

type Props = ComponentProps<typeof Sidebar>;
const storageKey = 'logeek.sidebar.collapsed';
const mobileQuery = '(max-width: 760px)';

function Drawer(props: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const start = useRef<Touch | null>(null);
  const [open, setOpen] = useState(false);
  function close() {
    dialog.current?.close();
    setOpen(false);
  }

  useEffect(() => {
    const element = dialog.current;
    window.addEventListener('popstate', close);
    return () => {
      window.removeEventListener('popstate', close);
      element?.close();
    };
  }, []);

  return <>
    <button className="menu-toggle" aria-label="メニューを開く" aria-haspopup="dialog"
      aria-controls="mobile-menu" aria-expanded={open} onClick={() => {
        dialog.current?.showModal();
        setOpen(true);
      }}><Icon name="menu" /></button>
    <dialog id="mobile-menu" className="drawer" aria-label="メニュー" ref={dialog}
      onClose={() => setOpen(false)}
      onClick={event => { if (event.target === event.currentTarget) close(); }}
      onTouchStart={event => { start.current = event.touches.length === 1 ? event.touches[0]! : null; }}
      onTouchCancel={() => { start.current = null; }}
      onTouchEnd={event => {
        const from = start.current;
        start.current = null;
        const to = event.changedTouches[0];
        if (!from || !to || from.identifier !== to.identifier) return;
        const dx = from.clientX - to.clientX;
        if (dx >= 56 && dx > Math.abs(from.clientY - to.clientY)) close();
      }}>
      <Sidebar {...props} collapsed={false} toggleSidebar={undefined} dismiss={close} />
    </dialog>
  </>;
}

export default function Layout({ children, ...props }: Props & { children: ReactNode }) {
  const [mobile, setMobile] = useState(() => window.matchMedia?.(mobileQuery).matches ?? false);
  const [collapsed, setCollapsed] = useState(() => {
    try { return localStorage.getItem(storageKey) === 'true'; }
    catch { return false; }
  });
  useEffect(() => {
    const query = window.matchMedia?.(mobileQuery);
    if (!query) return;
    const sync = () => setMobile(query.matches);
    query.addEventListener('change', sync);
    return () => query.removeEventListener('change', sync);
  }, []);

  useEffect(() => {
    try { localStorage.setItem(storageKey, String(collapsed)); }
    catch { /* Keep the control usable when browser storage is disabled. */ }
  }, [collapsed]);
  function toggle() { setCollapsed(current => !current); }
  const sidebarProps = { ...props, collapsed: !mobile && collapsed, toggleSidebar: mobile ? undefined : toggle };
  return <div className={collapsed && !mobile ? 'timeline collapsed' : 'timeline'}>
    {!mobile && <div className="sidebar-rail">
      <Sidebar {...sidebarProps} />
    </div>}
    <main>
      {mobile && <Drawer {...sidebarProps} />}
      {children}
    </main>
  </div>;
}
