import React from 'react';
import Figure from './Figure';
import { arrowMarker, cx } from './draw';

const W = 760;
const SOURCE = { x: 192, w: 214, h: 92 };
const TARGET = { x: 492, w: 252, h: 68, step: 98 };

/** A publisher, one stream, and a copy for each target, centred so the middle edge runs straight. */
export default function Fanout({ id, title, origin, source, targets, caption, children }) {
  const H = Math.max(targets.length * TARGET.step + 18, 200) + 28;
  const midY = (H - 28) / 2;
  const sourceY = midY - SOURCE.h / 2;
  const arrow = `${id}-arrow`;

  return (
    <Figure id={id} title={title} width={W} height={H} svg={
      <>
        <defs>{arrowMarker(arrow, 'var(--jt-state-deliver)')}</defs>

        <rect x={16} y={midY - 28} width={124} height={56} rx={12} className={cx('card')} />
        <text x={32} y={midY - 4} className={cx('title')}>{origin.title}</text>
        <text x={32} y={midY + 15} className={cx('sub', 'mono')}>{origin.sub}</text>

        <g className={cx('deliver')}>
          <line x1={140} y1={midY} x2={SOURCE.x - 4} y2={midY} className={cx('stateLine', 'flow')} markerEnd={`url(#${arrow})`} />
          <rect x={SOURCE.x} y={sourceY} width={SOURCE.w} height={SOURCE.h} rx={14} className={cx('stateFill')} />
        </g>
        <text x={SOURCE.x + 16} y={sourceY + 30} className={cx('title', 'mono')} style={{ fontSize: 13.5 }}>{source.title}</text>
        {source.lines.map((line, i) => (
          <text key={line} x={SOURCE.x + 16} y={sourceY + 52 + i * 18} className={cx('sub')}>{line}</text>
        ))}

        {targets.map((target, i) => {
          const cy = midY + (i - (targets.length - 1) / 2) * TARGET.step;
          const y = cy - TARGET.h / 2;
          const from = SOURCE.x + SOURCE.w;
          const bend = (from + TARGET.x) / 2;
          const chip = target.chip ? target.chip.length * 7.3 + 18 : 0;

          return (
            <g key={target.title}>
              <path
                d={`M${from} ${midY} C${bend} ${midY} ${bend} ${cy} ${TARGET.x - 4} ${cy}`}
                className={cx('deliver', 'stateLine', 'flow')}
                markerEnd={`url(#${arrow})`}
              />
              <rect x={TARGET.x} y={y} width={TARGET.w} height={TARGET.h} rx={12} className={cx('card')} />
              <text x={TARGET.x + 16} y={y + 28} className={cx('title')}>{target.title}</text>
              <text x={TARGET.x + 16} y={y + 48} className={cx('sub', 'mono')}>{target.sub}</text>
              {target.chip && (
                <g className={cx(target.state)}>
                  <rect x={TARGET.x + TARGET.w - 14 - chip} y={cy - 12} width={chip} height={24} rx={12} className={cx('stateFill')} />
                  <text x={TARGET.x + TARGET.w - 14 - chip / 2} y={cy + 4} textAnchor="middle" className={cx('stateText', 'mono')}>
                    {target.chip}
                  </text>
                </g>
              )}
            </g>
          );
        })}

        <text x={16} y={H - 6} className={cx('caption')}>{caption}</text>
      </>
    }>
      {children}
    </Figure>
  );
}
