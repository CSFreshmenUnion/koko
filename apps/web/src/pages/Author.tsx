import { createContext, useContext } from 'react';
import type { Post } from './feed';

export const OpenProfile = createContext<((id: string) => void) | null>(null);

export default function Author({ author }: { author: Post['author'] }) {
  const open = useContext(OpenProfile);
  const { id, displayName } = author;
  return id && open ? <button className="author" onClick={() => open(id)}>{displayName}</button> : <>{displayName}</>;
}
