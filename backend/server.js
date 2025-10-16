const express = require('express');
const cors = require('cors');
const cheerio = require('cheerio');
const OpenAI = require('openai');
const fetch = require('cross-fetch');
const { URL } = require('url');

const app = express();
const PORT = process.env.PORT || 4000;
const OPENAI_API_KEY = process.env.OPENAI_API_KEY || '';

app.use(cors({ origin: true }));
app.use(express.json({ limit: '1mb' }));

const MAX_BODY_BYTES = 1_500_000;
const REQUEST_TIMEOUT_MS = 12000;

function normalizeUrl(input) {
  try {
    const hasScheme = /^https?:\/\//i.test(input);
    const url = new URL(hasScheme ? input : `https://${input}`);
    return url.toString();
  } catch {
    return null;
  }
}

function isHttps(u) { try { return new URL(u).protocol === 'https:'; } catch { return false; } }
function headerAbsent(headers, name) { return !headers.get(name); }
function hasInsecureCookie(setCookieValues) { return setCookieValues.some(c => !/;\s*secure/i.test(c) || !/;\s*httponly/i.test(c)); }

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
  const res = await fetchWithTimeout(url, { redirect: 'follow', headers: { 'User-Agent': 'MineVuln-Scanner/1.0' } });
  const finalUrl = res.url || url;
  const headers = res.headers;

  const reader = res.body.getReader();
  let received = 0; const chunks = [];
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    received += value.byteLength;
    if (received > MAX_BODY_BYTES) break;
    chunks.push(value);
  }
  const html = Buffer.concat(chunks.map(c => Buffer.from(c))).toString('utf8');

  const vulns = [];
  const missingCSP = headerAbsent(headers, 'content-security-policy');
  const missingXCTO = headerAbsent(headers, 'x-content-type-options');
  const missingXFO = headerAbsent(headers, 'x-frame-options');
  const missingHSTS = isHttps(finalUrl) ? headerAbsent(headers, 'strict-transport-security') : false;
  if (missingCSP) vulns.push({ id: vulns.length, name: 'Missing CSP', type: 'Content Security Policy', severity: 'High', description: 'No Content-Security-Policy header set.' });
  if (missingXCTO) vulns.push({ id: vulns.length, name: 'Missing X-Content-Type-Options', type: 'MIME Sniffing', severity: 'Medium', description: 'Set X-Content-Type-Options=nosniff.' });
  if (missingXFO) vulns.push({ id: vulns.length, name: 'Missing X-Frame-Options', type: 'Clickjacking', severity: 'Medium', description: 'Add X-Frame-Options to mitigate clickjacking.' });
  if (missingHSTS) vulns.push({ id: vulns.length, name: 'Missing HSTS', type: 'Transport Security', severity: 'High', description: 'Add Strict-Transport-Security on HTTPS.' });

  const setCookies = headers.raw && typeof headers.raw === 'function' ? (headers.raw()['set-cookie'] || []) : (headers.get('set-cookie') ? [headers.get('set-cookie')] : []);
  if (setCookies.length && hasInsecureCookie(setCookies)) {
    vulns.push({ id: vulns.length, name: 'Insecure Cookie Flags', type: 'Session', severity: 'High', description: 'Cookies missing Secure and/or HttpOnly.' });
  }

  const $ = cheerio.load(html);
  $('form').each((_, form) => {
    const hasToken = $(form).find('input[name*="csrf" i], input[name*="token" i]').length > 0;
    if (!hasToken) vulns.push({ id: vulns.length, name: 'Form missing CSRF token', type: 'CSRF', severity: 'Medium', description: 'A form appears to lack CSRF token fields.' });
  });

  if (isHttps(finalUrl)) {
    const selectors = ['img[src]', 'script[src]', 'link[href]', 'iframe[src]'];
    const mixed = [];
    selectors.forEach(sel => {
      $(sel).each((_, el) => {
        const attr = el.tagName === 'link' ? 'href' : 'src';
        const val = ($(el).attr(attr) || '').trim();
        if (/^http:\/\//i.test(val)) mixed.push(val);
      });
    });
    if (mixed.length) vulns.push({ id: vulns.length, name: 'Mixed Content', type: 'Transport Security', severity: 'High', description: `HTTP resources on HTTPS page (${mixed.length}).` });
  }

  if (/([?&#])(redirect|url|next|dest|destination|return)=/i.test(finalUrl)) {
    vulns.push({ id: vulns.length, name: 'Open Redirect Parameter', type: 'Open Redirect', severity: 'Low', description: 'URL contains a redirect-like parameter.' });
  }

  if (!vulns.length) vulns.push({ id: 0, name: 'No obvious issues detected', type: 'Info', severity: 'Low', description: 'Scanner did not detect common misconfigurations.' });
  return { url: finalUrl, vulns };
}

app.get('/api/health', (req, res) => res.json({ status: 'ok' }));

app.post('/api/scan', async (req, res) => {
  const target = String((req.body && req.body.url) || '').trim();
  try {
    const result = await scanLive(target);
    res.json({ url: result.url, vulns: result.vulns, source: 'live' });
  } catch (e) {
    res.status(e.status || 500).json({ error: String(e.message || e) });
  }
});

app.post('/api/scan/ai', async (req, res) => {
  if (!OPENAI_API_KEY) return res.status(400).json({ error: 'OPENAI_API_KEY not set' });
  const target = String((req.body && req.body.url) || '').trim();
  const url = normalizeUrl(target);
  if (!url) return res.status(400).json({ error: 'Invalid URL' });
  try {
    const pageRes = await fetchWithTimeout(url, { redirect: 'follow', headers: { 'User-Agent': 'MineVuln-Scanner/1.0' } });
    const finalUrl = pageRes.url || url;
    const reader = pageRes.body.getReader();
    let received = 0; const chunks = [];
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      received += value.byteLength;
      if (received > MAX_BODY_BYTES) break;
      chunks.push(value);
    }
    const html = Buffer.concat(chunks.map(c => Buffer.from(c))).toString('utf8');
    const headers = {}; pageRes.headers && pageRes.headers.forEach((v, k) => { headers[k] = v; });

    const openai = new OpenAI({ apiKey: OPENAI_API_KEY, fetch });
    const system = `You are a security assistant. Given a web page HTML, response headers, and URL, identify likely web security issues. Only report findings you can reasonably infer without active testing. Return JSON with the following shape and nothing else:\n{\n  \"vulns\": [\n    { \"name\": string, \"type\": string, \"severity\": \"Low\"|\"Medium\"|\"High\"|\"Critical\", \"description\": string }\n  ]\n}`;
    const user = { url: finalUrl, headers, html: html.slice(0, 100000) };
    const resp = await openai.chat.completions.create({
      model: 'gpt-4o-mini', temperature: 0,
      messages: [ { role: 'system', content: system }, { role: 'user', content: JSON.stringify(user) } ],
      response_format: { type: 'json_object' }
    });
    let parsed = { vulns: [] }; try { parsed = JSON.parse(resp.choices?.[0]?.message?.content || '{}'); } catch {}
    const vulns = Array.isArray(parsed.vulns) ? parsed.vulns.map((v, i) => ({ id: i, name: String(v.name||'Issue'), type: String(v.type||'Unknown'), severity: ['Low','Medium','High','Critical'].includes(v.severity) ? v.severity : 'Medium', description: String(v.description||'') })) : [];
    if (!vulns.length) vulns.push({ id: 0, name: 'No issues from AI', type: 'Info', severity: 'Low', description: 'AI did not identify issues from provided data.' });
    res.json({ url: finalUrl, source: 'openai', vulns });
  } catch (e) {
    res.status(500).json({ error: String(e.message || e) });
  }
});

app.listen(PORT, () => {
  console.log(`🚀 MineVuln Backend running at http://localhost:${PORT}`);
  console.log(`📊 API Endpoints:`);
  console.log(`   GET  /api/health - Health check`);
  console.log(`   POST /api/scan - Basic vulnerability scan`);
  console.log(`   POST /api/scan/ai - AI-powered scan (requires OPENAI_API_KEY)`);
  if (!OPENAI_API_KEY) {
    console.log(`⚠️  OPENAI_API_KEY not set - AI scanning disabled`);
  } else {
    console.log(`✅ OpenAI API key configured - AI scanning enabled`);
  }
});
