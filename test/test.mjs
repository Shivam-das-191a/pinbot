import assert from 'node:assert/strict';
import worker, { images, items, dedupePins, capPins, oldBatchQuery } from '../src/worker.js';

const env = {
  SITE: 'https://www.shivam-das.online',
  START_DATE: '2026-12-30',
  POSTS_PER_DAY: '3',
  MAX_IMAGES_PER_POST: '50',
  MAX_PINS_PER_FEED: '200',
  FRESH_MAX_POSTS: '25',
  ONLY_LABEL: '',
};

const entry = {
  title: { $t: 'A & B' },
  content: { $t: '<img src="https://x.com/a.jpg"><img src="https://x.com/b.jpg">' },
  published: { $t: '2026-12-30T12:00:00Z' },
  link: [{ rel: 'alternate', href: 'https://www.shivam-das.online/p/a' }],
  category: [{ term: 'Tech' }],
};

globalThis.fetch = async () => new Response(JSON.stringify({
  feed: { entry: [entry] },
}), { headers: { 'content-type': 'application/json' } });

const res = await worker.fetch(new Request('https://pins.shivam-das.online/feed.xml'), env);
const out = await res.text();
assert.equal(res.status, 200);
assert.equal(out.match(/<item>/g).length, 2);
assert.ok(out.includes('A &amp; B'));
assert.equal(res.headers.get('x-pin-cap'), '200');
assert.equal(res.headers.get('x-pin-count'), '2');
assert.equal((await worker.fetch(new Request('https://pins.shivam-das.online/'), env)).status, 404);
console.error('ALL TESTS PASSED');

const many = Array.from({ length: 12 }, (_, i) => `<img src="https://x.com/${i}.jpg">`).join('');
assert.equal(images(many, 50).length, 12);
console.error('MULTI IMAGE TEST PASSED');

assert.equal(images('<img src="https://x.com/w.jpg" width="320" height="180">', 5).length, 1);
assert.deepEqual(images('<img src="https://x.com/blank.png" data-src="https://x.com/real.jpg">', 5), ['https://x.com/real.jpg']);
assert.deepEqual(images('<img src="https://lh3.googleusercontent.com/abc=w400-h300">', 5), ['https://lh3.googleusercontent.com/abc=s1600']);
const [pin] = items([{ ...entry, content: { $t: '<img alt="Red car" src="https://x.com/c.jpg">' } }], 5);
assert.ok(pin.desc.startsWith('Red car. '));
console.error('IMAGE FIX TESTS PASSED');

const mk = (name, date) => ({ title: { $t: name }, content: { $t: `<img src="https://x.com/${name}.jpg">` },
  published: { $t: date }, link: [{ rel: 'alternate', href: 'https://www.shivam-das.online/' + name }] });
globalThis.fetch = async u => new Response(JSON.stringify({ feed: { entry:
  u.includes('published-max') ? [mk('oldpost', '2025-01-01T00:00:00Z')] : [mk('newpost', '2026-12-30T00:00:00Z')] } }));
const xmlOut = await (await worker.fetch(new Request('https://pins.shivam-das.online/feed.xml'), env)).text();
const [newDate, oldDate] = [...xmlOut.matchAll(/<pubDate>(.*?)<\/pubDate>/g)].map(m => Date.parse(m[1]));
assert.ok(xmlOut.indexOf('newpost') < xmlOut.indexOf('oldpost'));
assert.ok(newDate < oldDate);
console.error('NEW FIRST TEST PASSED');

const pics = items([{ ...entry, content: { $t: '<img alt="Red sports car on a road" src="https://x.com/1.jpg"><img alt="IMG_2041.jpg" src="https://x.com/2.jpg"><img src="https://x.com/3.jpg">' } }], 5);
assert.deepEqual(pics.map(x => x.title), ['Red sports car on a road', 'A & B', 'A & B']);
console.error('PIN TITLE TEST PASSED');

const d = dedupePins([
  { img: 'https://x.com/a.jpg', title: 'A' },
  { img: 'https://x.com/a.jpg', title: 'B' },
  { img: 'https://x.com/b.jpg', title: 'C' },
]);
assert.equal(d.length, 2);
assert.equal(d[0].title, 'A');
assert.equal(d[1].title, 'C');
console.error('DEDUPE TEST PASSED');

// --- 1.1 / 1.5 pin cap ---
assert.equal(capPins([{ img: '1' }, { img: '2' }, { img: '3' }], 2).length, 2);
assert.equal(capPins([{ img: '1' }], 200).length, 1);
assert.equal(capPins([{ img: '1' }, { img: '2' }], 0).length, 2); // invalid max → no cut
env.MAX_PINS_PER_FEED = '1';
globalThis.fetch = async () => new Response(JSON.stringify({ feed: { entry: [entry] } }));
const capped = await (await worker.fetch(new Request('https://pins.shivam-das.online/feed.xml'), env)).text();
assert.equal(capped.match(/<item>/g).length, 1);
console.error('PIN CAP TEST PASSED');

// --- 1.2 no double batch ---
assert.deepEqual(oldBatchQuery(0, 3), { 'start-index': '1', 'max-results': '3' });
assert.deepEqual(oldBatchQuery(1, 3), { 'start-index': '4', 'max-results': '3' }); // not 6
assert.deepEqual(oldBatchQuery(2, 200), { 'start-index': '401', 'max-results': '200' });
console.error('OLD BATCH NO-OVERLAP TEST PASSED');

// --- 1.4 fresh max from env ---
env.MAX_PINS_PER_FEED = '200';
env.FRESH_MAX_POSTS = '7';
let seenFresh = '';
globalThis.fetch = async (u) => {
  if (String(u).includes('published-min')) seenFresh = String(u);
  return new Response(JSON.stringify({ feed: { entry: [entry] } }));
};
await worker.fetch(new Request('https://pins.shivam-das.online/feed.xml'), env);
assert.ok(seenFresh.includes('max-results=7'), seenFresh);
console.error('FRESH MAX TEST PASSED');

console.error('ALL NEW FIX TESTS PASSED');
