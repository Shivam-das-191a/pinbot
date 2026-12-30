import assert from 'node:assert/strict';
import worker, {
  images, items, dedupePins, capPins, oldBatchQuery, allowedImageHost, isTinyOrIcon,
} from '../src/worker.js';

const env = {
  SITE: 'https://www.shivam-das.online',
  START_DATE: '2026-12-30',
  POSTS_PER_DAY: '3',
  MAX_IMAGES_PER_POST: '50',
  MAX_PINS_PER_FEED: '200',
  FRESH_MAX_POSTS: '25',
  ONLY_LABEL: '',
  ALLOW_EXTERNAL_IMAGES: '0',
};

const bloggerImg = 'https://1.bp.blogspot.com/-abc/s1600/photo.jpg';
const entry = {
  title: { $t: 'A & B' },
  content: { $t: `<img src="${bloggerImg}"><img src="https://x.com/external.jpg">` },
  published: { $t: '2026-12-30T12:00:00Z' },
  link: [{ rel: 'alternate', href: 'https://www.shivam-das.online/p/a' }],
  category: [{ term: 'Tech' }],
};

globalThis.fetch = async () => new Response(JSON.stringify({ feed: { entry: [entry] } }));
const res = await worker.fetch(new Request('https://pins.shivam-das.online/feed.xml'), env);
const out = await res.text();
assert.equal(res.status, 200);
// only blogger image, external dropped
assert.equal(out.match(/<item>/g)?.length, 1);
assert.ok(out.includes('bp.blogspot.com'));
assert.ok(!out.includes('x.com/external'));
console.error('BASIC + ALLOWLIST TEST PASSED');

assert.equal(images(`<img src="${bloggerImg}">`, 5, { site: env.SITE }).length, 1);
assert.equal(images('<img src="https://people.com/a.jpg">', 5, { site: env.SITE }).length, 0);
assert.equal(images('<img src="https://people.com/a.jpg">', 5, { site: env.SITE, allowExternal: true }).length, 1);
assert.equal(images('<img src="https://cdn.mine.com/a.jpg">', 5, { site: env.SITE, extraAllow: 'cdn.mine.com' }).length, 1);
console.error('HOST FILTER TEST PASSED');

assert.ok(allowedImageHost('https://lh3.googleusercontent.com/x', env.SITE));
assert.ok(allowedImageHost('https://www.shivam-das.online/x.jpg', env.SITE));
assert.ok(!allowedImageHost('https://yahoo.com/x.jpg', env.SITE));
console.error('ALLOWED HOST TEST PASSED');

assert.equal(images('<img src="data:image/png;base64,xx">', 5, { allowExternal: true }).length, 0);
assert.equal(images('<img src="https://x.com/a.svg">', 5, { allowExternal: true }).length, 0);
assert.equal(images('<img src="https://x.com/a.gif">', 5, { allowExternal: true }).length, 0);
console.error('DATA/SVG/GIF TEST PASSED');

assert.ok(isTinyOrIcon('<img class="site-logo" src="https://x.com/l.png">'));
assert.ok(isTinyOrIcon('<img width="32" height="32" src="https://x.com/i.png">'));
assert.ok(isTinyOrIcon('<img style="width: 48px" src="https://x.com/i.png">'));
assert.ok(!isTinyOrIcon('<img width="800" height="600" src="https://x.com/big.jpg">'));
assert.equal(images('<img class="icon" src="https://1.bp.blogspot.com/s1600/i.png">', 5, { site: env.SITE }).length, 0);
console.error('TINY/ICON TEST PASSED');

assert.deepEqual(
  images('<img srcset="https://1.bp.blogspot.com/s400/a.jpg 400w, https://1.bp.blogspot.com/s1600/a.jpg 1600w" src="https://1.bp.blogspot.com/s72/a.jpg">', 5, { site: env.SITE }),
  ['https://1.bp.blogspot.com/s1600/a.jpg'],
);
console.error('SRCSET TEST PASSED');

assert.deepEqual(
  images('<img src="https://lh3.googleusercontent.com/abc=w400-h300">', 5, { site: env.SITE }),
  ['https://lh3.googleusercontent.com/abc=s1600'],
);
assert.deepEqual(
  images('<img src="https://1.bp.blogspot.com/blank.png" data-src="https://1.bp.blogspot.com/s1600/real.jpg">', 5, { site: env.SITE }),
  ['https://1.bp.blogspot.com/s1600/real.jpg'],
);
console.error('IMAGE FIX TESTS PASSED');

