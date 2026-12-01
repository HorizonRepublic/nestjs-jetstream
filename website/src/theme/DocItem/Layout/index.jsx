import React from 'react';
import Head from '@docusaurus/Head';
import Layout from '@theme-original/DocItem/Layout';
import useBaseUrl from '@docusaurus/useBaseUrl';
import useDocusaurusContext from '@docusaurus/useDocusaurusContext';
import { useDoc, useSidebarBreadcrumbs } from '@docusaurus/plugin-content-docs/client';
import { toneOf } from '@site/src/theme/sectionTones';

const pageGraph = (site, url, image, schema) => {
  const organization = { '@id': `${site}/#organization` };

  return {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'WebPage',
        '@id': `${url}#webpage`,
        url,
        name: schema.headline,
        description: schema.description,
        inLanguage: 'en',
        isPartOf: { '@id': `${site}/#website` },
      },
      {
        '@type': schema.type ?? 'Article',
        headline: schema.headline,
        description: schema.description,
        image,
        datePublished: schema.datePublished,
        dateModified: schema.dateModified,
        author: organization,
        publisher: organization,
        url,
        mainEntityOfPage: { '@id': `${url}#webpage` },
      },
    ],
  };
};

export default function LayoutWrapper(props) {
  const crumbs = useSidebarBreadcrumbs();
  const { metadata, frontMatter } = useDoc();
  const { siteConfig } = useDocusaurusContext();
  // a preview image per page, generated at build time by scripts/og/generate.mjs
  const image = useBaseUrl(`/img/og/${metadata.id}.png`, { absolute: true });
  const url = `${siteConfig.url}${metadata.permalink}`;
  const schema = frontMatter.schema;

  return (
    <div className="jt-doc" data-tone={toneOf(crumbs?.[0]?.label)}>
      <Head>
        <meta property="og:image" content={image} />
        <meta name="twitter:image" content={image} />
        <link rel="alternate" type="text/markdown" href={`${metadata.permalink.replace(/\/$/, '')}.md`} />
        {schema && (
          <script type="application/ld+json">
            {JSON.stringify(pageGraph(siteConfig.url, url, image, schema))}
          </script>
        )}
      </Head>
      <Layout {...props} />
    </div>
  );
}
