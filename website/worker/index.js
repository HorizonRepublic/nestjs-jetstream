import rootPkg from '../../package.json';
import { projectLinks } from '../../tools/docs/project-links.mjs';

const SITE = projectLinks(rootPkg).siteUrl;
const MAX_BODY = 2048;

const reply = (status, body) =>
  new Response(body === undefined ? null : JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
  });

const parseFeedback = (raw) => {
  const { page, helpful, comment } = JSON.parse(raw);

  if (typeof page !== 'string' || !page.startsWith('/docs') || page.length > 96) return null;
  if (typeof helpful !== 'boolean') return null;
  if (comment !== undefined && (typeof comment !== 'string' || comment.length > 1000)) return null;

  return { page, helpful, comment: comment ?? '' };
};

const feedback = async (request, env) => {
  if (request.method !== 'POST') return reply(405, { error: 'method not allowed' });

  const origin = request.headers.get('Origin');

  if (origin !== null && origin !== SITE && !origin.startsWith('http://localhost')) {
    return reply(403, { error: 'forbidden' });
  }

  const ip = request.headers.get('CF-Connecting-IP') ?? 'unknown';
  const { success } = await env.FEEDBACK_LIMIT.limit({ key: ip });

  if (!success) return reply(429, { error: 'too many requests' });

  const raw = await request.text();

  if (raw.length > MAX_BODY) return reply(413, { error: 'too large' });

  let vote;

  try {
    vote = parseFeedback(raw);
  } catch {
    vote = null;
  }

  if (vote === null) return reply(400, { error: 'invalid feedback' });

  env.FEEDBACK.writeDataPoint({
    indexes: [vote.page],
    blobs: [vote.page, vote.helpful ? 'yes' : 'no', vote.comment],
    doubles: [vote.helpful ? 1 : 0],
  });

  return reply(204);
};

/** Whether the client asks for Markdown before HTML, as some LLM agents do. */
const prefersMarkdown = (accept) => {
  const types = (accept ?? '').split(',').map((part) => part.split(';')[0].trim());
  const markdown = types.indexOf('text/markdown');
  const html = types.indexOf('text/html');

  return markdown !== -1 && (html === -1 || markdown < html);
};

/** Points a Markdown copy at its HTML page, so search engines index only the page. */
const canonicalLink = (pathname) => `<${SITE}${pathname.replace(/\.md$/, '').replace(/\/$/, '')}>; rel="canonical"`;

const docsPage = async (request, env, url) => {
  if (!url.pathname.endsWith('.md') && prefersMarkdown(request.headers.get('Accept'))) {
    const markdown = await env.ASSETS.fetch(new URL(`${url.pathname.replace(/\/$/, '')}.md`, url));

    if (markdown.ok) {
      const response = new Response(markdown.body, markdown);

      response.headers.set('Content-Type', 'text/markdown; charset=utf-8');
      response.headers.set('Vary', 'Accept');
      response.headers.set('Link', canonicalLink(url.pathname));

      return response;
    }
  }

  const page = await env.ASSETS.fetch(request);
  const response = new Response(page.body, page);

  response.headers.append('Vary', 'Accept');

  if (page.ok && url.pathname.endsWith('.md')) response.headers.set('Link', canonicalLink(url.pathname));

  return response;
};

export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    if (url.pathname === '/api/feedback') return feedback(request, env);
    if (url.pathname.startsWith('/docs')) return docsPage(request, env, url);

    return reply(404, { error: 'not found' });
  },
};
