import React, { useState } from 'react';
import useDocusaurusContext from '@docusaurus/useDocusaurusContext';
import { useDoc } from '@docusaurus/plugin-content-docs/client';
import rootPkg from '../../../../package.json';
import { projectLinks } from '../../../../tools/docs/project-links.mjs';
import styles from './styles.module.css';

const ISSUES = `${projectLinks(rootPkg).repoUrl}/issues/new`;

const send = (page, helpful, comment) =>
  fetch('/api/feedback', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ page, helpful, comment }),
  }).then((response) => {
    if (!response.ok) throw new Error(String(response.status));
  });

export default function PageFeedback() {
  const { metadata } = useDoc();
  const { siteConfig } = useDocusaurusContext();
  const [state, setState] = useState('ask');
  const [comment, setComment] = useState('');

  const page = metadata.permalink;
  const issueUrl = `${ISSUES}?${new URLSearchParams({
    title: `Docs: ${metadata.title}`,
    labels: 'documentation',
    body: `Page: ${siteConfig.url}${page}\n\nWhat is wrong or missing?\n`,
  })}`;

  const vote = (helpful) => {
    if (helpful) {
      send(page, true).then(() => setState('thanks'), () => setState('failed'));
    } else {
      setState('comment');
    }
  };

  const submit = (event) => {
    event.preventDefault();
    send(page, false, comment.trim().slice(0, 1000)).then(() => setState('thanks'), () => setState('failed'));
  };

  return (
    <div className={styles.feedback}>
      {state === 'ask' && (
        <div className={styles.row}>
          <span>Was this page helpful?</span>
          <button type="button" onClick={() => vote(true)}>Yes</button>
          <button type="button" onClick={() => vote(false)}>No</button>
        </div>
      )}
      {state === 'comment' && (
        <form className={styles.form} onSubmit={submit}>
          <label htmlFor="jt-feedback">What was missing or unclear? (optional)</label>
          <textarea id="jt-feedback" rows={3} maxLength={1000} value={comment} onChange={(event) => setComment(event.target.value)} />
          <button type="submit">Send</button>
        </form>
      )}
      {state === 'thanks' && <p className={styles.note}>Thanks for the feedback.</p>}
      {state === 'failed' && <p className={styles.note}>Could not send the feedback. You can open an issue instead.</p>}
      <a className={styles.issue} href={issueUrl} target="_blank" rel="noopener noreferrer">
        Report an issue with this page
      </a>
    </div>
  );
}
