/**
 * 3.11: a person's round picture, or their initial when they have none (or it can't load).
 * Used for you (Settings), your friends and group members.
 */
import { useState } from 'react';

export function Avatar({ name, url, className = 'avatar' }: { name: string; url?: string | null; className?: string }) {
  const [broken, setBroken] = useState<string | null>(null);
  const show = url && broken !== url;
  return (
    <span className={`${className}${show ? ' has-photo' : ''}`} aria-hidden="true">
      {show ? <img src={url} alt="" loading="lazy" decoding="async" draggable={false} onError={() => setBroken(url)} /> : name.slice(0, 1).toUpperCase()}
    </span>
  );
}
