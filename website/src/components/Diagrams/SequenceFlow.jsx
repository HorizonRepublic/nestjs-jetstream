import React from 'react';
import Figure from './Figure';
import { Step, arrowMarker, cx, textWidth } from './draw';

const W = 760;
const HEAD_H = 52;
const ROW = { message: 50, note: 44, group: 34, else: 34, end: 16 };

const rowKind = (item) => {
  if (item.group) return 'group';
  if (item.else !== undefined) return 'else';
  if (item.end) return 'end';
  if (item.note) return 'note';

  return 'message';
};

/**
 * Actors along the top and numbered steps between their lifelines. Items are
 * messages `{ from, to, label, state, dashed }`, notes `{ note, over, state }`,
 * and branch markers `{ group, label, state }`, `{ else }` and `{ end: true }`.
 */
export default function SequenceFlow({ id, title, actors, items, caption, children }) {
  const colW = (W - 20) / actors.length;
  const xOf = Object.fromEntries(actors.map((actor, i) => [actor.id, 10 + colW * (i + 0.5)]));
  const headW = Math.min(150, colW - 14);
  const arrow = `${id}-arrow`;

  let y = HEAD_H + 22;
  let n = 0;
  const rows = [];
  const open = [];
  const bands = [];

  for (const item of items) {
    const kind = rowKind(item);

    if (kind === 'group') open.push({ item, top: y, depth: open.length, splits: [] });
    if (kind === 'else') open.at(-1).splits.push({ y, label: item.else });
    if (kind === 'end') {
      const band = open.pop();

      bands.push({ ...band, bottom: y + 4 });
    }

    if (kind === 'message') n += 1;
    rows.push({ item, kind, y, n });
    y += ROW[kind];
  }

  const H = y + (caption ? 34 : 8);
  const lifeEnd = y;

  return (
    <Figure id={id} title={title} width={W} height={H} svg={
      <>
        <defs>{arrowMarker(arrow, 'var(--jt-fg-3)')}</defs>

        {bands.map(({ item, top, bottom, depth, splits }) => {
          const inset = 4 + depth * 10;
          const labelW = textWidth(`${item.group} ${item.label}`, true) + 16;

          return (
            <g key={`${item.label}-${top}`} className={cx(item.state ?? 'deliver')}>
              <rect x={inset} y={top} width={W - inset * 2} height={bottom - top} rx={10} className={cx('band')} />
              <rect x={inset} y={top} width={labelW} height={22} rx={10} className={cx('bandLabel')} />
              <text x={inset + 8} y={top + 15} className={cx('stateText', 'mono')}>{`${item.group} ${item.label}`}</text>
              {splits.map((split) => (
                <g key={split.y}>
                  <line x1={inset} y1={split.y} x2={W - inset} y2={split.y} className={cx('bandSplit')} />
                  <text x={inset + 8} y={split.y + 20} className={cx('stateText', 'mono')}>{`else ${split.label}`}</text>
                </g>
              ))}
            </g>
          );
        })}

        {actors.map((actor) => (
          <g key={actor.id}>
            <line x1={xOf[actor.id]} y1={HEAD_H} x2={xOf[actor.id]} y2={lifeEnd} className={cx('lifeline')} />
            <rect x={xOf[actor.id] - headW / 2} y={0} width={headW} height={HEAD_H} rx={12} className={cx('card')} />
            <text x={xOf[actor.id]} y={actor.sub ? 23 : 31} textAnchor="middle" className={cx('title')} style={{ fontSize: 13 }}>
              {actor.title}
            </text>
            {actor.sub && (
              <text x={xOf[actor.id]} y={40} textAnchor="middle" className={cx('sub')} style={{ fontSize: 11 }}>{actor.sub}</text>
            )}
          </g>
        ))}

        {rows.map(({ item, kind, y: rowY, n: step }) => {
          if (kind === 'note') {
            const xs = item.over.map((actorId) => xOf[actorId]);
            const span = Math.max(...xs) - Math.min(...xs);
            const width = Math.max(span + 140, textWidth(item.note, false) + 36);
            const centre = (Math.max(...xs) + Math.min(...xs)) / 2;
            const left = Math.min(Math.max(centre - width / 2, 6), W - width - 6);

            return (
              <g key={`note-${rowY}`} className={cx(item.state ?? 'redeliver')}>
                <rect x={left} y={rowY + 4} width={width} height={30} rx={8} className={cx('stateFill')} />
                <text x={left + width / 2} y={rowY + 23} textAnchor="middle" className={cx('noteText')}>{item.note}</text>
              </g>
            );
          }

          if (kind !== 'message') return null;

          const from = xOf[item.from];
          const to = xOf[item.to];
          const lineY = rowY + 30;
          const lines = item.label.split('\n');
          const self = from === to;
          const dir = to > from ? 1 : -1;
          // Labels start beside the step marker, so they never cover it.
          const labelX = self ? from + 50 : from + dir * 20;

          return (
            <g key={`m-${rowY}`}>
              {self ? (
                <path d={`M${from + 14} ${lineY - 6} h30 v14 h-26`} className={cx('edge', item.dashed && 'dashed')} markerEnd={`url(#${arrow})`} />
              ) : (
                <line
                  x1={from + dir * 14}
                  y1={lineY}
                  x2={to - dir * 4}
                  y2={lineY}
                  className={cx('edge', item.dashed && 'dashed')}
                  markerEnd={`url(#${arrow})`}
                />
              )}
              <Step x={from} y={lineY} n={step} state={item.state ?? 'deliver'} r={11} />
              {lines.map((line, i) => (
                <text
                  key={line}
                  x={labelX}
                  y={lineY - 9 - (lines.length - 1 - i) * 14}
                  textAnchor={self || dir > 0 ? 'start' : 'end'}
                  className={cx('msg', 'mono')}
                >
                  {line}
                </text>
              ))}
            </g>
          );
        })}

        {caption && <text x={0} y={H - 6} className={cx('caption')}>{caption}</text>}
      </>
    }>
      {children}
    </Figure>
  );
}
