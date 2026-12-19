import { useEffect, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';

export default function SidebarPortal({ children }: { children: ReactNode }) {
  const [target, setTarget] = useState<HTMLElement | null>(null);

  useEffect(() => {
    const updateTarget = () => setTarget(document.querySelector<HTMLElement>('[data-sidebar-tools]'));
    const observer = new MutationObserver(updateTarget);
    observer.observe(document.body, { childList: true, subtree: true });
    updateTarget();
    return () => observer.disconnect();
  }, []);

  return target ? createPortal(children, target) : null;
}
