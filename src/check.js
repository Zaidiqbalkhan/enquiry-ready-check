'use strict';

/**
 * EnquiryReady Check — audit the enquiry path of a web page.
 *
 * Reads one page of HTML (a live URL or a local file) and reports the
 * silent failures that lose enquiries from visitors who already decided
 * to make contact: dead call-to-action links, forms with nowhere to go,
 * phone numbers that cannot be tapped, missing share previews, and more.
 *
 * It never submits a form and never sends anything anywhere. A clean
 * report means the markup looks right; only a real test enquiry proves
 * delivery to an inbox or CRM.
 */

const PLACEHOLDER_HOSTS = [
  'example.com', 'example.org', 'example.net',
  'yoursite.com', 'your-site.com', 'yourdomain.com', 'domain.com',
  'localhost', '127.0.0.1',
];

function stripTags(html) {
  return html
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function attr(tag, name) {
  const re = new RegExp(name + '\\s*=\\s*(?:"([^"]*)"|\'([^\']*)\'|([^\\s>]+))', 'i');
  const m = tag.match(re);
  if (!m) return null;
  return (m[1] !== undefined ? m[1] : m[2] !== undefined ? m[2] : m[3]).trim();
}

function allTags(html, name) {
  const re = new RegExp('<' + name + '\\b[^>]*>', 'gi');
  return html.match(re) || [];
}

function metaContent(html, key, value) {
  for (const tag of allTags(html, 'meta')) {
    const k = attr(tag, key);
    if (k && k.toLowerCase() === value) return attr(tag, 'content');
  }
  return null;
}

/**
 * Audit one page of HTML.
 * @param {string} html
 * @param {{url?: string}} [options] page URL when known (enables HTTPS checks)
 * @returns {{score:number, findings:Array, summary:object}}
 */
function auditHtml(html, options = {}) {
  const findings = [];
  const add = (severity, code, message, fix) =>
    findings.push({ severity, code, message, fix });

  const url = options.url || null;
  const isHttps = url ? /^https:/i.test(url) : null;
  const text = stripTags(html);

  // --- Basics a visitor (and a phone) needs -----------------------------
  const titleMatch = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  const title = titleMatch ? stripTags(titleMatch[1]) : '';
  if (!title) {
    add('error', 'missing-title', 'Page has no <title>.',
      'Add a descriptive title: what you do, for whom, where.');
  } else if (title.length < 15) {
    add('warn', 'short-title', `Title is very short ("${title}").`,
      'Make the title describe the offer, not just the business name.');
  }

  const description = metaContent(html, 'name', 'description');
  if (!description) {
    add('warn', 'missing-meta-description', 'No meta description.',
      'Add one sentence that gives searchers a reason to click.');
  }

  if (!metaContent(html, 'name', 'viewport')) {
    add('error', 'missing-viewport', 'No viewport meta tag — the page will not scale on phones.',
      'Add <meta name="viewport" content="width=device-width, initial-scale=1">.');
  }

  const ogTitle = metaContent(html, 'property', 'og:title');
  const ogImage = metaContent(html, 'property', 'og:image');
  if (!ogTitle || !ogImage) {
    add('warn', 'missing-share-preview',
      `Share preview is incomplete (${!ogTitle ? 'no og:title' : ''}${!ogTitle && !ogImage ? ', ' : ''}${!ogImage ? 'no og:image' : ''}) — the link looks broken when shared.`,
      'Add og:title, og:description and og:image so shared links look professional.');
  }

  if (isHttps === false) {
    add('error', 'not-https', 'Page is served over plain HTTP — browsers warn visitors away.',
      'Serve the site over HTTPS with a valid certificate.');
  }
  if (isHttps) {
    const mixed = (html.match(/(?:src|href)\s*=\s*["']http:\/\//gi) || []).length;
    if (mixed > 0) {
      add('warn', 'mixed-content', `${mixed} resource(s) still load over http:// on an HTTPS page.`,
        'Update every http:// asset/link to https://.');
    }
  }

  // --- Links: dead CTAs and placeholders --------------------------------
  const anchors = allTags(html, 'a');
  const hrefs = anchors.map((t) => attr(t, 'href'));
  const deadLinks = hrefs.filter(
    (h) => h === null || h === '' || h === '#' || /^javascript:/i.test(h || '')
  ).length;
  if (deadLinks > 0) {
    add('error', 'dead-links',
      `${deadLinks} link(s) point nowhere (href="#", empty, or javascript:) — a visitor who clicks one is lost.`,
      'Point every button at a real page, section, tel: or mailto: link, or remove it.');
  }

  const placeholderLinks = hrefs.filter((h) => {
    if (!h) return false;
    try {
      const host = new URL(h, url || 'https://placeholder.invalid').hostname;
      return PLACEHOLDER_HOSTS.includes(host) && !(url && new URL(url).hostname === host);
    } catch { return false; }
  }).length;
  if (placeholderLinks > 0) {
    add('error', 'placeholder-links',
      `${placeholderLinks} link(s) still point at a placeholder address (example.com / yoursite.com / localhost).`,
      'Replace placeholder URLs with the real destination before launch.');
  }

  // --- Contact paths ------------------------------------------------------
  const telLinks = hrefs.filter((h) => h && /^tel:/i.test(h)).length;
  const mailtoLinks = hrefs.filter((h) => h && /^mailto:/i.test(h)).length;

  const phoneInText = /(?:\+?\d[\d\s().-]{6,}\d)/.test(text);
  if (phoneInText && telLinks === 0) {
    add('warn', 'phone-not-tappable',
      'A phone number is shown as plain text with no tel: link — on a phone it cannot be tapped to call.',
      'Wrap the number in <a href="tel:+..."> so one tap starts the call.');
  }

  const emailInText = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/.test(text);
  if (emailInText && mailtoLinks === 0) {
    add('warn', 'email-not-linked',
      'An email address is shown as plain text with no mailto: link.',
      'Wrap it in <a href="mailto:...">, or better, offer a short form as well.');
  }

  // --- Forms --------------------------------------------------------------
  const formBlocks = html.match(/<form\b[\s\S]*?<\/form>/gi) || [];
  if (formBlocks.length === 0 && telLinks === 0 && mailtoLinks === 0) {
    add('error', 'no-contact-path',
      'No contact form, no tap-to-call link and no email link on this page — a ready visitor has no way to reach you.',
      'Add at least one clear contact path: a short form, a tel: link, or a mailto: link.');
  } else if (formBlocks.length === 0) {
    add('info', 'no-form',
      'No form on this page (contact relies on phone/email links).',
      'A short form also captures enquiries outside calling hours.');
  }

  formBlocks.forEach((block, i) => {
    const openTag = block.match(/<form\b[^>]*>/i)[0];
    const action = attr(openTag, 'action');
    const label = formBlocks.length > 1 ? `Form ${i + 1}` : 'The form';
    if (!action || action === '#' || /^javascript:/i.test(action)) {
      add('warn', 'form-action-unclear',
        `${label} has no real action (${action ? `action="${action}"` : 'no action attribute'}) — if JavaScript does not handle it, submissions go nowhere.`,
        'Point the form at a real endpoint, or verify the JS handler delivers to an inbox/CRM with a test enquiry.');
    } else {
      try {
        const host = new URL(action, url || 'https://placeholder.invalid').hostname;
        if (PLACEHOLDER_HOSTS.includes(host) && !(url && new URL(url).hostname === host)) {
          add('error', 'form-placeholder-action',
            `${label} submits to a placeholder address (${action}).`,
            'Replace the placeholder endpoint with the real one.');
        }
      } catch { /* relative action is fine */ }
    }

    const fields = (block.match(/<(?:input|textarea|select)\b/gi) || []).length;
    const hidden = (block.match(/<input\b[^>]*type\s*=\s*["']?hidden/gi) || []).length;
    const visibleFields = fields - hidden;
    if (visibleFields > 7) {
      add('warn', 'form-too-long',
        `${label} asks for ${visibleFields} fields — long forms lose people halfway.`,
        'Ask only what you need to reply; collect the rest after first contact.');
    }

    const hasSubmit = /<button\b[^>]*type\s*=\s*["']?submit/i.test(block)
      || /<input\b[^>]*type\s*=\s*["']?submit/i.test(block)
      || /<button\b(?![^>]*type\s*=)[^>]*>/i.test(block);
    if (!hasSubmit) {
      add('error', 'form-no-submit', `${label} has no submit button.`,
        'Add a clear submit button ("Send enquiry", "Request a quote").');
    }

    const emailInputs = block.match(/<input\b[^>]*>/gi) || [];
    const looksEmail = emailInputs.filter((t) =>
      /email/i.test(attr(t, 'name') || '') || /email/i.test(attr(t, 'placeholder') || ''));
    const wrongType = looksEmail.filter((t) =>
      (attr(t, 'type') || 'text').toLowerCase() !== 'email');
    if (wrongType.length > 0) {
      add('info', 'email-input-type',
        `${label}: the email field is not type="email", so phones show the wrong keyboard and typos pass silently.`,
        'Use type="email" (and type="tel" for phone) for the right keyboard and basic validation.');
    }
  });

  // --- Trust / measurement hints -----------------------------------------
  const images = allTags(html, 'img');
  const missingAlt = images.filter((t) => {
    const alt = attr(t, 'alt');
    return alt === null || alt === '';
  }).length;
  if (images.length > 0 && missingAlt > 0) {
    add('info', 'images-missing-alt',
      `${missingAlt} of ${images.length} image(s) have no alt text.`,
      'Add short alt text — it helps accessibility and image search.');
  }

  const analyticsHints = ['gtag(', 'googletagmanager', 'plausible', 'umami',
    'clarity.ms', 'connect.facebook.net', 'analytics'];
  if (!analyticsHints.some((h) => html.toLowerCase().includes(h))) {
    add('info', 'no-analytics-hint',
      'No analytics tag found in the markup — enquiries may be unmeasurable.',
      'Add privacy-respecting analytics and track form submissions, not just clicks.');
  }

  const summary = {
    errors: findings.filter((f) => f.severity === 'error').length,
    warnings: findings.filter((f) => f.severity === 'warn').length,
    info: findings.filter((f) => f.severity === 'info').length,
    links: anchors.length,
    forms: formBlocks.length,
    telLinks,
    mailtoLinks,
  };
  const score = Math.max(0, 100 - summary.errors * 15 - summary.warnings * 6 - summary.info * 2);
  return { score, findings, summary };
}

/** Optionally verify that links actually resolve (HEAD, GET fallback). */
async function checkLinks(html, baseUrl, { limit = 50, timeoutMs = 8000 } = {}) {
  const hrefs = [...new Set(
    allTags(html, 'a').map((t) => attr(t, 'href')).filter(Boolean)
  )].filter((h) => !/^(#|mailto:|tel:|javascript:)/i.test(h));

  const results = [];
  for (const href of hrefs.slice(0, limit)) {
    let target;
    try { target = new URL(href, baseUrl).href; } catch { continue; }
    if (!/^https?:/i.test(target)) continue;
    let status = null;
    let error = null;
    for (const method of ['HEAD', 'GET']) {
      try {
        const res = await fetch(target, {
          method,
          redirect: 'follow',
          signal: AbortSignal.timeout(timeoutMs),
          headers: { 'user-agent': 'enquiry-ready-check/1.0' },
        });
        status = res.status;
        if (method === 'HEAD' && (status === 405 || status === 501)) continue;
        break;
      } catch (e) {
        error = e.name === 'TimeoutError' ? 'timeout' : 'unreachable';
        break;
      }
    }
    results.push({ url: target, status, error, ok: status !== null && status < 400 });
  }
  return results;
}

module.exports = { auditHtml, checkLinks };