const many = Array.from({ length: 12 }, (_, i) => `<img src="https://1.bp.blogspot.com/s1600/${i}.jpg">`).join('');
assert.equal(images(many, 50, { site: env.SITE }).length, 12);
console.error('MULTI IMAGE TEST PASSED');

const [pin] = items([{ ...entry, content: { $t: `<img alt="Red car parked" src="${bloggerImg}">` } }], 5, { site: env.SITE });
assert.ok(pin.desc.includes('Red car'));
console.error('ITEMS ALT TEST PASSED');

assert.equal(capPins([1, 2, 3], 2).length, 2);
assert.deepEqual(oldBatchQuery(1, 3), { 'start-index': '4', 'max-results': '3' });
console.error('CAP + BATCH TEST PASSED');

const d = dedupePins([{ img: bloggerImg, title: 'A' }, { img: bloggerImg, title: 'B' }]);
assert.equal(d.length, 1);
console.error('DEDUPE TEST PASSED');

assert.equal((await worker.fetch(new Request('https://pins.shivam-das.online/'), env)).status, 404);
console.error('ALL IMAGE POLICY TESTS PASSED');

import { decode, mimeForImage, safeImgUrl } from '../src/worker.js';

// 3.1 / 3.2 decode
assert.equal(decode('a=1&amp;b=2'), 'a=1&b=2');
assert.equal(decode('a=1&amp;amp;b=2'), 'a=1&b=2');
assert.equal(decode('&#x2F;path'), '/path');
assert.equal(decode('&#47;path'), '/path');
assert.equal(decode('&apos;x&apos;'), "'x'");
assert.equal(safeImgUrl('https://x.com/a.jpg?quality=70&amp;strip=all'), 'https://x.com/a.jpg?quality=70&strip=all');
// xml escape of safe url should be single &amp;
assert.ok(!safeImgUrl('https://x.com/a?x=1&amp;y=2').includes('&amp;'));
console.error('DECODE / SAFE URL TEST PASSED');

// 3.4 mime
assert.equal(mimeForImage('https://x.com/a.PNG?w=1'), 'image/png');
assert.equal(mimeForImage('https://x.com/a.webp'), 'image/webp');
assert.equal(mimeForImage('https://x.com/a.jpg?format=png'), 'image/jpeg'); // path wins
assert.equal(mimeForImage('https://x.com/noext'), 'image/jpeg');
console.error('MIME TEST PASSED');

// 3.5 502 no leak
globalThis.fetch = async () => { throw new Error('secret blogger token xyz'); };
const bad = await worker.fetch(new Request('https://pins.shivam-das.online/feed.xml'), env);
assert.equal(bad.status, 502);
const badBody = await bad.text();
assert.equal(badBody, 'Feed temporarily unavailable');
assert.ok(!badBody.includes('secret'));
console.error('502 SAFE TEST PASSED');

// enclosure in RSS uses decoded then xml-escaped once
const blog = 'https://1.bp.blogspot.com/s1600/a.jpg?x=1&amp;y=2';
globalThis.fetch = async () => new Response(JSON.stringify({
  feed: { entry: [{
    title: { $t: 'T' },
    content: { $t: `<img src="${blog}">` },
    published: { $t: '2026-12-30T12:00:00Z' },
    link: [{ rel: 'alternate', href: 'https://www.shivam-das.online/p' }],
  }] },
}));
const feed = await (await worker.fetch(new Request('https://pins.shivam-das.online/feed.xml'), env)).text();
assert.ok(feed.includes('x=1&amp;y=2'), 'xml should escape & once');
assert.ok(!feed.includes('&amp;amp;'), 'no double entity');
assert.ok(feed.includes('type="image/jpeg"'));
console.error('ENCLOSURE ENTITY TEST PASSED');
console.error('SECTION 3 ALL PASSED');

import { staggerPubDates, dayIndex } from '../src/worker.js';

// 4.x dayIndex
assert.equal(dayIndex('2026-12-30', Date.parse('2026-12-30T12:00:00Z')), 0);
assert.equal(dayIndex('2026-12-30', Date.parse('2026-12-31T01:00:00Z')), 1);
assert.equal(dayIndex('not-a-date'), 0);
console.error('DAY INDEX TEST PASSED');

