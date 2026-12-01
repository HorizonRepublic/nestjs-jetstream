import React from 'react';
import styles from './styles.module.css';

/** Joins CSS-module class names; unknown names are skipped. */
export const cx = (...names) => names.filter(Boolean).map((name) => styles[name]).join(' ');

/** Approximate rendered width of a short label, for sizing pills and chips. */
export const textWidth = (text, mono = true) => text.length * (mono ? 7.3 : 6.9);

export const arrowMarker = (id, colour) => (
  <marker id={id} viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
    <path d="M0 0 L10 5 L0 10 z" style={{ fill: colour }} />
  </marker>
);

/** A rounded label in a message state's colours. */
export const Pill = ({ x, y, text, state, mono = true, anchor = 'middle' }) => {
  const w = textWidth(text, mono) + 18;
  const left = anchor === 'middle' ? x - w / 2 : x;

  return (
    <g className={cx(state)}>
      <rect x={left} y={y - 12} width={w} height={24} rx={12} className={cx('backing')} />
      <rect x={left} y={y - 12} width={w} height={24} rx={12} className={cx('stateFill')} />
      <text x={left + w / 2} y={y + 4} textAnchor="middle" className={cx('stateText', mono && 'mono')}>
        {text}
      </text>
    </g>
  );
};

/** A numbered step marker. */
export const Step = ({ x, y, n, state, r = 13 }) => (
  <g className={cx(state)}>
    <circle cx={x} cy={y} r={r} className={cx('backing')} />
    <circle cx={x} cy={y} r={r} className={cx('stateFill')} />
    <text x={x} y={y + 4} textAnchor="middle" className={cx('stateText', 'mono')}>
      {n}
    </text>
  </g>
);
