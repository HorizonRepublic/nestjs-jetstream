import React from 'react';
import Figure from './Figure';
import styles from './styles.module.css';

const W = 760;
const H = 240;
const AXIS_Y = 96;
const X0 = 48;
const X1 = 560;
const R = 17;

const cx = (...names) => names.filter(Boolean).map((name) => styles[name]).join(' ');

/** Attempts on a square-root time scale: growing pauses stay visible, the first one included. */
export default function RetryTimeline({ delays = [2, 10, 30, 60], children }) {
  const times = delays.reduce((acc, delay) => [...acc, acc.at(-1) + delay], [0]);
  const total = times.at(-1);
  const x = (t) => X0 + Math.sqrt(t / total) * (X1 - X0);
  const last = times.length - 1;

  return (
    <Figure
      id="retry-timeline"
      title={`A failing handler is tried ${times.length} times, then dead-lettered`}
      width={W}
      height={H}
      svg={
        <>
          <defs>
            <marker id="retry-timeline-arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto">
              <path d="M0 0 L10 5 L0 10 z" className={cx('dlq')} style={{ fill: 'var(--state)' }} />
            </marker>
          </defs>

          <text x={X0 - R} y={22} className={cx('sub')}>
            delivery attempts
          </text>

          {times.slice(1).map((t, i) => {
            const from = x(times[i]) + R;
            const to = x(t) - R;
            const mid = (from + to) / 2;
            const label = `+${delays[i]} s`;
            const pill = label.length * 7.4 + 14;

            return (
              <g key={t} className={cx('redeliver')}>
                <line x1={from} y1={AXIS_Y} x2={to} y2={AXIS_Y} className={cx('stateLine', 'waiting')} />
                <rect x={mid - pill / 2} y={AXIS_Y - 44} width={pill} height={22} rx={11} className={cx('stateFill')} />
                <text x={mid} y={AXIS_Y - 29} textAnchor="middle" className={cx('stateText', 'mono')}>
                  {label}
                </text>
              </g>
            );
          })}

          {times.map((t, i) => {
            const state = i === last ? 'dlq' : 'redeliver';

            return (
              <g key={t} className={cx(state)}>
                <circle cx={x(t)} cy={AXIS_Y} r={R} className={cx('stateFill')} />
                <text x={x(t)} y={AXIS_Y + 4.5} textAnchor="middle" className={cx('stateText', 'mono')} style={{ fontSize: 13 }}>
                  {i + 1}
                </text>
                <text x={x(t)} y={AXIS_Y + 40} textAnchor="middle" className={cx('sub')}>
                  throws
                </text>
                <text x={x(t)} y={AXIS_Y + 58} textAnchor="middle" className={cx('stateText', 'mono')}>
                  {i === last ? 'term' : 'nak'}
                </text>
                <text x={x(t)} y={AXIS_Y + 86} textAnchor="middle" className={cx('tick')}>
                  {t} s
                </text>
              </g>
            );
          })}

          <g className={cx('dlq')}>
            <line
              x1={X1 + R}
              y1={AXIS_Y}
              x2={612}
              y2={AXIS_Y}
              className={cx('stateLine')}
              markerEnd="url(#retry-timeline-arrow)"
            />
            <rect x={616} y={AXIS_Y - 46} width={128} height={92} rx={12} className={cx('stateFill')} />
            <text x={632} y={AXIS_Y - 20} className={cx('stateText')} style={{ fontSize: 14 }}>
              Dead letter
            </text>
            {['DLQ stream', 'onDeadLetter?', 'msg.term()'].map((line, i) => (
              <text key={line} x={632} y={AXIS_Y + 2 + i * 17} className={cx('sub', 'mono')}>
                {line}
              </text>
            ))}
          </g>

          <text x={X0 - R} y={H - 8} className={cx('caption')}>
            {`Defaults: max_deliver ${times.length}, retry ${delays.join(' s · ')} s. About ${total} s from the first attempt to the DLQ.`}
          </text>
        </>
      }
    >
      {children}
    </Figure>
  );
}
