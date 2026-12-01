import React from 'react';
import Footer from '@theme-original/DocItem/Footer';
import { useDoc } from '@docusaurus/plugin-content-docs/client';
import PageFeedback from '@site/src/components/PageFeedback';

export default function FooterWrapper(props) {
  const { metadata } = useDoc();

  return (
    <>
      <Footer {...props} />
      {!metadata.id.startsWith('reference/api/') && <PageFeedback />}
    </>
  );
}
