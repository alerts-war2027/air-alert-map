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
    throw new Error('@' + from + ': HTTP ' + response.status);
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

// Telegram throttles a Worker that re-reads 30+ preview pages every 45 seconds, and then the whole map
// went blank. The isolate keeps what it has read between requests (no subrequests needed):
// - @radarrussiia: only new pages are read until they overlap the posts already known;
// - other channels: re-read at most every 2 minutes, and a failed read reuses posts up to 30 minutes old;
// - the last good snapshot is returned (marked stale) when Telegram does not answer.
const memory = { main: new Map(), channels: new Map(), snapshot: null };
const channelRefresh = 2 * 60_000;
const channelFallback = 30 * 60_000;
const lastGoodKey = 'https://air-alert.internal/alerts-last';
const lastGoodAge = 6 * 60 * 60; // seconds

async function readMain(now) {
  const known = memory.main;
  const newestKnown = Math.max(0, ...known.keys());
  const fresh = new Map();
  let before;
  for (let page = 0; page < 10; page++) {
    const batch = await readPage(before);
    for (const post of batch.posts) fresh.set(post.id, post);
    if (batch.oldestId <= newestKnown || batch.posts.some(post => post.time <= now - maxAlertAge) || before === batch.oldestId) break;
    before = batch.oldestId;
  }
  const posts = new Map([...known, ...fresh].filter(([, post]) => post.time > now - maxAlertAge));
  memory.main = posts;
  return [...posts.values()];
}

// Other public channels: up to 2 preview pages each (1 for onePageChannels; Workers allow 50 subrequests),
// until posts are older than the track window. A channel that fails only drops its own tracks.
async function readChannel(name, now) {
  const kept = memory.channels.get(name);
  if (kept && now - kept.fetched < channelRefresh) return kept.posts;
  try {
    const posts = [];
    let before;
    for (let page = 0; page < (onePageChannels.has(name) ? 1 : 2); page++) {
      const batch = await readPage(before, name);
      posts.push(...batch.posts);
      if (batch.posts.some(post => post.time <= now - trackAge) || before === batch.oldestId) break;
      before = batch.oldestId;
    }
    memory.channels.set(name, { fetched: now, posts });
    return posts;
  } catch (error) {
    if (kept && now - kept.fetched < channelFallback) return kept.posts;
    throw error;
  }
}

let snapshotRequest;
async function readTelegram() {
  const now = Date.now();
  const others = Promise.allSettled(trackChannels.filter(name => name !== channel).map(name => readChannel(name, now)));
  const posts = await readMain(now);
  const extra = (await others).flatMap(result => result.status === 'fulfilled' ? result.value : []);
  return {
    updated: new Date(now).toISOString(),
    channel,
    ...summarizeNotices(posts, now),
    tracks: dropCleared(extractTracks([...posts, ...extra], now), listClears([...posts, ...extra])),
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
      if (!memory.snapshot || Date.parse(memory.snapshot.updated) < Date.now() - 10 * 60_000) {
        // Shared with other isolates, written at most every 10 minutes to save subrequests.
        ctx.waitUntil(caches.default.put(lastGoodKey, Response.json(snapshot, {
          headers: { 'Cache-Control': 'public, max-age=' + lastGoodAge },
        })));
      }
      memory.snapshot = snapshot;
      return response;
    } catch (error) {
      const detail = String(error?.message ?? error).slice(0, 200);
      // The last good data, marked stale with its own time, is better than an empty map.
      const last = memory.snapshot ?? await caches.default.match(lastGoodKey).then(hit => hit?.json()).catch(() => null);
      if (last) {
        return Response.json({ ...last, stale: true, error: detail }, {
          headers: { ...headers, 'Cache-Control': 'no-store' },
        });
      }
      return Response.json({ error: 'Telegram preview unavailable', detail }, {
        status: 502,
        headers: { ...headers, 'Cache-Control': 'no-store' },
      });
    }
  },
};
