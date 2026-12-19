import { createContext, useContext, useEffect, useState } from 'react';

export type OrganizationIdentity = {
  id: string; name: string; description?: string; iconVersion?: string | null; updatedAt?: string;
};
export const OrganizationIconRequest = createContext<((path: string, options?: RequestInit) => Promise<Response>) | null>(null);

export default function OrganizationIcon({ organization }: { organization: OrganizationIdentity }) {
  const request = useContext(OrganizationIconRequest);
  const key = organization.id + ':' + (organization.iconVersion ?? '');
  const [image, setImage] = useState<{ key: string; source: string }>();
  useEffect(() => {
    if (!request || !organization.iconVersion) return;
    const controller = new AbortController();
    let source = '';
    request('/api/v1/account/organizations/' + encodeURIComponent(organization.id) + '/icon', { signal: controller.signal })
      .then(response => { if (!response.ok) throw new Error('Icon unavailable'); return response.blob(); })
      .then(blob => {
        if (controller.signal.aborted) return;
        source = URL.createObjectURL(blob);
        setImage({ key, source });
      }).catch(() => { if (!controller.signal.aborted) setImage(undefined); });
    return () => { controller.abort(); if (source) URL.revokeObjectURL(source); };
  }, [request, organization.id, organization.iconVersion, key]);
  return organization.iconVersion && image?.key === key
    ? <img className="organization-icon" src={image.source} alt="" onError={() => setImage(undefined)} />
    : <span className="organization-icon organization-icon-fallback" aria-hidden="true">{Array.from(organization.name.trim())[0] ?? '?'}</span>;
}
