import React from 'react';
import Figure from './Figure';
import { Pill, arrowMarker, cx, textWidth } from './draw';

const W = 760;
const COL = W / 2;
const ROW = 66;
const Q = { w: 196, h: 34 };

/**
 * Side-by-side chains of yes/no questions. Each chain is
 * `{ start, decisions: [{ question, yes: { label, state } }], otherwise: { label, state } }`:
 * "yes" leaves to the right, "no" falls to the next question.
 */
export default function DecisionChain({ id, title, chains, caption, children }) {
  const depth = Math.max(...chains.map((chain) => chain.decisions.length));
  const H = 58 + (depth + 1) * ROW + 30;
  const arrow = `${id}-arrow`;

  return (
    <Figure id={id} title={title} width={W} height={H} svg={
      <>
        <defs>{arrowMarker(arrow, 'var(--jt-fg-3)')}</defs>

        {chains.map((chain, c) => {
          const x0 = c * COL + 8;
          const qx = x0 + Q.w / 2;
          const rowY = (i) => 58 + i * ROW;

          return (
            <g key={chain.start}>
              <rect x={x0} y={0} width={Q.w} height={40} rx={12} className={cx('card')} />
              <text x={qx} y={25} textAnchor="middle" className={cx('title')}>{chain.start}</text>
              <line x1={qx} y1={40} x2={qx} y2={rowY(0) - 3} className={cx('edge')} markerEnd={`url(#${arrow})`} />

              {chain.decisions.map((decision, i) => {
                const y = rowY(i);
                const outX = x0 + Q.w + 34;

                return (
                  <g key={decision.question}>
                    <rect x={x0} y={y} width={Q.w} height={Q.h} rx={Q.h / 2} className={cx('question')} />
                    <text x={qx} y={y + 21} textAnchor="middle" className={cx('msg', 'mono')} style={{ fontSize: 12.5 }}>
                      {decision.question}
                    </text>
                    <line x1={x0 + Q.w} y1={y + Q.h / 2} x2={outX - 3} y2={y + Q.h / 2} className={cx('edge')} markerEnd={`url(#${arrow})`} />
                    <text x={x0 + Q.w + 8} y={y + Q.h / 2 - 6} className={cx('tick')}>yes</text>
                    <Pill x={outX} y={y + Q.h / 2} text={decision.yes.label} state={decision.yes.state} anchor="start" />
                    <line x1={qx} y1={y + Q.h} x2={qx} y2={rowY(i + 1) - 3} className={cx('edge')} markerEnd={`url(#${arrow})`} />
                    <text x={qx + 8} y={y + Q.h + 20} className={cx('tick')}>no</text>
                  </g>
                );
              })}

              <Pill
                x={qx - (textWidth(chain.otherwise.label) + 18) / 2}
                y={rowY(chain.decisions.length) + Q.h / 2}
                text={chain.otherwise.label}
                state={chain.otherwise.state}
                anchor="start"
              />
            </g>
          );
        })}

        {caption && <text x={8} y={H - 6} className={cx('caption')}>{caption}</text>}
      </>
    }>
      {children}
    </Figure>
  );
}
