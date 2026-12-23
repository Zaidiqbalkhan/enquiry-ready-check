#!/usr/bin/env node
'use strict';

const fs = require('node:fs');
const { auditHtml, checkLinks } = require('../src/check');

const HELP = `EnquiryReady Check — does your website let ready visitors reach you?

Usage:
  enquiry-ready <url-or-file.html> [--check-links] [--json] [--strict]

Examples:
  enquiry-ready https://your-website.com
  enquiry-ready ./dist/index.html
  enquiry-ready https://your-website.com --check-links

It reads one page and reports silent enquiry leaks: dead buttons,
forms with nowhere to go, phone numbers that cannot be tapped,
missing share previews, placeholder links, and more.
It never submits a form. Only a real test enquiry proves delivery.

Exit code: 1 when errors are found (with --strict, warnings too).
`;

async function main() {
  const args = process.argv.slice(2);
  if (args.length === 0 || args.includes('--help') || args.includes('-h')) {
    console.log(HELP);
    process.exit(args.length === 0 ? 1 : 0);
  }
  const target = args.find((a) => !a.startsWith('--'));
  const asJson = args.includes('--json');
  const strict = args.includes('--strict');
  const withLinks = args.includes('--check-links');

  let html;
  let url = null;
  if (/^https?:\/\//i.test(target)) {
    url = target;
    const res = await fetch(target, {
      redirect: 'follow',
      signal: AbortSignal.timeout(15000),
      headers: { 'user-agent': 'enquiry-ready-check/1.0' },
    });
    if (!res.ok) {
      console.error(`Could not fetch ${target} — HTTP ${res.status}`);
      process.exit(2);
    }
    url = res.url;
    html = await res.text();
  } else {
    html = fs.readFileSync(target, 'utf8');
  }

  const report = auditHtml(html, { url });

  let linkResults = null;
  if (withLinks) {
    if (!url) {
      console.error('--check-links needs a live URL (relative links in a file cannot be resolved).');
      process.exit(2);
    }
    linkResults = await checkLinks(html, url);
    for (const r of linkResults.filter((x) => !x.ok)) {
      report.findings.push({
        severity: 'error',
        code: 'broken-link',
        message: `Broken link: ${r.url} (${r.error || 'HTTP ' + r.status}).`,
        fix: 'Fix the destination or remove the link.',
      });
    }
    report.summary.errors = report.findings.filter((f) => f.severity === 'error').length;
    report.score = Math.max(0,
      100 - report.summary.errors * 15 - report.summary.warnings * 6 - report.summary.info * 2);
  }

  if (asJson) {
    console.log(JSON.stringify({ target: url || target, ...report, links: linkResults }, null, 2));
  } else {
    const icon = { error: '✗', warn: '!', info: 'i' };
    console.log(`\nEnquiryReady Check — ${url || target}`);
    console.log(`Score: ${report.score}/100  (${report.summary.errors} errors, ${report.summary.warnings} warnings, ${report.summary.info} info)`);
    console.log(`Found: ${report.summary.forms} form(s), ${report.summary.links} link(s), ${report.summary.telLinks} tap-to-call, ${report.summary.mailtoLinks} email link(s)\n`);
    if (report.findings.length === 0) {
      console.log('No enquiry-path problems found in the markup.');
      console.log('Still send yourself one real test enquiry — only that proves delivery.\n');
    }
    for (const sev of ['error', 'warn', 'info']) {
      for (const f of report.findings.filter((x) => x.severity === sev)) {
        console.log(`${icon[sev]} [${f.code}] ${f.message}`);
        console.log(`    Fix: ${f.fix}`);
      }
    }
    if (linkResults) {
      const bad = linkResults.filter((r) => !r.ok).length;
      console.log(`\nLinks checked: ${linkResults.length}, broken: ${bad}`);
    }
    console.log('');
  }

  const failed = report.summary.errors > 0 || (strict && report.summary.warnings > 0);
  process.exit(failed ? 1 : 0);
}

main().catch((e) => {
  console.error('Error:', e.message);
  process.exit(2);
});
