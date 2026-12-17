import type { ComponentProps, ReactNode } from 'react';
import Sidebar from './Sidebar';

export default function Layout({ children, ...props }: ComponentProps<typeof Sidebar> & { children: ReactNode }) {
  return <div className="timeline"><Sidebar {...props} /><main>{children}</main></div>;
}
