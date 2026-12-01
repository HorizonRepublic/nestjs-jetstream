import React, { useEffect, useRef, useState } from 'react';
import useDocusaurusContext from '@docusaurus/useDocusaurusContext';
import { useDoc } from '@docusaurus/plugin-content-docs/client';
import styles from './styles.module.css';

const assistantLinks = (mdUrl) => {
  const prompt = encodeURIComponent(`Read ${mdUrl} and answer my questions about it.`);

  return [
    { label: 'Open in ChatGPT', href: `https://chatgpt.com/?hints=search&q=${prompt}` },
    { label: 'Open in Claude', href: `https://claude.ai/new?q=${prompt}` },
  ];
};

export default function PageActions() {
  const { metadata } = useDoc();
  const { siteConfig } = useDocusaurusContext();
  const [status, setStatus] = useState('idle');
  const menu = useRef(null);

  useEffect(() => {
    const close = (event) => {
      if (menu.current?.open && !menu.current.contains(event.target)) menu.current.open = false;
    };

    document.addEventListener('click', close);

    return () => document.removeEventListener('click', close);
  }, []);

  if (metadata.id.startsWith('reference/api/')) return null;

  // The docs index has a trailing-slash permalink (/docs/); its copy is /docs.md.
  const mdPath = `${metadata.permalink.replace(/\/$/, '')}.md`;
  const mdUrl = `${siteConfig.url}${mdPath}`;

  const copy = async () => {
    try {
      const response = await fetch(mdPath);

      if (!response.ok) throw new Error(String(response.status));
      await navigator.clipboard.writeText(await response.text());
      setStatus('copied');
    } catch {
      setStatus('failed');
    }

    setTimeout(() => setStatus('idle'), 2000);
  };

  const label = { idle: 'Copy page', copied: 'Copied', failed: 'Copy failed' }[status];

  return (
    <div className={styles.actions} data-pagefind-ignore="all">
      <button type="button" className={styles.copy} onClick={copy}>
        {label}
      </button>
      <details ref={menu} className={styles.more}>
        <summary aria-label="More page actions" />
        <ul className={styles.menu}>
          <li>
            <a href={mdPath}>View as Markdown</a>
          </li>
          {assistantLinks(mdUrl).map(({ label: text, href }) => (
            <li key={href}>
              <a href={href} target="_blank" rel="noopener noreferrer">
                {text}
              </a>
            </li>
          ))}
        </ul>
      </details>
    </div>
  );
}