// 4.x stagger unique decreasing dates
const st = staggerPubDates([{ img: 'a' }, { img: 'b' }, { img: 'c' }], Date.parse('2026-12-30T12:00:00Z'), 1000);
assert.equal(st.length, 3);
const times = st.map(x => Date.parse(x.date));
assert.ok(times[0] > times[1] && times[1] > times[2]);
assert.equal(times[0] - times[1], 1000);
console.error('STAGGER TEST PASSED');

// feed has staggered pubDates when external allowed
env.ALLOW_EXTERNAL_IMAGES = '1';
const multi = {
  title: { $t: 'M' },
  content: { $t: '<img src="https://cdn.example.com/1.jpg"><img src="https://cdn.example.com/2.jpg">' },
  published: { $t: '2025-01-01T00:00:00Z' },
  link: [{ rel: 'alternate', href: 'https://www.shivam-das.online/p/m' }],
};
globalThis.fetch = async (u) => {
  const isOld = String(u).includes('published-max');
  return new Response(JSON.stringify({
    feed: { entry: isOld ? [multi] : [] },
  }));
};
const xml4 = await (await worker.fetch(new Request('https://pins.shivam-das.online/feed.xml'), env)).text();
const pubs = [...xml4.matchAll(/<pubDate>(.*?)<\/pubDate>/g)].map(m => Date.parse(m[1]));
assert.equal(pubs.length, 2);
assert.ok(pubs[0] > pubs[1]);
console.error('SECTION 4 FEED STAGGER PASSED');
console.error('SECTION 4 ALL PASSED');

import { normImg } from '../src/worker.js';

// 5.1 same image different size query → one key
assert.equal(
  normImg('https://hips.hearstapps.com/x.jpg?crop=1&quality=70'),
  normImg('https://hips.hearstapps.com/x.jpg?quality=90&crop=1'),
);
assert.equal(
  normImg('https://lh3.googleusercontent.com/abc=w400-h300'),
  normImg('https://lh3.googleusercontent.com/abc=s1600'),
);
assert.equal(
  normImg('https://1.bp.blogspot.com/-x/s72/photo.jpg'),
  normImg('https://1.bp.blogspot.com/-x/s1600/photo.jpg'),
);
console.error('5.1 NORMIMG TEST PASSED');

// 5.1 dedupe across size variants
const dd = dedupePins([
  { img: 'https://cdn.example.com/a.jpg?w=400' },
  { img: 'https://cdn.example.com/a.jpg?w=1200' },
  { img: 'https://cdn.example.com/b.jpg' },
]);
assert.equal(dd.length, 2);
console.error('5.1 DEDUPE SIZE TEST PASSED');

// 5.3 guid stable in feed
env.ALLOW_EXTERNAL_IMAGES = '1';
globalThis.fetch = async () => new Response(JSON.stringify({
  feed: { entry: [{
    title: { $t: 'G' },
    content: { $t: '<img src="https://cdn.example.com/photo.jpg?quality=70&amp;w=800">' },
    published: { $t: '2026-12-30T12:00:00Z' },
    link: [{ rel: 'alternate', href: 'https://www.shivam-das.online/p/g' }],
  }] },
}));
const gxml = await (await worker.fetch(new Request('https://pins.shivam-das.online/feed.xml'), env)).text();
const guid = gxml.match(/<guid[^>]*>(.*?)<\/guid>/)?.[1];
assert.ok(guid);
assert.ok(!guid.includes('quality'), 'guid should not carry size query: ' + guid);
assert.ok(!guid.includes('&amp;amp;'));
console.error('5.3 GUID STABLE TEST PASSED');

// 5.2 label path still works separately (cannot block dual subscribe in code)
const lab = await worker.fetch(new Request('https://pins.shivam-das.online/feed/Tech.xml'), {
  ...env,
  ALLOW_EXTERNAL_IMAGES: '1',
});
assert.equal(lab.status, 200);
console.error('5.2 LABEL FEED OK');

console.error('SECTION 5 ALL PASSED');

import { normalizeLabel, bloggerLabelPath } from '../src/worker.js';

