import React, { lazy, Suspense, useEffect, useState } from 'react';

const CommandPalette = lazy(() => import('@site/src/components/CommandPalette'));

const isShortcut = (event) => (event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k';

export default function Root({ children }) {
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    if (loaded) return undefined;

    const load = (event) => {
      if (event.type === 'keydown' && !isShortcut(event)) return;
      event.preventDefault?.();
      setLoaded(true);
    };

    window.addEventListener('keydown', load);
    window.addEventListener('jt:open-command-palette', load);

    return () => {
      window.removeEventListener('keydown', load);
      window.removeEventListener('jt:open-command-palette', load);
    };
  }, [loaded]);

  return (
    <>
      {children}
      {loaded && (
        <Suspense fallback={null}>
          <CommandPalette defaultOpen />
        </Suspense>
      )}
    </>
  );
}
