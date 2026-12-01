import React from 'react';
import styles from './styles.module.css';

export default function Since({ v }) {
  return (
    <span className={styles.since} title={`Available since v${v}`}>
      since v{v}
    </span>
  );
}
