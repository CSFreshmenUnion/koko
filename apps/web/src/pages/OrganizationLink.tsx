import { createContext, useContext, type ReactNode } from 'react';

export const OrganizationRoutes = createContext<{ base: string; viewer?: string } | null>(null);

type Props = {
  children: ReactNode; onClick: () => void; className?: string; 'aria-label'?: string;
} & ({ path: string } | { memberId: string });

export default function OrganizationLink(props: Props) {
  const route = useContext(OrganizationRoutes);
  const { children, onClick, className, 'aria-label': label } = props;
  if (!route) return <button type="button" className={className} aria-label={label} onClick={onClick}>{children}</button>;
  const path = 'path' in props ? props.path : props.memberId === route.viewer
    ? '/me' : '/members/' + encodeURIComponent(props.memberId);
  return <a className={'org-link ' + (className ?? '')} href={route.base + path} aria-label={label}
    onClick={event => {
      if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      event.preventDefault();
      onClick();
    }}>{children}</a>;
}
