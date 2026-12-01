import React from 'react';
import Figure from './Figure';
import { Pill, Step, cx } from './draw';

const W = 760;
const ROW = 76;
const LABEL_W = 176;
const SLOT = 132;

/** One lane per consumer: its own attempts, the pause between them and how it settled. */
export default function Lanes({ id, title, lanes, caption, children }) {
  const H = lanes.length * ROW + 46;

  return (
    <Figure id={id} title={title} width={W} height={H} svg={
      <>
        {lanes.map((lane, row) => {
          const y = 34 + row * ROW;

          return (
            <g key={lane.title}>
              {row > 0 && <line x1={0} y1={y - ROW / 2} x2={W} y2={y - ROW / 2} className={cx('axis')} strokeDasharray="2 6" />}
              <text x={0} y={y - 4} className={cx('title')}>{lane.title}</text>
              <text x={0} y={y + 15} className={cx('sub', 'mono')}>{lane.sub}</text>

              {lane.attempts.map((attempt, i) => {
                const x = LABEL_W + 20 + i * SLOT;
                const next = x + SLOT;

                return (
                  <g key={i}>
                    {i < lane.attempts.length - 1 && (
                      <g className={cx('redeliver')}>
                        <line x1={x + 16} y1={y} x2={next - 16} y2={y} className={cx('stateLine', 'waiting')} />
                        <Pill x={(x + next) / 2} y={y - 22} text={lane.waits[i]} state="redeliver" />
                      </g>
                    )}
                    <Step x={x} y={y} n={i + 1} state={attempt.state} r={15} />
                    <text x={x} y={y + 34} textAnchor="middle" className={cx('stateText', 'mono', attempt.state)}>
                      {attempt.label}
                    </text>
                  </g>
                );
              })}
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
