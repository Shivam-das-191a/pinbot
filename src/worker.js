const xml = s => String(s).replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '')
  .replace(/[<>&'"]/g, c => ({'<':'&lt;','>':'&gt;','&':'&amp;',"'":'&apos;','"':'&quot;'}[c]));

const decode = s => s.replace(/&nbsp;/g, ' ').replace(/&quot;/g, '"').replace(/&#39;/g, "'")
  .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');

const plain = h => decode(h.replace(/<(script|style)[\s\S]*?<\/\1>/gi, ' ').replace(/<[^>]+>/g, ' '))
  .replace(/\s+/g, ' ').trim();

const cut = (s, n) => s.length <= n ? s : s.slice(0, n - 1).replace(/\s+\S*$/, '') + '…';

// lazy-load images keep the real address in data-src
const source = tag => (tag.match(/\sdata-src\s*=\s*["']([^"']+)["']/i)
  || tag.match(/\ssrc\s*=\s*["']([^"']+)["']/i))?.[1];

// alt text of each image, used in the pin description
function altTexts(html) {
  const map = new Map();
  for (const [tag] of html.matchAll(/<img\b[^>]*>/gi)) {
    const alt = tag.match(/\salt\s*=\s*(["'])(.*?)\1/i)?.[2];
    const [url] = images(tag, 1);
    if (url && alt) map.set(url, plain(alt));
  }
  return map;
}

// use alt text as the pin title only if it reads like real words
const goodAlt = a => !!a && a.length >= 15 && a.trim().split(/\s+/).length >= 3
  && !/\.(jpe?g|png|webp)$/i.test(a);

// same photo across posts = one pin (keep first = newer batch first)
const normImg = u => String(u || '').split('#')[0].replace(/\/s\d+\//, '/s1600/').replace(/=s\d+$/, '=s1600');
export function dedupePins(list) {
  const seen = new Set();
  return list.filter(x => {
    const k = normImg(x.img);
    if (!k || seen.has(k)) return false;
    seen.add(k);
    return true;
  });
}

/** Cap pin list for Pinterest (~200/day). Keeps order (fresh first). */
export function capPins(list, max) {
  const n = Number(max);
  if (!Number.isFinite(n) || n < 1) return list;
  return list.length <= n ? list : list.slice(0, n);
}

/** Today's old-archive window only (no yesterday overlap). day is 0-based from START_DATE. */
export function oldBatchQuery(day, perDay) {
  const d = Math.max(0, Number(day) || 0);
  const p = Math.max(1, Number(perDay) || 1);
  return {
    'start-index': String(d * p + 1),
    'max-results': String(p),
  };
}

export function images(html, max) {
  const out = new Set();
  for (const [tag] of html.matchAll(/<img\b[^>]*>/gi)) {
    const src = source(tag);
    if (!src || !/^(https?:)?\/\//.test(src) || /\.gif(\?|$)|emoji|smiley/i.test(src)) continue;
    const small = ['width', 'height'].some(a => {
      const v = tag.match(new RegExp('\\s' + a + '\\s*=\\s*["\']?(\\d+)(?![\\d%])', 'i'))?.[1];
      return v && Number(v) < 100;
    });
    if (small) continue;
    let url = decode(src).replace(/^\/\//, 'https://');
    if (/googleusercontent\.com|bp\.blogspot\.com/.test(url)) {
      url = url.replace(/\/(s\d+|w\d+-h\d+)(-[a-z0-9-]+)?\//, '/s1600/')
        .replace(/=(s\d+|w\d+-h\d+)(-[a-z0-9-]+)?$/, '=s1600');
    }
    out.add(url);
    if (out.size >= max) break;
  }
  return [...out];
}

export function items(entries, maxImages) {
  return entries.flatMap(p => {
    const html = p.content?.$t || p.summary?.$t || '';
    const link = p.link?.find(l => l.rel === 'alternate')?.href;
    if (!link) return [];
    const title = cut(plain(p.title?.$t || ''), 100);
    const tags = (p.category || []).map(c => c.term).slice(0, 5).join(', ');
    const desc = cut([cut(plain(html), 350), tags && 'Topics: ' + tags].filter(Boolean).join(' '), 500);
    const alts = altTexts(html);
    return images(html, maxImages).map((img) => ({
      title: goodAlt(alts.get(img)) ? cut(alts.get(img), 100) : title,
      img,
      desc: alts.get(img) ? cut(alts.get(img) + '. ' + desc, 500) : desc,
      link,
      date: new Date(p.published.$t).toUTCString(),
    }));
  });
}

async function posts(env, label, query) {
  const path = '/feeds/posts/default' + (label ? '/-/' + encodeURIComponent(label) : '');
  const url = env.SITE + path + '?' + new URLSearchParams({ alt: 'json', orderby: 'published', ...query });
  const res = await fetch(url);
  if (!res.ok) throw new Error('Blogger feed error ' + res.status);
  return (await res.json()).feed.entry || [];
}

export default {
  async fetch(request, env) {
    const match = new URL(request.url).pathname.match(/^\/feed(?:\/([^/]+))?\.xml$/);
    if (!match) return new Response('Use /feed.xml or /feed/LABEL.xml', { status: 404 });
    try {
      const label = match[1] ? decodeURIComponent(match[1]) : (env.ONLY_LABEL || '');
      // POSTS_PER_DAY = how many OLD posts to rotate in per calendar day (not pin count)
      const perDay = Math.max(1, Number(env.POSTS_PER_DAY || 3));
      const maxImages = Math.max(1, Number(env.MAX_IMAGES_PER_POST || 50));
      // hard cap on RSS items (pins). Pinterest ~200/day
      const pinCap = Math.max(1, Number(env.MAX_PINS_PER_FEED || 200));
      // new posts since START_DATE (configurable; was hard-coded 25)
      const freshMax = Math.max(1, Number(env.FRESH_MAX_POSTS || 25));
      const start = env.START_DATE + 'T00:00:00Z';
      const day = Math.max(0, Math.floor((Date.now() - Date.parse(start)) / 86400000));

      const fresh = await posts(env, label, {
        'published-min': start,
        'max-results': String(freshMax),
      });
      // only TODAY's old batch — no yesterday overlap (was perDay * 2)
      const old = await posts(env, label, {
        'published-max': start,
        ...oldBatchQuery(day, perDay),
      });

      // Pinterest publishes oldest pubDate first; stamp old batch with "now"
      // so real-dated fresh items pin before archive items
      const now = new Date().toUTCString();
      const list = capPins(
        dedupePins([
          ...items(fresh, maxImages),
          ...items(old, maxImages).map(x => ({ ...x, date: now })),
        ]),
        pinCap,
      );

      const body = list.map(x => `<item>
<title>${xml(x.title)}</title>
<link>${xml(x.link)}</link>
<guid isPermaLink="false">${xml(x.img)}</guid>
<pubDate>${x.date}</pubDate>
<description>${xml(x.desc)}</description>
<enclosure url="${xml(x.img)}" type="image/${/\.png(\?|$)/i.test(x.img) ? 'png' : 'jpeg'}" length="0"/>
<media:content url="${xml(x.img)}" medium="image"/>
</item>`).join('\n');

      return new Response(`<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:media="http://search.yahoo.com/mrss/"><channel>
<title>${xml(label || 'Shivam Das News')}</title>
<link>${xml(env.SITE)}</link>
<description>Latest posts and images</description>
${body}
</channel></rss>`, { headers: {
        'content-type': 'application/rss+xml; charset=utf-8',
        'cache-control': 'public, max-age=300',
        'x-pin-count': String(list.length),
        'x-pin-cap': String(pinCap),
      } });
    } catch (e) {
      return new Response(e.message, { status: 502 });
    }
  },
};
