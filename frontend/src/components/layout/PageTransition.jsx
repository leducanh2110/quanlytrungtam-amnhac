import { useLayoutEffect, useRef } from 'react';
import { useLocation } from 'react-router-dom';

export default function PageTransition({ children, className = '' }) {
  const surface = useRef(null);
  const { pathname } = useLocation();

  useLayoutEffect(() => {
    const node = surface.current;
    const preference = window.matchMedia('(prefers-reduced-motion: reduce)');
    if (preference.matches || !node?.animate) return;
    const animation = node.animate([
      { opacity: 0.45, transform: 'translateY(8px)' },
      { opacity: 1, transform: 'none' },
    ], { duration: 280, easing: 'cubic-bezier(.22,1,.36,1)' });
    // Release the transform after entry so fixed elements keep their viewport.
    animation.finished.then(() => animation.cancel(), () => {});
    const reduce = event => { if (event.matches) animation.cancel(); };
    preference.addEventListener('change', reduce);
    return () => { preference.removeEventListener('change', reduce); animation.cancel(); };
  }, [pathname]);

  // Keep this surface mounted: query/filter changes must not reset forms/video.
  return <div ref={surface} data-page-transition className={`min-w-0 ${className}`}>{children}</div>;
}
