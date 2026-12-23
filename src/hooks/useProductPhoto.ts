import { useState } from 'react';

// Try a smaller public Drive rendition before the full-size source.
export function useProductPhoto(url: string | null | undefined, detail = false) {
  const [failure, setFailure] = useState({ url: '', attempt: 0 });
  const original = url?.trim() || '';
  const drive = /^https:\/\/lh3\.googleusercontent\.com\/d\/[\w-]+(?:=w\d+)?$/.test(original);
  const base = original.replace(/=w\d+$/, '');
  const sources = drive
    ? [...new Set([base + (detail ? '=w960' : '=w480'), original, base + '=w320'])]
    : original ? [original, original] : [];
  const attempt = failure.url === original ? failure.attempt : 0;
  const src = sources[attempt];
  const photoProps = {
    src,
    referrerPolicy: 'no-referrer' as const,
    onError: () => setFailure({ url: original, attempt: attempt + 1 }),
  };
  return { src, photoProps, retry: () => setFailure({url: original, attempt: 0}), photoKey: original + ':' + attempt };
}
