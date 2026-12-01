import React from 'react';
import Figure from './Figure';
import { Pill, arrowMarker, cx } from './draw';

const W = 760;
const CARD = { w: 160, h: 74 };
const GAP = 40;
const ROW_GAP = 58;
const PER_ROW = 4;

/** Steps left to right, wrapping into rows; a link may carry a pill, such as a wait. */
export default function Pipeline({ id, title, steps, links = [], caption, children }) {
  const rows = Math.ceil(steps.length / PER_ROW);
  // room above the cards for pills on links
  const top = links.some((link) => link?.label) ? 36 : 12;
  const H = top + rows * CARD.h + (rows - 1) * ROW_GAP + 40;
  const arrow = `${id}-arrow`;
  const at = (i) => ({
    x: (i % PER_ROW) * (CARD.w + GAP),
    y: top + Math.floor(i / PER_ROW) * (CARD.h + ROW_GAP),
  });

  return (
    <Figure id={id} title={title} width={W} height={H} svg={
      <>
        <defs>{arrowMarker(arrow, 'var(--jt-fg-3)')}</defs>

        {steps.slice(1).map((_, i) => {
          const a = at(i);
          const b = at(i + 1);
          const link = links[i] ?? {};
          const sameRow = a.y === b.y;
          const d = sameRow
            ? `M${a.x + CARD.w} ${a.y + CARD.h / 2} H${b.x - 3}`
            : `M${a.x + CARD.w / 2} ${a.y + CARD.h} V${a.y + CARD.h + ROW_GAP / 2} H${b.x + CARD.w / 2} V${b.y - 3}`;
          const pillAt = sameRow
            ? { x: a.x + CARD.w + GAP / 2, y: a.y - 18 }
            : { x: (a.x + b.x + CARD.w) / 2, y: a.y + CARD.h + ROW_GAP / 2 };

          return (
            <g key={i}>
              <path d={d} className={cx(link.state ? 'stateLine' : 'edge', link.state, link.wait && 'waiting')} markerEnd={`url(#${arrow})`} />
              {link.label && <Pill x={pillAt.x} y={pillAt.y} text={link.label} state={link.state ?? 'deliver'} />}
            </g>
          );
        })}

        {steps.map((step, i) => {
          const { x, y } = at(i);

          return (
            <g key={step.title} className={cx(step.state)}>
              <rect x={x} y={y} width={CARD.w} height={CARD.h} rx={12} className={cx(step.state ? 'stateFill' : 'card')} />
              <text x={x + 14} y={y + 28} className={cx('title', step.mono && 'mono')} style={step.mono ? { fontSize: 12.5 } : undefined}>
                {step.title}
              </text>
              {(step.sub ?? []).map((line, n) => (
                <text key={line} x={x + 14} y={y + 47 + n * 15} className={cx('sub', 'mono')} style={{ fontSize: 11 }}>
                  {line}
                </text>
              ))}
            </g>
          );
        })}

        <text x={0} y={H - 6} className={cx('caption')}>{caption}</text>
      </>
    }>
      {children}
    </Figure>
  );
}
