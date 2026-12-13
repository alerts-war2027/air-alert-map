import { summarizeNotices, maxAlertAge, listClears } from './alerts.mjs';
import { extractTracks, trackChannels, onePageChannels, trackAge, dropCleared } from './drones.mjs';

const channel = 'radarrussiia';
const pollInterval = 45;
const headers = { 'Access-Control-Allow-Origin': '*' };

async function readPage(before, from = channel) {
  const url = new URL('https://telegram.me/s/' + from);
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
        if (name.toLowerCase() !== from.toLowerCase() || !/^\d+$/.test(id)) return;
        current = { channel: from, id: Number(id), time: null, text: '' };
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

// Other public channels: up to 2 preview pages each (1 for onePageChannels; Workers allow 50 subrequests), until posts are older than the track window.
// A channel that fails or has nothing recent only drops its own tracks.
async function readChannel(name, now) {
  const posts = [];
  let before;
  for (let page = 0; page < (onePageChannels.has(name) ? 1 : 2); page++) {
    const batch = await readPage(before, name);
    posts.push(...batch.posts);
    if (batch.posts.some(post => post.time <= now - trackAge) || before === batch.oldestId) break;
    before = batch.oldestId;
  }
  return posts;
}

let snapshotRequest;
async function readTelegram() {
  const posts = new Map();
  const now = Date.now();
  const others = Promise.allSettled(trackChannels.filter(name => name !== channel).map(name => readChannel(name, now)));
  let before;
  for (let page = 0; page < 10; page++) {
    const batch = await readPage(before);
    for (const post of batch.posts) posts.set(post.id, post);
    if (batch.posts.some(post => post.time <= now - maxAlertAge) || before === batch.oldestId) break;
    before = batch.oldestId;
  }
  const extra = (await others).flatMap(result => result.status === 'fulfilled' ? result.value : []);
  return {
    updated: new Date().toISOString(),
    channel,
    ...summarizeNotices([...posts.values()], now),
    tracks: dropCleared(extractTracks([...posts.values(), ...extra], now), listClears([...posts.values(), ...extra])),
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
