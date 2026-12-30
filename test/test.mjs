import assert from 'node:assert';
import worker, { images, items } from '../src/worker.js';

const html = '<p>Hello &amp; welcome</p><img src="https://blogger.googleusercontent.com/a/s320/p.jpg"><img src="https://x.com/i.png" width="32"><img src="https://x.com/b.png" width="100%">';
assert.deepEqual(images(html, 20), ['https://blogger.googleusercontent.com/a/s1600/p.jpg', 'https://x.com/b.png']);

const entry = { title: { $t: 'A & B' }, content: { $t: html }, published: { $t: '2026-01-01T00:00:00Z' },
  link: [{ rel: 'alternate', href: 'https://www.shivam-das.online/2026/01/a.html' }] };
globalThis.fetch = async u => new Response(JSON.stringify({ feed: { entry: u.includes('published-max') ? [entry] : [] } }));

const env = { SITE: 'https://www.shivam-das.online', START_DATE: '2026-12-30' };
const res = await worker.fetch(new Request('https://pins.shivam-das.online/feed.xml'), env);
const out = await res.text();
assert.equal(res.status, 200);
assert.equal(out.match(/<item>/g).length, 2);
assert.ok(out.includes('A &amp; B') && out.includes(''));
process.stdout.write(out, () => {});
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

import { dedupePins } from '../src/worker.js';
const d = dedupePins([
  { img: 'https://x.com/a.jpg', title: 'A' },
  { img: 'https://x.com/a.jpg', title: 'B' },
  { img: 'https://x.com/b.jpg', title: 'C' },
]);
assert.equal(d.length, 2);
assert.equal(d[0].title, 'A');
assert.equal(d[1].title, 'C');
console.error('DEDUPE TEST PASSED');
