import { themes as prismThemes } from 'prism-react-renderer';
import type { Config } from '@docusaurus/types';
import type * as Preset from '@docusaurus/preset-classic';
import npm2yarn from '@docusaurus/remark-plugin-npm2yarn';
import rehypeJetstream from './src/plugins/rehype-jetstream.mjs';
import { readFileSync } from 'node:fs';

const SITE_URL = 'https://nestjs-jetstream.horizon-republic.dev';
const VERSION: string = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')).version;
const [MAJOR, MINOR] = VERSION.split('.');
// Set only by the deploy build, so local and preview builds count nothing.
const ANALYTICS_TOKEN = (process.env.CF_WEB_ANALYTICS_TOKEN ?? '').trim();

const config: Config = {
  title: 'nestjs-jetstream',
  tagline: 'Durable events, broadcast, ordered delivery and RPC for NestJS, backed by NATS JetStream',
  favicon: 'favicon.ico',
  url: SITE_URL,
  baseUrl: '/',
  organizationName: 'HorizonRepublic',
  projectName: 'nestjs-jetstream',
  trailingSlash: false,
  onBrokenLinks: 'throw',
  baseUrlIssueBanner: false,
  markdown: {
    mermaid: true,
    hooks: { onBrokenMarkdownLinks: 'throw' },
  },
  i18n: { defaultLocale: 'en', locales: ['en'] },
  clientModules: ['./src/clientModules/mermaidZoom.js'],
  presets: [
    [
      'classic',
      {
        docs: {
          sidebarPath: './sidebars.ts',
          editUrl: 'https://github.com/HorizonRepublic/nestjs-jetstream/tree/main/website/',
          showLastUpdateTime: true,
          showLastUpdateAuthor: true,
          remarkPlugins: [[npm2yarn, { sync: true, converters: ['pnpm', 'yarn'] }]],
          rehypePlugins: [rehypeJetstream],
        },
        blog: false,
        theme: { customCss: './src/css/custom.css' },
        sitemap: {
          lastmod: 'date',
          changefreq: null,
          priority: null,
          filename: 'sitemap.xml',
          // The generated API reference carries `noindex` and the plugin drops
          // those on its own; /404 has no such tag and has to be named. Category
          // indexes are link lists, and development pages are for contributors.
          ignorePatterns: ['/404', '/docs/category/**', '/docs/development/**'],
        },
      } satisfies Preset.Options,
    ],
  ],
  themes: [
    '@docusaurus/theme-mermaid',
    [
      '@cmfcmf/docusaurus-search-local',
      {
        language: ['en'],
        indexBlog: false,
      },
    ],
  ],
  plugins: [
    ['docusaurus-plugin-llms', { generateMarkdownFiles: true }],
    './plugins/github-data.mjs',
  ],
  headTags: [
    ...(ANALYTICS_TOKEN === ''
      ? []
      : [
          {
            tagName: 'script',
            attributes: {
              defer: 'true',
              src: 'https://static.cloudflareinsights.com/beacon.min.js',
              'data-cf-beacon': JSON.stringify({ token: ANALYTICS_TOKEN }),
            },
          },
        ]),
    { tagName: 'link', attributes: { rel: 'icon', type: 'image/svg+xml', sizes: 'any', href: '/img/favicon.svg' } },
    { tagName: 'link', attributes: { rel: 'icon', type: 'image/png', sizes: '48x48', href: '/img/favicon-48.png' } },
    { tagName: 'link', attributes: { rel: 'icon', type: 'image/png', sizes: '96x96', href: '/img/favicon-96.png' } },
    { tagName: 'link', attributes: { rel: 'icon', type: 'image/png', sizes: '192x192', href: '/img/favicon-192.png' } },
    { tagName: 'link', attributes: { rel: 'icon', type: 'image/png', sizes: '512x512', href: '/img/favicon-512.png' } },
    {
      tagName: 'link',
      attributes: {
        rel: 'alternate',
        type: 'application/atom+xml',
        title: 'nestjs-jetstream releases',
        href: 'https://github.com/HorizonRepublic/nestjs-jetstream/releases.atom',
      },
    },
    { tagName: 'link', attributes: { rel: 'apple-touch-icon', sizes: '180x180', href: '/img/apple-touch-icon.png' } },
    {
      tagName: 'script',
      attributes: { type: 'application/ld+json' },
      innerHTML: JSON.stringify({
        '@context': 'https://schema.org',
        '@graph': [
          {
            '@type': 'Organization',
            '@id': `${SITE_URL}/#organization`,
            name: 'Horizon Republic',
            url: SITE_URL,
            logo: `${SITE_URL}/img/favicon-512.png`,
            sameAs: ['https://github.com/HorizonRepublic'],
          },
          {
            '@type': 'WebSite',
            '@id': `${SITE_URL}/#website`,
            name: 'nestjs-jetstream',
            alternateName: ['NestJS JetStream', '@horizon-republic/nestjs-jetstream', 'nestjs-jetstream.horizon-republic.dev'],
            description:
              'A NATS JetStream transport for NestJS microservices: durable events, broadcast, ordered delivery, RPC and dead letters.',
            url: SITE_URL,
            inLanguage: 'en',
            publisher: { '@id': `${SITE_URL}/#organization` },
          },
        ],
      }),
    },
  ],
  themeConfig: {
    image: 'img/og-image.png',
    announcementBar: {
      id: `release-${VERSION}`,
      content: `nestjs-jetstream ${VERSION} is out. <a href="/docs/reference/release-notes#v${MAJOR}${MINOR}">See what's new</a>`,
      isCloseable: true,
    },
    metadata: [
      { name: 'google-site-verification', content: 'wuC1grxtPowMVSi5W2hFEB2W_rRe4bhOA-xaynJNKbg' },
      { property: 'og:site_name', content: 'nestjs-jetstream' },
      { name: 'twitter:card', content: 'summary_large_image' },
    ],
    mermaid: {
      theme: { light: 'neutral', dark: 'dark' },
      options: {
        securityLevel: 'loose',
        // Layout is measured with these fonts, so set them here, not in CSS.
        fontFamily: '"Inter Variable", "Inter", ui-sans-serif, system-ui, sans-serif',
        themeVariables: { fontFamily: '"Inter Variable", "Inter", ui-sans-serif, system-ui, sans-serif', fontSize: '14px' },
        flowchart: {
          curve: 'basis',
          padding: 18,
          nodeSpacing: 50,
          rankSpacing: 60,
          htmlLabels: true,
          useMaxWidth: false,
        },
        sequence: {
          actorMargin: 60,
          boxMargin: 12,
          messageMargin: 40,
          mirrorActors: false,
          showSequenceNumbers: true,
          actorFontSize: 14,
          messageFontSize: 14,
          noteFontSize: 13,
          useMaxWidth: false,
        },
      },
    },
    colorMode: {
      defaultMode: 'light',
      disableSwitch: false,
      respectPrefersColorScheme: true,
    },
    navbar: {
      title: 'nestjs-jetstream',
      items: [
        { to: '/docs/', label: 'Docs', position: 'left', activeBaseRegex: '/docs(?!/reference/api)' },
        { to: '/docs/reference/api', label: 'API Reference', position: 'left', activeBaseRegex: '/docs/reference/api' },
        { href: 'https://github.com/HorizonRepublic/nestjs-jetstream/releases', label: 'Changelog', position: 'right' },
        { href: 'https://www.npmjs.com/package/@horizon-republic/nestjs-jetstream', label: 'npm', position: 'right' },
        { href: 'https://github.com/HorizonRepublic/nestjs-jetstream', label: 'GitHub', position: 'right' },
      ],
    },
    footer: {
      style: 'dark',
      links: [
        {
          title: 'Docs',
          items: [
            { label: 'Start', to: '/docs/getting-started/installation' },
            { label: 'Delivery patterns', to: '/docs/patterns/events' },
            { label: 'Reference', to: '/docs/reference/module-configuration' },
          ],
        },
        {
          title: 'Community',
          items: [
            { label: 'GitHub', href: 'https://github.com/HorizonRepublic/nestjs-jetstream' },
            { label: 'Issues', href: 'https://github.com/HorizonRepublic/nestjs-jetstream/issues' },
            { label: 'Discussions', href: 'https://github.com/HorizonRepublic/nestjs-jetstream/discussions' },
          ],
        },
        {
          title: 'More',
          items: [
            { label: 'npm', href: 'https://www.npmjs.com/package/@horizon-republic/nestjs-jetstream' },
            { label: 'Changelog', href: 'https://github.com/HorizonRepublic/nestjs-jetstream/releases' },
          ],
        },
      ],
      copyright: `Copyright © ${new Date().getFullYear()} Horizon Republic. MIT License.${ANALYTICS_TOKEN === '' ? '' : ' Visits are counted with Cloudflare Web Analytics, without cookies.'}`,
    },
    prism: {
      theme: prismThemes.github,
      darkTheme: prismThemes.vsDark,
      additionalLanguages: ['bash', 'json', 'yaml'],
    },
  } satisfies Preset.ThemeConfig,
};

export default config;
