'use strict';

const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { auditHtml, checkLinks } = require('../src/check');

let passed = 0;
let failed = 0;
function check(name, cond) {
  if (cond) { passed++; console.log(`  ok — ${name}`); }
  else { failed++; console.log(`  FAIL — ${name}`); }
}
const codes = (r) => r.findings.map((f) => f.code);

async function main() {
  const broken = fs.readFileSync(path.join(__dirname, '../examples/broken.html'), 'utf8');
  const healthy = fs.readFileSync(path.join(__dirname, '../examples/healthy.html'), 'utf8');

  console.log('Broken sample:');
  const b = auditHtml(broken, { url: 'https://brightclean.example/' });
  for (const code of ['missing-viewport', 'missing-share-preview', 'dead-links',
    'placeholder-links', 'phone-not-tappable', 'email-not-linked',
    'form-action-unclear', 'form-too-long', 'form-no-submit', 'email-input-type']) {
    check(`flags ${code}`, codes(b).includes(code));
  }
  check('broken score is low (< 40)', b.score < 40);

  console.log('Healthy sample:');
  const h = auditHtml(healthy, { url: 'https://brightclean.example/' });
  check('no errors', h.summary.errors === 0);
  check('no warnings', h.summary.warnings === 0);
  check('score is 100', h.score === 100);

  console.log('Edge cases:');
  const noContact = auditHtml('<html><head><title>A perfectly fine long title</title></head><body><p>Hello</p></body></html>');
  check('flags no-contact-path', codes(noContact).includes('no-contact-path'));

  const httpPage = auditHtml(healthy, { url: 'http://brightclean.example/' });
  check('flags not-https', codes(httpPage).includes('not-https'));

  const jsForm = auditHtml(healthy.replace('action="/api/quote"', 'onsubmit="return send(event)"'),
    { url: 'https://brightclean.example/' });
  check('JS-handled form is a warning, not an error',
    jsForm.findings.some((f) => f.code === 'form-action-unclear' && f.severity === 'warn'));

  console.log('Link checking (local server):');
  const server = http.createServer((req, res) => {
    if (req.url === '/ok') { res.writeHead(200); res.end('ok'); }
    else if (req.url === '/head-no') {
      if (req.method === 'HEAD') { res.writeHead(405); res.end(); }
      else { res.writeHead(200); res.end('ok'); }
    } else { res.writeHead(404); res.end('nope'); }
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${server.address().port}/`;
  const links = await checkLinks(
    '<a href="/ok">ok</a><a href="/missing">missing</a><a href="/head-no">fallback</a><a href="mailto:a@b.co">mail</a>',
    base);
  server.close();
  check('200 link ok', links.find((l) => l.url.endsWith('/ok')).ok === true);
  check('404 link broken', links.find((l) => l.url.endsWith('/missing')).ok === false);
  check('HEAD 405 falls back to GET', links.find((l) => l.url.endsWith('/head-no')).ok === true);
  check('mailto links are not fetched', links.length === 3);

  console.log('CLI:');
  const cli = path.join(__dirname, '../bin/enquiry-ready.js');
  let exitCode = 0;
  try {
    execFileSync('node', [cli, path.join(__dirname, '../examples/broken.html')], { encoding: 'utf8' });
  } catch (e) { exitCode = e.status; }
  check('broken sample exits 1', exitCode === 1);

  const out = execFileSync('node', [cli, path.join(__dirname, '../examples/healthy.html'), '--json'], { encoding: 'utf8' });
  const parsed = JSON.parse(out);
  check('healthy sample exits 0 with JSON score 100', parsed.score === 100);

  console.log(`\n${passed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
}

main().catch((e) => { console.error(e); process.exit(1); });