assert.equal(normalizeLabel('  Tech  '), 'Tech');
assert.equal(normalizeLabel('Black+Doves+Season+2'), 'Black Doves Season 2');
assert.equal(normalizeLabel('Black%20Doves'), 'Black Doves');
assert.equal(normalizeLabel('a/b'), '');
assert.equal(bloggerLabelPath('Roblox'), '/-/Roblox');
assert.ok(bloggerLabelPath('Black Doves').includes('Black'));
assert.ok(bloggerLabelPath('Black Doves').includes('%20') || bloggerLabelPath('Black Doves').includes('Black'));
console.error('6 LABEL NORM TEST PASSED');

// 6.2 conflict
const conflict = await worker.fetch(
  new Request('https://pins.shivam-das.online/feed/Tech.xml'),
  { ...env, ONLY_LABEL: 'Roblox', ALLOW_EXTERNAL_IMAGES: '1' },
);
assert.equal(conflict.status, 400);
assert.ok((await conflict.text()).includes('Label conflict'));
console.error('6.2 CONFLICT TEST PASSED');

// 6.3 empty label → header + description
globalThis.fetch = async () => new Response(JSON.stringify({ feed: { entry: [] } }));
const empty = await worker.fetch(
  new Request('https://pins.shivam-das.online/feed/NoSuchLabelXYZ.xml'),
  { ...env, ALLOW_EXTERNAL_IMAGES: '1', ONLY_LABEL: '' },
);
assert.equal(empty.status, 200);
assert.equal(empty.headers.get('x-pin-label-empty'), '1');
assert.equal(empty.headers.get('x-pin-label'), 'NoSuchLabelXYZ');
assert.ok((await empty.text()).includes('No posts'));
console.error('6.3 EMPTY LABEL TEST PASSED');

// 6.4 path label used
globalThis.fetch = async (u) => {
  globalThis.__lastBlogUrl = String(u);
  return new Response(JSON.stringify({ feed: { entry: [] } }));
};
await worker.fetch(new Request('https://pins.shivam-das.online/feed/Roblox.xml'), {
  ...env, ONLY_LABEL: '', ALLOW_EXTERNAL_IMAGES: '1',
});
assert.ok(globalThis.__lastBlogUrl.includes('/-/Roblox'), globalThis.__lastBlogUrl);
console.error('6.4 LABEL PATH TEST PASSED');
console.error('SECTION 6 ALL PASSED');

import { goodAlt, smartCut, pinTitle, pinDesc } from '../src/worker.js';

assert.equal(goodAlt('Red sports car on a road'), true);
assert.equal(goodAlt('IMG_2041.jpg'), false);
assert.equal(goodAlt('DSC_0001'), false);
assert.equal(goodAlt('photo'), false);
console.error('7 GOODALT TEST PASSED');

assert.ok(smartCut('Hello world is fine. More text here that goes on and on forever really yes.', 40).includes('fine.'));
assert.equal(pinTitle('My Post', 'IMG_99.jpg', 1), 'My Post (2)');
assert.equal(pinTitle('My Post', 'A beautiful sunset over the ocean waves', 0).startsWith('A beautiful'), true);
assert.ok(pinDesc('Article body here.', 'Nice alt text here', 'Tech').includes('Topics: Tech'));
console.error('7 TITLE DESC TEST PASSED');

// 8 healthz
const hz = await worker.fetch(new Request('https://pins.shivam-das.online/healthz'), env);
assert.equal(hz.status, 200);
const hzj = await hz.json();
assert.equal(hzj.ok, true);
assert.equal(hzj.service, 'pinbot');
console.error('8 HEALTHZ TEST PASSED');

// 8 partial: one blogger call fails
let n = 0;
globalThis.fetch = async () => {
  n++;
  if (n === 1) throw new Error('network');
  return new Response(JSON.stringify({
    feed: { entry: [{
      title: { $t: 'Ok' },
      content: { $t: '<img src="https://cdn.example.com/a.jpg">' },
      published: { $t: '2026-12-30T12:00:00Z' },
      link: [{ rel: 'alternate', href: 'https://www.shivam-das.online/p/ok' }],
    }] },
  }));
};
const partial = await worker.fetch(new Request('https://pins.shivam-das.online/feed.xml'), {
  ...env, ALLOW_EXTERNAL_IMAGES: '1',
});
assert.equal(partial.status, 200);
assert.ok(Number(partial.headers.get('x-pin-count')) >= 1);
console.error('8 PARTIAL FEED TEST PASSED');
console.error('SECTION 7+8 ALL PASSED');
