import React, { useEffect, useRef } from 'react';
import useBaseUrl from '@docusaurus/useBaseUrl';
import './styles.css';

/* The hero's system scene. Three.js loads once the browser is idle after the
   first render, so it never competes with the page's own scripts. */
const whenIdle = (task) => {
  if ('requestIdleCallback' in window) {
    const id = window.requestIdleCallback(task, { timeout: 1500 });

    return () => window.cancelIdleCallback(id);
  }

  const id = window.setTimeout(task, 200);

  return () => window.clearTimeout(id);
};

const HeroScene = () => {
  const stageRef = useRef(null);
  const overlayRef = useRef(null);
  const logoUrl = useBaseUrl('/img/brands/nestjs.svg');
  const natsUrl = useBaseUrl('/img/brands/nats.svg');

  useEffect(() => {
    let dispose = null;
    let cancelled = false;
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    const cancelIdle = whenIdle(() => {
      import('./scene')
        .then(({ createScene }) => {
          if (cancelled) return;

          dispose = createScene({
            container: stageRef.current,
            overlay: overlayRef.current,
            logoUrl,
            natsUrl,
            reduce,
          });
        })
        .catch((error) => {
          // without WebGL the hero stands on its own; say why, for whoever looks
          console.warn('[hero scene]', error);
        });
    });

    return () => {
      cancelled = true;
      cancelIdle();
      dispose?.();
    };
  }, [logoUrl, natsUrl]);

  return (
    <div className="scene">
      <div className="scene-stage" ref={stageRef} aria-hidden="true" />
      <div className="scene-overlay" ref={overlayRef} aria-hidden="true" />
    </div>
  );
};

export default HeroScene;
