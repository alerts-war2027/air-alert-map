import { summarizeNotices, maxAlertAge } from './alerts.mjs';

const channel = 'radarrussiia';
const preview = 'https://telegram.me/s/' + channel;
const pollInterval = 45;
const headers = { 'Access-Control-Allow-Origin': '*' };

async function readPage(before) {
  const url = new URL(preview);
  if (before) url.searchParams.set('before', before);
  const response = await fetch(url, { signal: AbortSignal.timeout(8_000) });
  if (!response.ok || !response.headers.get('Content-Type')?.includes('text/html')) {
    throw new Error('Telegram preview is unavailable');
  }
  const posts = [];
  const ids = [];
  let current;
  const rewritten = new HTMLRewriter()
    .on('.tgme_widget_message[data-post]', {
      element(element) {
        const [name, id] = element.getAttribute('data-post').split('/');
        if (name !== channel || !/^\d+$/.test(id)) return;
        current = { id: Number(id), time: null, text: '' };
        ids.push(current.id);
        element.onEndTag(() => {
          if (current?.text && current.time) posts.push(current);
          current = null;
        });
      },
    })
    .on('.tgme_widget_message_text', {
      text(chunk) { if (current) current.text += chunk.text; },
    })
    .on('.tgme_widget_message_text br', {
      element() { if (current) current.text += '\n'; },
    })
    .on('.tgme_widget_message_date time', {
      element(element) {
        if (current) current.time = Date.parse(element.getAttribute('datetime'));
      },
    }).transform(response);
  await rewritten.arrayBuffer();
  if (!ids.length || !posts.length) throw new Error('Telegram preview contains no readable posts');
  return { posts, oldestId: Math.min(...ids) };
}

let snapshotRequest;
async function readTelegram() {
  const posts = new Map();
  const now = Date.now();
  let before;
  for (let page = 0; page < 10; page++) {
    const batch = await readPage(before);
    for (const post of batch.posts) posts.set(post.id, post);
    if (batch.posts.some(post => post.time <= now - maxAlertAge) || before === batch.oldestId) break;
    before = batch.oldestId;
  }
  return {
    updated: new Date().toISOString(),
    channel,
    ...summarizeNotices([...posts.values()], now),
  };
}

export default {
  async fetch(request, _env, ctx) {
    if (new URL(request.url).pathname !== '/alerts' || request.method !== 'GET') {
      return new Response(null, { status: 404, headers });
    }
    const cacheKey = new Request(new URL('/alerts', request.url));
    const cached = await caches.default.match(cacheKey);
    if (cached) return cached;
    try {
      snapshotRequest ??= readTelegram().finally(() => { snapshotRequest = undefined; });
      const snapshot = await snapshotRequest;
      const response = Response.json(snapshot, {
        headers: { ...headers, 'Cache-Control': 'public, max-age=' + pollInterval },
      });
      ctx.waitUntil(caches.default.put(cacheKey, response.clone()));
      return response;
    } catch {
      return Response.json({ error: 'Telegram preview unavailable' }, {
        status: 502,
        headers: { ...headers, 'Cache-Control': 'no-store' },
      });
    }
  },
};
