const express = require('express');
const path = require('path');
const cheerio = require('cheerio');
const { URL } = require('url');
const OpenAI = require('openai');
const fetchPoly = require('cross-fetch');

const app = express();
const PORT = process.env.PORT || 3000;
const OPENAI_API_KEY = process.env.OPENAI_API_KEY || '';

app.use(express.json());

// Serve static files (index.html and assets) from workspace root
app.use(express.static(path.join(__dirname)));

// Basic health check
app.get('/api/health', (req, res) => {
  res.json({ status: 'ok' });
});

// Utilities
const MAX_BODY_BYTES = 1_500_000; // 1.5MB limit
const REQUEST_TIMEOUT_MS = 12_000;

function normalizeUrl(input) {
  try {
    const hasScheme = /^https?:\/\//i.test(input);
    const url = new URL(hasScheme ? input : `https://${input}`);
    return url.toString();
  } catch {
    return null;
  }
}

function isHttps(u) {
  try { return new URL(u).protocol === 'https:'; } catch { return false; }
}

function severityFor(condition, weights) {
  return (condition ? (weights.true || 'High') : (weights.false || 'Low'));
}

function headerAbsent(headers, name) {
  return !headers.get(name);
}

function hasInsecureCookie(setCookieValues) {
  return setCookieValues.some(c => !/;\s*secure/i.test(c) || !/;\s*httponly/i.test(c));
}

function findMixedContent($, baseUrl) {
  const insecure = [];
  const selectors = ['img[src]', 'script[src]', 'link[href]', 'iframe[src]', 'video[src]', 'audio[src]'];
  selectors.forEach(sel => {
    $(sel).each((_, el) => {
      const attr = el.tagName === 'link' ? 'href' : 'src';
      const val = ($(el).attr(attr) || '').trim();
      if (/^http:\/\//i.test(val)) insecure.push({ tag: el.tagName, url: val });
    });
  });
  return insecure;
}

function detectOutdatedLibraries(html) {
  const findings = [];
  const libChecks = [
    {
      name: 'jQuery < 3.5.0',
      regex: /jquery[-.](\d+)\.(\d+)\.(\d+)/i,
      isVulnerable: (maj, min, patch) => (Number(maj) < 3) || (Number(maj) === 3 && (Number(min) < 5 || (Number(min) === 5 && Number(patch) < 0)))
    },
    {
      name: 'Bootstrap 3.x',
      regex: /bootstrap(?:\.(?:min|bundle))?\.js|bootstrap(?:\.(?:min))?\.css/i,
      isVulnerable: () => true
    }
  ];
  libChecks.forEach(check => {
    const m = html.match(check.regex);
    if (m) {
      const vulnerable = check.isVulnerable(m[1], m[2], m[3]);
      if (vulnerable) findings.push({ lib: check.name, match: m[0] });
    }
  });
  return findings;
}

async function fetchWithTimeout(url, options = {}) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(new Error('timeout')), REQUEST_TIMEOUT_MS);
  try {
    const res = await fetch(url, { ...options, signal: controller.signal });
    return res;
  } finally {
    clearTimeout(timeout);
  }
}

