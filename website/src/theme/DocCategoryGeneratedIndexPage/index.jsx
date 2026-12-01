import React from 'react';
import Head from '@docusaurus/Head';
import Page from '@theme-original/DocCategoryGeneratedIndexPage';
import { toneOf } from '@site/src/theme/sectionTones';

export default function PageWrapper(props) {
  return (
    <div className="jt-doc" data-tone={toneOf(props.categoryGeneratedIndex.title)}>
      <Head>
        <meta name="robots" content="noindex, follow" />
      </Head>
      <Page {...props} />
    </div>
  );
}
