const xml = s => String(s).replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '')
  .replace(/[<>&'"]/g, c => ({'<':'&lt;','>':'&gt;','&':'&amp;',"'":'&apos;','"':'&quot;'}[c]));

/** Decode HTML entities in URLs/text (named + numeric). Order: &amp; last. */
export function decode(s) {
  let out = String(s);
  // numeric decimal and hex first
  out = out.replace(/&#x([0-9a-fA-F]+);/g, (_, h) => {
    const n = parseInt(h, 16);
    return n >= 0 && n <= 0x10ffff ? String.fromCodePoint(n) : '';
  });
  out = out.replace(/&#([0-9]+);/g, (_, d) => {
    const n = Number(d);
    return n >= 0 && n <= 0x10ffff ? String.fromCodePoint(n) : '';
  });
  out = out.replace(/&nbsp;/gi, ' ').replace(/&quot;/gi, '"').replace(/&apos;/gi, "'")
    .replace(/&#39;/g, "'").replace(/&lt;/gi, '<').replace(/&gt;/gi, '>')
    .replace(/&amp;/gi, '&');
  // residual &amp; sequences (double-encoded)
  while (out.includes('&amp;')) out = out.replace(/&amp;/gi, '&');
  return out;
}

const plain = h => decode(h.replace(/<(script|style)[\s\S]*?<\/\1>/gi, ' ').replace(/<[^>]+>/g, ' '))
  .replace(/\s+/g, ' ').trim();


/** MIME from URL path (ignore query). */
export function mimeForImage(url) {
  try {
    const path = new URL(url).pathname.toLowerCase();
    if (path.endsWith('.png')) return 'image/png';
    if (path.endsWith('.webp')) return 'image/webp';
    if (path.endsWith('.gif')) return 'image/gif';
    if (path.endsWith('.jpg') || path.endsWith('.jpeg')) return 'image/jpeg';
  } catch { /* ignore */ }
  return 'image/jpeg';
}

/** Normalize image URL for RSS: full decode, no double &amp; in attribute after xml(). */
export function safeImgUrl(url) {
  let u = decode(String(url || '')).replace(/^\/\//, 'https://').trim();
  while (u.includes('&amp;')) u = u.replace(/&amp;/gi, '&');
  return u;
}

const cut = (s, n) => s.length <= n ? s : s.slice(0, n - 1).replace(/\s+\S*$/, '') + '…';

/** Hostnames we may pin (own Blogger / Google-hosted). Extra hosts via IMAGE_HOST_ALLOW=a.com,b.com */
export function allowedImageHost(url, site = '', extraAllow = '') {
  let host;
  try { host = new URL(url).hostname.toLowerCase(); } catch { return false; }
  if (!host) return false;
  const siteHost = (() => {
    try { return site ? new URL(site).hostname.toLowerCase() : ''; } catch { return ''; }
  })();
  if (siteHost && (host === siteHost || host.endsWith('.' + siteHost))) return true;
  // Blogger / Blogspot / Google user content (uploaded to the post)
  if (/(^|\.)blogger\.com$|(^|\.)blogspot\.com$|(^|\.)googleusercontent\.com$|(^|\.)ggpht\.com$|(^|\.)google\.com$/.test(host)) {
    return true;
  }
  const extras = String(extraAllow || '').split(/[\s,]+/).map(s => s.trim().toLowerCase()).filter(Boolean);
  return extras.some(e => host === e || host.endsWith('.' + e));
}

// lazy-load: data-src, then src; also largest srcset candidate
const source = (tag) => {
  const data = tag.match(/\sdata-src\s*=\s*["']([^"']+)["']/i)?.[1];
  if (data) return data;
  const srcset = tag.match(/\ssrcset\s*=\s*["']([^"']+)["']/i)?.[1];
  if (srcset) {
    let best = null, bestW = -1;
    for (const part of srcset.split(',')) {
      const m = part.trim().match(/^(\S+)(?:\s+(\d+)w)?/i);
      if (!m) continue;
      const w = m[2] ? Number(m[2]) : 0;
      if (w >= bestW) { bestW = w; best = m[1]; }
    }
    if (best) return best;
  }
  return tag.match(/\ssrc\s*=\s*["']([^"']+)["']/i)?.[1];
};

// alt text of each image, used in the pin description
function altTexts(html, opts) {
  const map = new Map();
  for (const [tag] of html.matchAll(/<img\b[^>]*>/gi)) {
    const alt = tag.match(/\salt\s*=\s*(["'])(.*?)\1/i)?.[2];
    const [url] = images(tag, 1, opts);
    if (url && alt) map.set(url, plain(alt));
  }
  return map;
}

/** Alt usable as pin title: real words, not filenames/camera codes. */
export function goodAlt(a) {
  if (!a) return false;
  const s = String(a).trim();
  if (s.length < 15) return false;
  if (s.trim().split(/\s+/).length < 3) return false;
  if (/\.(jpe?g|png|webp|gif|bmp)$/i.test(s)) return false;
  if (/^(IMG|DSC|DCIM|Screenshot|image|photo)[_\s-]?\d+/i.test(s)) return false;
  if (/^[_\-\d\s]+$/.test(s)) return false;
  return true;
}

/** Prefer sentence boundary when cutting description. */
export function smartCut(s, n) {
  const t = String(s || '').replace(/\s+/g, ' ').trim();
  if (t.length <= n) return t;
  const slice = t.slice(0, n - 1);
  const at = Math.max(slice.lastIndexOf('. '), slice.lastIndexOf('? '), slice.lastIndexOf('! '), slice.lastIndexOf('; '));
  if (at >= Math.floor(n * 0.5)) return slice.slice(0, at + 1).trim();
  return slice.replace(/\s+\S*$/, '') + '…';
}

/** Build pin title: good alt, else post title + short disambiguator from index. */
export function pinTitle(postTitle, alt, imageIndex) {
  if (goodAlt(alt)) return cut(alt, 100);
  const base = cut(postTitle || 'Update', 90);
  if (imageIndex > 0) return cut(`${base} (${imageIndex + 1})`, 100);
  return base;
}

/** Description: optional alt + article snippet + topics. */
export function pinDesc(htmlPlain, alt, tags) {
  const parts = [];
  if (alt && alt.length >= 8 && !/\.(jpe?g|png|webp)$/i.test(alt)) parts.push(alt.replace(/\.+$/, ''));
  if (htmlPlain) parts.push(smartCut(htmlPlain, 350));
  if (tags) parts.push('Topics: ' + tags);
  return smartCut(parts.filter(Boolean).join('. '), 500);
}


/**
 * Stable image identity for dedupe + guid (strip size/cache query, normalize Blogger thumbs).
 * Same photo on different CDN size params → one pin.
 */
export function normImg(u) {
  const raw = safeImgUrl(u);
  try {
    const url = new URL(raw);
    url.hash = '';
    url.protocol = 'https:';
    url.hostname = url.hostname.toLowerCase();
    let path = url.pathname
      .replace(/\/s\d+\//g, '/s1600/')
      .replace(/\/w\d+-h\d+(-[a-z0-9-]+)?\//g, '/s1600/');
    // drop size / quality / cache-busting query keys
    const drop = /^(w|h|width|height|quality|strip|resize|fit|crop|format|auto|q|s|zoom|sharp|iw|ih|c|p)$/i;
    for (const k of [...url.searchParams.keys()]) {
      if (drop.test(k)) url.searchParams.delete(k);
    }
    if (/googleusercontent\.com|ggpht\.com|bp\.blogspot\.com|blogspot\.com/.test(url.hostname)) {
      path = path.replace(/=s\d+$/i, '').replace(/=w\d+-h\d+.*$/i, '');
      url.search = '';
      url.pathname = path;
      const base = url.origin + url.pathname.replace(/=s\d+$/i, '');
      return base.includes('=') ? base.replace(/=s\d+$/i, '=s1600') : (base.endsWith('/') ? base + 's1600' : base);
    }
    url.pathname = path;
    // stable query order
    const keys = [...url.searchParams.keys()].sort();
    const q = keys.map(k => `${encodeURIComponent(k)}=${encodeURIComponent(url.searchParams.get(k))}`).join('&');
    return url.origin + url.pathname + (q ? '?' + q : '');
  } catch {
    return raw.split('#')[0].replace(/\/s\d+\//, '/s1600/').replace(/=s\d+$/, '=s1600');
  }
}

export function dedupePins(list) {
  const seen = new Set();
  return list.filter(x => {
    const k = normImg(x.img);
    if (!k || seen.has(k)) return false;
    seen.add(k);
    return true;
  });
}

export function capPins(list, max) {
  const n = Number(max);
  if (!Number.isFinite(n) || n < 1) return list;
  return list.length <= n ? list : list.slice(0, n);
}


/** Stagger pubDates so Pinterest order is stable (newest-ish first within batch). ms step default 1000. */
export function staggerPubDates(list, baseMs = Date.now(), stepMs = 1000) {
  return list.map((x, i) => ({
    ...x,
    date: new Date(baseMs - i * stepMs).toUTCString(),
  }));
}

/** Parse START_DATE YYYY-MM-DD → day index (0 = start day). Invalid → 0. */
export function dayIndex(startDate, nowMs = Date.now()) {
  const t = Date.parse(String(startDate || '') + 'T00:00:00Z');
  if (!Number.isFinite(t)) return 0;
  return Math.max(0, Math.floor((nowMs - t) / 86400000));
}

export function oldBatchQuery(day, perDay) {
  const d = Math.max(0, Number(day) || 0);
  const p = Math.max(1, Number(perDay) || 1);
  return {
    'start-index': String(d * p + 1),
    'max-results': String(p),
  };
}

/** True if tag looks like logo/icon/avatar or declared tiny. */
export function isTinyOrIcon(tag) {
  const cls = (tag.match(/\sclass\s*=\s*["']([^"']+)["']/i)?.[1] || '').toLowerCase();
  if (/\b(icon|logo|emoji|smiley|avatar|sprite|badge|button|tracking|pixel)\b/.test(cls)) return true;
  for (const a of ['width', 'height']) {
    const v = tag.match(new RegExp('\\s' + a + '\\s*=\\s*["\']?(\\d+)(?![\\d%])', 'i'))?.[[1]];
    // fix typo - use [1]
  }
  for (const a of ['width', 'height']) {
    const v = tag.match(new RegExp('\\s' + a + '\\s*=\\s*["\']?(\\d+)(?![\\d%])', 'i'))?.[1];
    if (v && Number(v) > 0 && Number(v) < 150) return true;
  }
  const style = tag.match(/\sstyle\s*=\s*["']([^"']+)["']/i)?.[1] || '';
  const sw = style.match(/(?:^|;)\s*width\s*:\s*(\d+)px/i)?.[1];
  const sh = style.match(/(?:^|;)\s*height\s*:\s*(\d+)px/i)?.[1];
  if (sw && Number(sw) < 150) return true;
  if (sh && Number(sh) < 150) return true;
  return false;
}

/**
 * Extract pin-safe image URLs from HTML.
 * opts: { site, extraAllow, allowExternal } — allowExternal true only for tests/emergency
 */
export function images(html, max, opts = {}) {
  const out = new Set();
  const allowExternal = opts.allowExternal === true;
  for (const [tag] of html.matchAll(/<img\b[^>]*>/gi)) {
    const raw = source(tag);
    if (!raw) continue;
    // data-URI, svg, gif, emoji paths
    if (/^data:/i.test(raw)) continue;
    if (/\.svg(\?|$)/i.test(raw) || /[?&]format=svg\b/i.test(raw)) continue;
    if (/\.gif(\?|$)/i.test(raw) || /emoji|smiley/i.test(raw)) continue;
    if (!/^(https?:)?\/\//i.test(raw)) continue; // relative without host skipped (no base)
    if (isTinyOrIcon(tag)) continue;

    let url = decode(raw).replace(/^\/\//, 'https://');
    // strip accidental XML entities left in attrs
    url = url.replace(/&amp;/g, '&');

    if (!allowExternal && !allowedImageHost(url, opts.site || '', opts.extraAllow || '')) continue;

    if (/googleusercontent\.com|bp\.blogspot\.com|blogspot\.com/.test(url)) {
      // skip known tiny blogger thumbs in path
      const tinyPath = url.match(/\/s(\d+)\//);
      if (tinyPath && Number(tinyPath[1]) > 0 && Number(tinyPath[1]) < 200) {
        url = url.replace(/\/s\d+\//, '/s1600/');
      } else {
        url = url.replace(/\/(s\d+|w\d+-h\d+)(-[a-z0-9-]+)?\//, '/s1600/')
          .replace(/=(s\d+|w\d+-h\d+)(-[a-z0-9-]+)?$/, '=s1600');
      }
      url = url.replace(/\/s\d+\//, '/s1600/').replace(/=s\d+$/, '=s1600');
    }
    out.add(safeImgUrl(url));
    if (out.size >= max) break;
  }
  return [...out];
}

export function items(entries, maxImages, opts = {}) {
  return entries.flatMap(p => {
    const html = p.content?.$t || p.summary?.$t || '';
    const link = p.link?.find(l => l.rel === 'alternate')?.href;
    if (!link) return [];
    const postTitle = plain(p.title?.$t || '');
    const tags = (p.category || []).map(c => c.term).slice(0, 5).join(', ');
    const bodyPlain = plain(html);
    const alts = altTexts(html, opts);
    const imgs = images(html, maxImages, opts);
    return imgs.map((img, i) => {
      const alt = alts.get(img) || '';
      return {
        title: pinTitle(postTitle, alt, i),
        img,
        desc: pinDesc(bodyPlain, alt, tags),
        link,
        date: new Date(p.published.$t).toUTCString(),
      };
    });
  });
}


/** Blogger label from URL path or ONLY_LABEL: trim, + → space, collapse spaces. */
export function normalizeLabel(raw) {
  let s = String(raw || '').trim();
  if (!s) return '';
  try { s = decodeURIComponent(s.replace(/\+/g, ' ')); } catch { s = s.replace(/\+/g, ' '); }
  s = s.replace(/\s+/g, ' ').trim();
  // path safety: no slashes or control chars
  if (/[\u0000-\u001F\/]/.test(s)) return '';
  return s;
}

/** Blogger category path segment (spaces → %20 via encodeURIComponent). */
export function bloggerLabelPath(label) {
  const s = normalizeLabel(label);
  return s ? '/-/' + encodeURIComponent(s) : '';
}

export async function posts(env, label, query, { timeoutMs = 12000 } = {}) {
  const path = '/feeds/posts/default' + bloggerLabelPath(label);
  const url = env.SITE + path + '?' + new URLSearchParams({ alt: 'json', orderby: 'published', ...query });
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(url, { signal: ctrl.signal });
    if (!res.ok) return { ok: false, entries: [], status: res.status };
    const data = await res.json();
    return { ok: true, entries: data.feed?.entry || [], status: res.status };
  } catch {
    return { ok: false, entries: [], status: 0 };
  } finally {
    clearTimeout(timer);
  }
}


/** Public origin for this worker (custom domain preferred). */
function workerOrigin(request, env) {
  try {
    if (env.PUBLIC_ORIGIN) return String(env.PUBLIC_ORIGIN).replace(/\/$/, '');
  } catch { /* ignore */ }
  try {
    const u = new URL(request.url);
    return u.origin;
  } catch {
    return 'https://pins.shivam-das.online';
  }
}

/** Wrap remote image so Pinterest always fetches from our domain (hotlink/CORS-safe). */
export function proxiedImgUrl(origin, imgUrl) {
  const raw = safeImgUrl(imgUrl);
  if (!raw || !/^https:\/\//i.test(raw)) return raw;
  // already our proxy
  if (/\/img\?u=/i.test(raw)) return raw;
  return origin.replace(/\/$/, '') + '/img?u=' + encodeURIComponent(raw);
}

/** Block SSRF: only public https hosts. */
function isPublicHttpsUrl(u) {
  let url;
  try { url = new URL(u); } catch { return false; }
  if (url.protocol !== 'https:') return false;
  const h = url.hostname.toLowerCase();
  if (h === 'localhost' || h.endsWith('.local') || h.endsWith('.internal')) return false;
  // bare IPs: reject private ranges
  if (/^\d+\.\d+\.\d+\.\d+$/.test(h)) {
    const p = h.split('.').map(Number);
    if (p[0] === 10 || p[0] === 127 || p[0] === 0) return false;
    if (p[0] === 172 && p[1] >= 16 && p[1] <= 31) return false;
    if (p[0] === 192 && p[1] === 168) return false;
    if (p[0] === 169 && p[1] === 254) return false;
  }
  if (h === '::1' || h.startsWith('fc') || h.startsWith('fd') || h.startsWith('fe80')) return false;
  return true;
}

async function handleImageProxy(request) {
  const u = new URL(request.url);
  const target = u.searchParams.get('u') || '';
  if (!target || !isPublicHttpsUrl(target)) {
    return new Response('Bad image URL', { status: 400 });
  }
  // Prevent proxy loops
  try {
    const th = new URL(target).hostname.toLowerCase();
    if (th === u.hostname.toLowerCase()) return new Response('Loop', { status: 400 });
  } catch {
    return new Response('Bad image URL', { status: 400 });
  }
  try {
    let referer = 'https://www.google.com/';
    try { referer = new URL(target).origin + '/'; } catch { /* ignore */ }
    const upstream = await fetch(target, {
      headers: {
        'user-agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
        'accept': 'image/avif,image/webp,image/apng,image/*,*/*;q=0.8',
        'accept-language': 'en-US,en;q=0.9',
        'referer': referer,
      },
      redirect: 'follow',
      cf: { cacheTtl: 86400, cacheEverything: true },
    });
    if (!upstream.ok) {
      return new Response('Upstream ' + upstream.status, { status: 502 });
    }
    const ct = (upstream.headers.get('content-type') || '').toLowerCase();
    if (!ct.startsWith('image/')) {
      return new Response('Not an image', { status: 415 });
    }
    // stream body with cache headers
    const headers = new Headers();
    headers.set('content-type', ct.split(';')[0]);
    headers.set('cache-control', 'public, max-age=86400');
    headers.set('access-control-allow-origin', '*');
    const len = upstream.headers.get('content-length');
    if (len) headers.set('content-length', len);
    return new Response(upstream.body, { status: 200, headers });
  } catch (e) {
    return new Response('Fetch failed', { status: 502 });
  }
}


/** Fetch Blogger total post count (best effort). */
async function bloggerTotalPosts(env, timeoutMs = 8000) {
  const site = String(env.SITE || '').replace(/\/$/, '');
  if (!site) return null;
  try {
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), timeoutMs);
    const r = await fetch(site + '/feeds/posts/summary?max-results=0&alt=json', {
      signal: ctrl.signal,
      headers: { accept: 'application/json' },
    });
    clearTimeout(t);
    if (!r.ok) return null;
    const d = await r.json();
    const raw = d?.feed?.['openSearch$totalResults']?.['$t'] ?? d?.feed?.['openSearch$totalResults'];
    const n = Number(raw);
    return Number.isFinite(n) && n >= 0 ? n : null;
  } catch {
    return null;
  }
}

/** Snapshot of auto-publish progress (no storage — pure config + clock + live feed). */
async function buildTracker(env, request) {
  const startDate = String(env.START_DATE || '').trim() || '2026-12-30';
  const perDay = Math.max(1, Number(env.POSTS_PER_DAY || 3));
  const maxImages = Math.max(1, Number(env.MAX_IMAGES_PER_POST || 50));
  const pinCap = Math.max(1, Number(env.MAX_PINS_PER_FEED || 200));
  const freshMax = Math.max(1, Number(env.FRESH_MAX_POSTS || 25));
  const day = dayIndex(startDate);
  const oldBatch = oldBatchQuery(day, perDay);
  const oldStart = Number(oldBatch['start-index']);
  const oldCount = Number(oldBatch['max-results']);
  const proxyOn = String(env.PROXY_IMAGES ?? '1') !== '0';
  const allowExt = String(env.ALLOW_EXTERNAL_IMAGES ?? '1') !== '0';

  let feedCount = null;
  let feedUniquePosts = null;
  let feedOk = false;
  let freshOk = false;
  let oldOk = false;
  let feedErr = null;
  try {
    const label = normalizeLabel(env.ONLY_LABEL || '');
    const start = startDate + 'T00:00:00Z';
    const timeoutMs = Math.max(3000, Number(env.BLOGGER_TIMEOUT_MS || 12000));
    const allowExt = String(env.ALLOW_EXTERNAL_IMAGES ?? '1') !== '0';
    const imgOpts = {
      site: env.SITE || '',
      extraAllow: env.IMAGE_HOST_ALLOW || '',
      allowExternal: allowExt,
    };
    const [freshRes, oldRes] = await Promise.all([
      posts(env, label, { 'published-min': start, 'max-results': String(freshMax) }, { timeoutMs }),
      posts(env, label, { 'published-max': start, ...oldBatch }, { timeoutMs }),
    ]);
    freshOk = !!freshRes.ok;
    oldOk = !!oldRes.ok;
    if (freshRes.ok || oldRes.ok) {
      const list = capPins(dedupePins([
        ...items(freshRes.ok ? freshRes.entries : [], maxImages, imgOpts),
        ...items(oldRes.ok ? oldRes.entries : [], maxImages, imgOpts),
      ]), pinCap);
      feedCount = list.length;
      feedUniquePosts = new Set(list.map(x => x.link)).size;
      feedOk = true;
    }
  } catch (e) {
    feedOk = false;
    feedErr = String(e && (e.message || e) || e).slice(0, 200);
  }

  const totalPosts = await bloggerTotalPosts(env);
  // Archive posts "touched" by old-batch windows through today (approximate, sequential)
  const archiveTouched = Math.min(totalPosts ?? 1e15, oldStart + oldCount - 1);
  const archiveRemaining = totalPosts != null ? Math.max(0, totalPosts - archiveTouched) : null;
  const daysLeft = totalPosts != null ? Math.ceil(Math.max(0, totalPosts - (day + 1) * perDay) / perDay) : null;

  return {
    ok: true,
    service: 'pinbot',
    at: new Date().toISOString(),
    site: env.SITE || '',
    feed: {
      url: 'https://pins.shivam-das.online/feed.xml',
      ok: feedOk,
      items: feedCount,
      uniquePosts: feedUniquePosts,
      cap: pinCap,
      freshOk,
      oldOk,
      err: feedErr,
    },
    schedule: {
      startDate,
      dayIndex: day,
      postsPerDay: perDay,
      maxImagesPerPost: maxImages,
      freshMaxPosts: freshMax,
      oldBatchStartIndex: oldStart,
      oldBatchSize: oldCount,
    },
    archive: {
      bloggerTotalPosts: totalPosts,
      touchedThroughIndex: totalPosts != null ? archiveTouched : null,
      remainingPostsApprox: archiveRemaining,
      daysToFinishApprox: daysLeft,
    },
    flags: {
      proxyImages: proxyOn,
      allowExternalImages: allowExt,
    },
    note: 'Pinterest published count is not in this API — check Pinterest profile/analytics. Feed items = ready for auto-publish.',
  };
}

function trackerHtml(data) {
  const a = data.archive || {};
  const f = data.feed || {};
  const s = data.schedule || {};
  const pct = a.bloggerTotalPosts && a.touchedThroughIndex != null
    ? Math.min(100, Math.round((a.touchedThroughIndex / a.bloggerTotalPosts) * 1000) / 10)
    : null;
  const row = (k, v) => `<tr><td style="padding:8px 12px;color:#555">${k}</td><td style="padding:8px 12px;font-weight:600">${v ?? '—'}</td></tr>`;
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Pinbot tracker</title>
<style>
body{font-family:system-ui,sans-serif;max-width:720px;margin:32px auto;padding:0 16px;background:#fafafa;color:#111}
h1{font-size:1.35rem;margin:0 0 8px}
.sub{color:#666;margin-bottom:20px;font-size:.95rem}
table{width:100%;border-collapse:collapse;background:#fff;border-radius:12px;overflow:hidden;box-shadow:0 1px 4px rgba(0,0,0,.06)}
tr:nth-child(even){background:#f6f7f9}
.bar{height:10px;background:#e8e8e8;border-radius:99px;margin:16px 0 8px;overflow:hidden}
.bar>i{display:block;height:100%;background:#e60023}
a{color:#e60023}
</style></head><body>
<h1>Pinbot auto tracker</h1>
<p class="sub">${data.site || ''} · ${data.at || ''}</p>
${pct != null ? `<div class="bar"><i style="width:${pct}%"></i></div><p class="sub">Archive window ~${pct}% (by post index)</p>` : ''}
<table>
${row('Feed items (ready now)', f.items != null ? f.items + ' / cap ' + f.cap : null)}
${row('Unique posts in feed', f.uniquePosts)}
${row('Feed OK', f.ok ? 'yes' : 'no')}
${row('Blogger total posts', a.bloggerTotalPosts)}
${row('Old-batch day index', s.dayIndex)}
${row('Posts per day (archive)', s.postsPerDay)}
${row('Today old-batch start index', s.oldBatchStartIndex)}
${row('Archive remaining (approx posts)', a.remainingPostsApprox)}
${row('Days to finish archive (approx)', a.daysToFinishApprox)}
${row('Image proxy', data.flags?.proxyImages ? 'on' : 'off')}
${row('External images', data.flags?.allowExternalImages ? 'allowed' : 'blocked')}
</table>
<p class="sub" style="margin-top:20px">JSON: <a href="/tracker.json">/tracker.json</a> · Feed: <a href="/feed.xml">/feed.xml</a><br>
${data.note || ''}</p>
</body></html>`;
}


export default {

  async fetch(request, env) {
    const pathName = new URL(request.url).pathname;
    if (pathName === '/healthz' || pathName === '/health') {
      return new Response(JSON.stringify({ ok: true, service: 'pinbot', time: Math.floor(Date.now() / 1000) }), {
        headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
      });
    }
    // Image proxy: Pinterest must fetch from our domain (external CDNs block/hotlink-fail)
    if (pathName === '/img') {
      return handleImageProxy(request);
    }
    // Auto tracker (CSV + RSS progress)
    if (pathName === '/tracker.json' || pathName === '/tracker') {
      const data = await buildTracker(env, request);
      if (pathName === '/tracker.json') {
        return new Response(JSON.stringify(data, null, 2), {
          headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
        });
      }
      return new Response(trackerHtml(data), {
        headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' },
      });
    }
    const match = pathName.match(/^\/feed(?:\/([^/]+))?\.xml$/);
    if (!match) {
      return new Response('Use /feed.xml or /feed/LABEL.xml — tracker: /tracker', {
        status: 404,
        headers: { 'content-type': 'text/plain; charset=utf-8' },
      });
    }
    try {
      const pathLabel = match[1] ? normalizeLabel(match[1]) : '';
      const only = normalizeLabel(env.ONLY_LABEL || '');
      // 6.2: path and ONLY_LABEL disagree → clear error (do not silently prefer one)
      if (pathLabel && only && pathLabel !== only) {
        return new Response(
          `Label conflict: URL has "${pathLabel}" but ONLY_LABEL is "${only}". Remove ONLY_LABEL or use /feed/${encodeURIComponent(only)}.xml`,
          { status: 400, headers: { 'content-type': 'text/plain; charset=utf-8' } },
        );
      }
      const label = pathLabel || only;
      const perDay = Math.max(1, Number(env.POSTS_PER_DAY || 3));
      const maxImages = Math.max(1, Number(env.MAX_IMAGES_PER_POST || 50));
      const pinCap = Math.max(1, Number(env.MAX_PINS_PER_FEED || 200));
      const freshMax = Math.max(1, Number(env.FRESH_MAX_POSTS || 25));
      const startDate = String(env.START_DATE || '').trim() || '2026-12-30';
      const start = startDate + 'T00:00:00Z';
      const day = dayIndex(startDate);
      // default ON for news sites that hotlink; set ALLOW_EXTERNAL_IMAGES=0 to lock to Blogger only
      const allowExt = String(env.ALLOW_EXTERNAL_IMAGES ?? '1') !== '0';
      const imgOpts = {
        site: env.SITE || '',
        extraAllow: env.IMAGE_HOST_ALLOW || '',
        allowExternal: allowExt,
      };

      // parallel Blogger calls; soft-fail so one side can still fill the feed
      const timeoutMs = Math.max(3000, Number(env.BLOGGER_TIMEOUT_MS || 12000));
      const [freshRes, oldRes] = await Promise.all([
        posts(env, label, { 'published-min': start, 'max-results': String(freshMax) }, { timeoutMs }),
        posts(env, label, { 'published-max': start, ...oldBatchQuery(day, perDay) }, { timeoutMs }),
      ]);
      if (!freshRes.ok && !oldRes.ok) {
        return new Response('Feed temporarily unavailable', {
          status: 502,
          headers: { 'content-type': 'text/plain; charset=utf-8' },
        });
      }

      const base = Date.now();
      const freshItems = items(freshRes.entries, maxImages, imgOpts);
      const oldItems = staggerPubDates(items(oldRes.entries, maxImages, imgOpts), base, 1000);
      const list = capPins(dedupePins([...freshItems, ...oldItems]), pinCap);
      const cacheSec = Math.max(60, Number(env.CACHE_MAX_AGE || 300));

      const origin = workerOrigin(request, env);
      // PROXY_IMAGES default ON — enclosure points at /img?u= so Pinterest can download
      const useProxy = String(env.PROXY_IMAGES ?? '1') !== '0';
      const body = list.map(x => {
        const rawImg = safeImgUrl(x.img);
        const pinImg = useProxy ? proxiedImgUrl(origin, rawImg) : rawImg;
        return `<item>
<title>${xml(x.title)}</title>
<link>${xml(x.link)}</link>
<guid isPermaLink="false">${xml(normImg(x.img))}</guid>
<pubDate>${x.date}</pubDate>
<description>${xml(x.desc)}</description>
<enclosure url="${xml(pinImg)}" type="${mimeForImage(rawImg)}" length="0"/>
<media:content url="${xml(pinImg)}" medium="image"/>
</item>`;
      }).join('\n');

      const emptyLabel = label && list.length === 0;
      const desc = emptyLabel
        ? `No posts (or no pin-able images) for Blogger label "${label}". Labels are case-sensitive.`
        : 'Latest posts and images';
      return new Response(`<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:media="http://search.yahoo.com/mrss/"><channel>
<title>${xml(label || 'Shivam Das News')}</title>
<link>${xml(env.SITE)}</link>
<description>${xml(desc)}</description>
${body}
</channel></rss>`, { headers: {
        'content-type': 'application/rss+xml; charset=utf-8',
        'cache-control': `public, max-age=${cacheSec}`,
        'x-pin-count': String(list.length),
        'x-pin-cap': String(pinCap),
        'x-pin-fresh-ok': freshRes.ok ? '1' : '0',
        'x-pin-old-ok': oldRes.ok ? '1' : '0',
        'x-pin-proxy': useProxy ? '1' : '0',
        ...(label ? { 'x-pin-label': label } : {}),
        ...(emptyLabel ? { 'x-pin-label-empty': '1' } : {}),
      } });
    } catch (e) {
      return new Response('Feed temporarily unavailable', { status: 502, headers: { 'content-type': 'text/plain; charset=utf-8' } });
    }
  },
};