async function scanLive(target) {
  const url = normalizeUrl(target);
  if (!url) {
    const err = new Error('Invalid URL');
    err.status = 400;
    throw err;
  }

  const res = await fetchWithTimeout(url, {
    redirect: 'follow',
    headers: {
      'User-Agent': 'MineVuln-Scanner/1.0 (+https://localhost)'
    }
  });

  const finalUrl = res.url || url;
  const status = res.status;
  const headers = res.headers;

  // Stream limit body
  const reader = res.body.getReader();
  let received = 0;
  let chunks = [];
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    received += value.byteLength;
    if (received > MAX_BODY_BYTES) break;
    chunks.push(value);
  }
  const html = Buffer.concat(chunks.map(c => Buffer.from(c))).toString('utf8');

  const vulns = [];

  // Security headers
  const missingCSP = headerAbsent(headers, 'content-security-policy');
  const missingXCTO = headerAbsent(headers, 'x-content-type-options');
  const missingXFO = headerAbsent(headers, 'x-frame-options');
  const missingHSTS = isHttps(finalUrl) ? headerAbsent(headers, 'strict-transport-security') : false;
  if (missingCSP) vulns.push({ id: vulns.length, name: 'Missing CSP', type: 'Content Security Policy', severity: 'High', description: 'No Content-Security-Policy header set.' });
  if (missingXCTO) vulns.push({ id: vulns.length, name: 'Missing X-Content-Type-Options', type: 'MIME Sniffing', severity: 'Medium', description: 'X-Content-Type-Options not present; set to nosniff.' });
  if (missingXFO) vulns.push({ id: vulns.length, name: 'Missing X-Frame-Options', type: 'Clickjacking', severity: 'Medium', description: 'X-Frame-Options not present to mitigate clickjacking.' });
  if (missingHSTS) vulns.push({ id: vulns.length, name: 'Missing HSTS', type: 'Transport Security', severity: 'High', description: 'Strict-Transport-Security not present over HTTPS.' });

  // Cookies
  const setCookies = headers.raw && typeof headers.raw === 'function' ? (headers.raw()['set-cookie'] || []) : (headers.get('set-cookie') ? [headers.get('set-cookie')] : []);
  if (setCookies.length && hasInsecureCookie(setCookies)) {
    vulns.push({ id: vulns.length, name: 'Insecure Cookie Flags', type: 'Session', severity: 'High', description: 'Cookies missing Secure and/or HttpOnly flags.' });
  }

  // HTML analysis
  let $;
  try { $ = cheerio.load(html); } catch {}
  if ($) {
    // Forms without CSRF token heuristics
    const forms = $('form');
    forms.each((_, form) => {
      const hasToken = $(form).find('input[name*="csrf" i], input[name*="token" i]').length > 0;
      if (!hasToken) {
        vulns.push({ id: vulns.length, name: 'Form missing CSRF token', type: 'CSRF', severity: 'Medium', description: 'A form appears to lack CSRF token fields.' });
      }
    });

    // Mixed content on HTTPS
    if (isHttps(finalUrl)) {
      const mixed = findMixedContent($, finalUrl);
      if (mixed.length) {
        vulns.push({ id: vulns.length, name: 'Mixed Content', type: 'Transport Security', severity: 'High', description: `HTTP resources loaded on HTTPS page (${mixed.length}).` });
      }
    }

    // Outdated libraries
    const outdated = detectOutdatedLibraries(html);
    outdated.forEach(o => {
      vulns.push({ id: vulns.length, name: o.lib, type: 'Outdated Dependency', severity: 'High', description: `Detected ${o.match}. Consider upgrading.` });
    });

    // Server-side errors revealed
    const verbose = html.match(/(stack trace|exception in thread|undefined index|warning:|notice:)/i);
    if (verbose) {
      vulns.push({ id: vulns.length, name: 'Verbose Error Output', type: 'Information Disclosure', severity: 'Medium', description: 'Page appears to include verbose error output.' });
    }
  }

  // Open Redirect heuristic: presence of redirect params
  if (/([?&#])(redirect|url|next|dest|destination|return)=/i.test(finalUrl)) {
    vulns.push({ id: vulns.length, name: 'Open Redirect Parameter', type: 'Open Redirect', severity: 'Low', description: 'URL contains common redirect parameter; verify validation.' });
  }

  // Fallback if nothing found
  if (vulns.length === 0) {
    vulns.push({ id: vulns.length, name: 'No obvious issues detected', type: 'Info', severity: 'Low', description: 'Scanner did not detect common misconfigurations.' });
  }

  return { url: finalUrl, status, vulns };
}

// Live scan endpoint with mock fallback
app.post('/api/scan', async (req, res) => {
  const target = String((req.body && req.body.url) || '').trim();
  try {
    const result = await scanLive(target);
    res.json({ vulns: result.vulns, url: result.url, status: result.status, source: 'live' });
  } catch (err) {
    // Fallback to deterministic mock
    const url = String(target);
    const seed = Array.from(url).reduce((a, c) => (a + c.charCodeAt(0)) % 9973, 0);
    const severities = ['Low', 'Medium', 'High', 'Critical'];
    const types = ['XSS', 'SQL Injection', 'CSRF', 'Open Redirect', 'Directory Traversal', 'Sensitive Data Exposure'];
    const names = ['Weak CSP', 'Reflected XSS', 'Old jQuery', 'Verbose Errors', 'Default Credentials', 'CORS Misconfig'];
    const count = 8 + (seed % 6);
    const vulns = [];
    for (let i = 0; i < count; i++) {
      const sev = severities[(seed + i * 7) % severities.length];
      const type = types[(seed + i * 11) % types.length];
      const name = names[(seed + i * 13) % names.length];
      vulns.push({
        id: i,
        name,
        type,
        severity: sev,
        description: `Detected potential ${type} (${sev}). Review and remediate. Item #${i + 1}.`
      });
    }
    res.status(200).json({ vulns, url: target, status: err.status || 500, source: 'mock', error: String(err.message || err) });
  }
});

// AI-powered scan (OpenAI structured analysis)
app.post('/api/scan/ai', async (req, res) => {
  if (!OPENAI_API_KEY) {
    return res.status(400).json({ error: 'OPENAI_API_KEY not set' });
  }
  const target = String((req.body && req.body.url) || '').trim();
  const url = normalizeUrl(target);
  if (!url) return res.status(400).json({ error: 'Invalid URL' });

  try {
    // Fetch lightweight page content
    const pageRes = await fetchWithTimeout(url, {
      redirect: 'follow',
      headers: { 'User-Agent': 'MineVuln-Scanner/1.0 (+https://localhost)' }
    });
    const finalUrl = pageRes.url || url;

    // Cap size
    const reader = pageRes.body.getReader();
    let received = 0;
    const chunks = [];
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      received += value.byteLength;
      if (received > MAX_BODY_BYTES) break;
      chunks.push(value);
    }
    const html = Buffer.concat(chunks.map(c => Buffer.from(c))).toString('utf8');

    const headers = {};
    pageRes.headers && pageRes.headers.forEach((v, k) => { headers[k] = v; });

    const openai = new OpenAI({ apiKey: OPENAI_API_KEY, fetch: fetchPoly });

    const system = `You are a security assistant. Given a web page HTML, response headers, and URL, identify likely web security issues. Only report findings you can reasonably infer without active testing. Return JSON with the following shape and nothing else:
{
  "vulns": [
    { "name": string, "type": string, "severity": "Low"|"Medium"|"High"|"Critical", "description": string }
  ]
}`;

    const user = {
      url: finalUrl,
      headers,
      html: html.slice(0, 100000) // cap to 100k chars
    };

    const resp = await openai.chat.completions.create({
      model: 'gpt-4o-mini',
      temperature: 0,
      messages: [
        { role: 'system', content: system },
        { role: 'user', content: JSON.stringify(user) }
      ],
      response_format: { type: 'json_object' }
    });

    let parsed = { vulns: [] };
    try {
      parsed = JSON.parse(resp.choices?.[0]?.message?.content || '{}');
    } catch {}
    const vulns = Array.isArray(parsed.vulns) ? parsed.vulns : [];
    const normalized = vulns.map((v, i) => ({
      id: i,
      name: String(v.name || 'Issue'),
      type: String(v.type || 'Unknown'),
      severity: ['Low','Medium','High','Critical'].includes(v.severity) ? v.severity : 'Medium',
      description: String(v.description || '')
    }));

    if (!normalized.length) {
      normalized.push({ id: 0, name: 'No issues from AI', type: 'Info', severity: 'Low', description: 'AI did not identify issues from provided data.' });
    }

    res.json({ url: finalUrl, source: 'openai', vulns: normalized });
  } catch (e) {
    res.status(500).json({ error: String(e.message || e) });
  }
});

app.listen(PORT, () => {
  console.log(`MineVuln backend running at http://localhost:${PORT}`);
});


