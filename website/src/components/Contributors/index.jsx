import React from 'react';
import { usePluginData } from '@docusaurus/useGlobalData';
import styles from './styles.module.css';

export default function Contributors() {
  const { contributors } = usePluginData('github-data');

  if (contributors.length === 0) return null;

  return (
    <ul className={styles.wall}>
      {contributors.map(({ login, avatar, url, contributions }) => (
        <li key={login}>
          <a href={url} target="_blank" rel="noopener noreferrer" title={`@${login}: ${contributions} commits`}>
            <img src={`${avatar}&s=96`} alt={`@${login}`} width={48} height={48} loading="lazy" decoding="async" />
            <span>@{login}</span>
          </a>
        </li>
      ))}
    </ul>
  );
}
