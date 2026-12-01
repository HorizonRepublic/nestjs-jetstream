import React from 'react';
import CodeBlock from '@theme/CodeBlock';
import rootPkg from '../../../../package.json';
import { projectLinks } from '../../../../tools/docs/project-links.mjs';
import styles from './styles.module.css';

const REPO = projectLinks(rootPkg).repoUrl;

export default function Example({ dir, children }) {
  return (
    <aside className={styles.example}>
      <p className={styles.head}>
        <span className={styles.label}>Runnable example</span>
        <a href={`${REPO}/tree/main/examples/${dir}`}>examples/{dir}</a>
      </p>
      {children && <div className={styles.body}>{children}</div>}
      <CodeBlock language="bash">
        {`# in a clone of the repository, with \`docker compose up -d\` running NATS\nnpx tsx --tsconfig examples/tsconfig.json examples/${dir}/main.ts`}
      </CodeBlock>
    </aside>
  );
}
