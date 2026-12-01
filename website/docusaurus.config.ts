import { themes as prismThemes } from 'prism-react-renderer';
import type { Config } from '@docusaurus/types';
import type * as Preset from '@docusaurus/preset-classic';
import npm2yarn from '@docusaurus/remark-plugin-npm2yarn';
import rehypeJetstream from './src/plugins/rehype-jetstream.mjs';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import rootPkg from '../package.json';
import { DocsFacts } from '../tools/docs/docs-facts.mjs';

const SITE_URL = 'https://nestjs-jetstream.horizon-republic.dev';
const VERSION: string = rootPkg.version;
const [MAJOR, MINOR] = VERSION.split('.');
const DAY_MS = 86_400_000;
// The release bar hides itself 30 days after the release date Release Please wrote to the changelog.
const RELEASED = readFileSync(resolve(process.cwd(), '../CHANGELOG.md'), 'utf8').match(
  new RegExp(`^## \\[${VERSION.replaceAll('.', '\\.')}\\]\\([^)]*\\) \\((\\d{4}-\\d{2}-\\d{2})\\)`, 'm'),
)?.[1];
const BAR_EXPIRES = RELEASED === undefined ? 0 : Date.parse(RELEASED) + 30 * DAY_MS;
const SHOW_BAR = Date.now() < BAR_EXPIRES;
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
  customFields: { announcementExpires: BAR_EXPIRES },
  future: { v4: { removeLegacyPostBuildHeadAttribute: true }, faster: true },
  onBrokenLinks: 'throw',
  baseUrlIssueBanner: false,
  markdown: {
    hooks: { onBrokenMarkdownLinks: 'throw' },
  },
  i18n: { defaultLocale: 'en', locales: ['en'] },
  clientModules: ['./src/clientModules/diagramZoom.js'],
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
  plugins: [
    ['docusaurus-plugin-llms', { generateMarkdownFiles: true }],
    './plugins/github-data.mjs',
    './plugins/font-preload.mjs',
    // Runs after the theme's own bar script, so an expired bar starts hidden like a dismissed one.
    () => ({
      name: 'announcement-expiry',
      injectHtmlTags: () => ({
        preBodyTags: [
          `<script>if (Date.now() > ${BAR_EXPIRES}) document.documentElement.setAttribute('data-announcement-bar-initially-dismissed', 'true');</script>`,
        ],
      }),
    }),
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
    { tagName: 'link', attributes: { rel: 'icon', type: 'image/png', sizes: '16x16', href: '/favicon-16.png' } },
    { tagName: 'link', attributes: { rel: 'icon', type: 'image/png', sizes: '32x32', href: '/favicon-32.png' } },
    { tagName: 'link', attributes: { rel: 'icon', type: 'image/png', sizes: '48x48', href: '/favicon-48.png' } },
    { tagName: 'link', attributes: { rel: 'icon', type: 'image/png', sizes: '96x96', href: '/favicon-96.png' } },
    { tagName: 'link', attributes: { rel: 'icon', type: 'image/png', sizes: '192x192', href: '/favicon-192.png' } },
    { tagName: 'link', attributes: { rel: 'icon', type: 'image/png', sizes: '512x512', href: '/favicon-512.png' } },
    { tagName: 'link', attributes: { rel: 'icon', type: 'image/svg+xml', href: '/favicon.svg' } },
    { tagName: 'link', attributes: { rel: 'shortcut icon', type: 'image/x-icon', href: '/favicon.ico' } },
    {
      tagName: 'link',
      attributes: {
        rel: 'alternate',
        type: 'application/atom+xml',
        title: 'nestjs-jetstream releases',
        href: 'https://github.com/HorizonRepublic/nestjs-jetstream/releases.atom',
      },
    },
    { tagName: 'link', attributes: { rel: 'apple-touch-icon', sizes: '180x180', href: '/apple-touch-icon.png' } },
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
            logo: `${SITE_URL}/favicon-512.png`,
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
    ...(SHOW_BAR
      ? {
          announcementBar: {
            id: `release-${VERSION}`,
            content: `nestjs-jetstream ${VERSION} is out. <a href="/docs/reference/release-notes#v${MAJOR}${MINOR}">See what's new</a>`,
            isCloseable: true,
          },
        }
      : {}),
    metadata: [
      { name: 'google-site-verification', content: 'wuC1grxtPowMVSi5W2hFEB2W_rRe4bhOA-xaynJNKbg' },
      { property: 'og:site_name', content: 'nestjs-jetstream' },
      { name: 'twitter:card', content: 'summary_large_image' },
    ],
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

/** Facts are read from their sources once per build and rendered into every page. */
export default async function createConfig(): Promise<Config> {
  const facts = await DocsFacts.load(resolve(process.cwd(), '..'));

  return {
    ...config,
    customFields: { ...config.customFields, facts: Object.fromEntries(facts.entries()) },
    markdown: {
      ...config.markdown,
      preprocessor: ({ filePath, fileContent }) => facts.render(fileContent, filePath),
      // Front matter is parsed from the raw file, before the preprocessor runs.
      parseFrontMatter: async (params) =>
        params.defaultParseFrontMatter({
          ...params,
          fileContent: facts.render(params.fileContent, params.filePath),
        }),
    },
  };
}
