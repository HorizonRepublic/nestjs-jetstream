import { readFileSync } from 'node:fs';

import { projectLinks } from '../../tools/docs/project-links.mjs';

const rootPkg = JSON.parse(readFileSync(new URL('../../package.json', import.meta.url), 'utf8'));
const REPO = new URL(projectLinks(rootPkg).repoUrl).pathname.slice(1);

const request = async (path) => {
  const headers = { Accept: 'application/vnd.github+json', 'User-Agent': 'nestjs-jetstream-docs' };

  if (process.env.GITHUB_TOKEN) headers.Authorization = `Bearer ${process.env.GITHUB_TOKEN}`;

  const response = await fetch(`https://api.github.com/${path}`, { headers, signal: AbortSignal.timeout(10_000) });

  if (!response.ok) throw new Error(`GitHub API ${path}: ${response.status}`);

  return response.json();
};

const isBot = (user) => user.type === 'Bot' || user.login.endsWith('[bot]');

export default function githubDataPlugin() {
  return {
    name: 'github-data',
    async loadContent() {
      try {
        const [repo, contributors] = await Promise.all([
          request(`repos/${REPO}`),
          request(`repos/${REPO}/contributors?per_page=100`),
        ]);

        return {
          stars: repo.stargazers_count,
          contributors: contributors
            .filter((user) => !isBot(user))
            .map(({ login, avatar_url, html_url, contributions }) => ({ login, avatar: avatar_url, url: html_url, contributions })),
        };
      } catch (error) {
        console.warn(`[github-data] ${error.message}; building without stars and contributors`);

        return { stars: null, contributors: [] };
      }
    },
    async contentLoaded({ content, actions }) {
      actions.setGlobalData(content);
    },
  };
}
