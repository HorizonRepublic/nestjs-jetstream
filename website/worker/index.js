const SITE = 'https://nestjs-jetstream.horizon-republic.dev';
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

export default {
  async fetch(request, env) {
    const { pathname } = new URL(request.url);

    if (pathname === '/api/feedback') return feedback(request, env);

    return reply(404, { error: 'not found' });
  },
};
