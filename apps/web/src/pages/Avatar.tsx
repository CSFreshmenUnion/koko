import { useState } from 'react';

export default function Avatar({ profile }: { profile: { displayName: string; avatarUrl?: string | null } }) {
  const [failed, setFailed] = useState<string>();
  const url = profile.avatarUrl;
  return url && url !== failed
    ? <img className="profile-avatar" src={url} alt="" referrerPolicy="no-referrer" onError={() => setFailed(url)} />
    : <span className="profile-avatar" aria-hidden="true">{Array.from(profile.displayName.trim())[0] ?? '?'}</span>;
}
