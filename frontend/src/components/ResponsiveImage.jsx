import { useState } from 'react';
import { imageSources } from '../lib/images.js';

export default function ResponsiveImage({ src, width = 960, sizes = '(min-width: 1280px) 400px, (min-width: 640px) 50vw, 100vw', loading = 'lazy', onError, alt, ...props }) {
  const [original, setOriginal] = useState('');
  const sources = original === src ? { src } : imageSources(src, width);
  return <img {...props} {...sources} alt={alt} sizes={sources.srcSet ? sizes : undefined} loading={loading} decoding="async"
    fetchPriority={loading === 'eager' ? 'high' : 'auto'} onError={event => {
      // A backend update can roll out after the frontend. Original URLs remain
      // a compatible fallback; only a failed original displays a placeholder.
      if (sources.src !== src) setOriginal(src);
      else onError?.(event);
    }} />;
}
