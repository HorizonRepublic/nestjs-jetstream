import React from 'react';
import styles from './styles.module.css';

/** A diagram's frame: the drawing, plus its text version for screen readers, agents and the .md copy. */
export default function Figure({ id, title, width, height, children, svg }) {
  return (
    <figure className={`${styles.figure} jt-zoomable`}>
      <svg
        className={styles.svg}
        viewBox={`0 0 ${width} ${height}`}
        role="img"
        aria-labelledby={`${id}-title`}
        aria-describedby={`${id}-desc`}
      >
        <title id={`${id}-title`}>{title}</title>
        {svg}
      </svg>
      <figcaption id={`${id}-desc`} className={styles.srOnly}>
        {children}
      </figcaption>
    </figure>
  );
}
