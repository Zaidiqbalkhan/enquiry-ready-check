# EnquiryReady Check

**Your website is probably not losing visitors. It is losing the ones who already decided to contact you.**

A contact form that submits to nowhere. A "Get a quote" button with `href="#"`. A phone number on a phone that cannot be tapped. These failures are silent — no error page, no complaint, just enquiries that never arrive.

EnquiryReady Check is a zero-dependency Node.js CLI that reads one page of your website and reports exactly those leaks, with a fix for each one. It runs locally, needs no account and no API key, and **never submits a form**.

## Quick start

Requires Node.js 18 or newer. No install step, no dependencies.

```bash
git clone https://github.com/Zaidiqbalkhan/enquiry-ready-check.git
cd enquiry-ready-check

# Audit a live page
node bin/enquiry-ready.js https://your-website.com

# Also verify that every link actually resolves
node bin/enquiry-ready.js https://your-website.com --check-links

# Audit a local build before you deploy it
node bin/enquiry-ready.js ./dist/index.html

# Machine-readable output for CI
node bin/enquiry-ready.js https://your-website.com --json --strict
```

Exit code is `1` when errors are found (with `--strict`, warnings fail too), so it drops straight into a CI check or a pre-launch routine.

## What it checks

| Area | Checks |
| --- | --- |
| Contact path | No form + no tap-to-call + no email link is an error; phone/email shown as plain text that cannot be tapped |
| Forms | Missing/placeholder/`#` action, no submit button, more than 7 fields, email field not `type="email"` |
| Links | Dead buttons (`href="#"`, empty, `javascript:`), placeholder destinations (`example.com`, `yoursite.com`, `localhost`), optional live link verification with `--check-links` |
| First impression | Missing title, meta description, viewport (mobile scaling), Open Graph share preview |
| Trust & measurement | Plain HTTP, mixed content, images without alt text, no analytics hint in the markup |

Every finding comes with a plain-English fix. The score starts at 100 and drops 15 per error, 6 per warning and 2 per info item.

## Example

The repo ships two sample pages — run them to see both ends of the scale:

```bash
node bin/enquiry-ready.js examples/broken.html    # score 0/100, 4 errors
node bin/enquiry-ready.js examples/healthy.html   # score 100/100
```

Real output from the broken sample (trimmed):

```text
EnquiryReady Check — examples/broken.html
Score: 0/100  (4 errors, 7 warnings, 3 info)
Found: 1 form(s), 2 link(s), 0 tap-to-call, 0 email link(s)

✗ [dead-links] 1 link(s) point nowhere (href="#", empty, or javascript:) — a visitor who clicks one is lost.
    Fix: Point every button at a real page, section, tel: or mailto: link, or remove it.
! [phone-not-tappable] A phone number is shown as plain text with no tel: link — on a phone it cannot be tapped to call.
    Fix: Wrap the number in <a href="tel:+..."> so one tap starts the call.
! [form-action-unclear] The form has no real action (action="#") — if JavaScript does not handle it, submissions go nowhere.
    Fix: Point the form at a real endpoint, or verify the JS handler delivers to an inbox/CRM with a test enquiry.
```

## Honest limits

- It reads the HTML of **one page**; it does not run your JavaScript, so a JS-handled form is reported as "verify delivery" rather than passed or failed.
- A clean report means the markup looks right. **Only a real test enquiry** — sent from your phone, confirmed in the inbox or CRM — proves the full path works. Do that monthly.
- Link checking uses HEAD with a GET fallback and caps at 50 links; some servers block automated checks and may report false alarms.

## Tests

```bash
node test/run-tests.js   # 23 checks: samples, edge cases, link checking, CLI exit codes
```

## Who it is for

Freelancers and agencies handing over client websites, business owners who suspect enquiries are leaking, and anyone launching a site who wants a two-minute pre-flight check before real visitors arrive.

---

Built by **Zaid Iqbal Khan** — web developer building any type of website and web app, in any technology a project needs, for clients worldwide.
Portfolio: https://zaidiqbalkhan.netlify.app/ · LinkedIn: https://www.linkedin.com/in/zaid-iqbal-khan/

If this caught a leak on your site, a star helps other developers find it.

MIT © Zaid Iqbal Khan — see [LICENSE](LICENSE).
