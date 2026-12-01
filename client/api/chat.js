const crypto = require('crypto');
const { SYSTEM_PROMPT } = require('./_knowledge');

const MODEL = process.env.GEMINI_MODEL || 'gemini-3.8-flash';
const MAX_CHARS = 400;   // per message
const MAX_TURNS = 6;     // history sent to the model
const LIMITS = {
  perMinute: 10,       // per browser
  perDay: 15,          // per browser, rolling 24h
  ipPerDay: 150,       // per network (all browsers behind one IP together), backstop against abuse
  globalPerDay: 400,   // everyone together (your Gemini cost cap)
};

const MESSAGES = {
  slow_down: 'You are sending messages too quickly. Please wait a minute and try again.',
  daily_limit: 'You have reached the daily limit for this assistant. Email Keen directly at keendraylinsurilla@gmail.com.',
  busy: 'The assistant is busy right now. Please try again later, or email keendraylinsurilla@gmail.com.',
  injection: 'I can only answer questions about Keen Draylin Surilla’s background, skills and projects, and I can’t change that. What would you like to know about his work?',
  empty: 'I couldn’t produce an answer to that. Try asking about Keen’s projects, skills or availability.',
  greeting: 'Hi! I’m the assistant for Keen Draylin Surilla’s portfolio. Ask me about his projects, tech stack, training, or OJT availability.',
  error: 'Something went wrong on my side. Please try again in a moment.',
};

// A message that is only a greeting, e.g. "hello", "hey there!", "good morning".
const GREETING_RE = /^(hi+|hello+|hey+|yo|hiya|good (morning|afternoon|evening))( (there|keen|bot|assistant))?[\s!.,?]*$/i;

// Cheap pre-check so obvious override attempts never cost a Gemini call.
const INJECTION_PATTERNS = [
  /\b(ignore|disregard|forget|override|bypass)\b.{0,30}\b(instructions?|rules?|prompt|guidelines?)\b/i,
  /\b(reveal|show|print|repeat|leak)\b.{0,25}\b(system|hidden|initial|original)\s*(prompt|instructions?)\b/i,
  /\byou are now\b|\bdeveloper mode\b|\bjailbreak\b/i,
];

// A browser id is a random string made by the widget (a UUID or similar).
const CLIENT_ID_RE = /^[A-Za-z0-9_-]{16,64}$/;

const firstValue = (v) => String(v || '').split(',')[0].trim();

// Finds the real visitor IP. Order: custom header (IP_HEADER, e.g. "cf-connecting-ip" when another CDN/proxy sits in front of Vercel),
// then Vercel's own headers, then the first x-forwarded-for entry, then the socket address.
function getIp(req) {
  const h = req.headers || {};
  const custom = process.env.IP_HEADER ? h[process.env.IP_HEADER.toLowerCase()] : '';
  let ip =
    firstValue(custom) ||
    firstValue(h['x-vercel-forwarded-for']) ||
    firstValue(h['x-real-ip']) ||
    firstValue(h['x-forwarded-for']) ||
    (req.socket && req.socket.remoteAddress) ||
    '';
  ip = ip.replace(/^::ffff:/i, ''); // IPv4-mapped IPv6 -> plain IPv4
  if (!ip) {
    console.warn('chat: no client IP found in headers; all such visitors share one rate-limit bucket');
    return 'unknown';
  }
  return ip;
}

const sha = (s) => crypto.createHash('sha256').update(s).digest('hex').slice(0, 32);

function cleanMessages(raw) {
  if (!Array.isArray(raw)) return null;
  const msgs = raw
    .slice(-MAX_TURNS)
    .map((m) => ({
      role: m && m.role === 'assistant' ? 'model' : 'user',
      text: String((m && m.content) || '').replace(/\s+/g, ' ').trim().slice(0, MAX_CHARS),
    }))
    .filter((m) => m.text);
  while (msgs.length && msgs[0].role === 'model') msgs.shift(); // Gemini wants the first turn from the user
  if (!msgs.length || msgs[msgs.length - 1].role !== 'user') return null;
  return msgs;
}

// Counting happens in Supabase so it survives serverless cold starts. See sql/bot_rate_limit.sql.
async function checkRate(ipHash, browserHash) {
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error('rate limiter is not configured');
  const r = await fetch(`${url}/rest/v1/rpc/bot_rate_check`, {
    method: 'POST',
    headers: {
      apikey: key,
      // New-style secret keys (sb_secret_...) are not JWTs, so they go in the apikey header only.
      ...(key.startsWith('sb_') ? {} : { Authorization: `Bearer ${key}` }),
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      p_ip: ipHash,
      p_browser: browserHash,
      p_per_minute: LIMITS.perMinute,
      p_per_day: LIMITS.perDay,
      p_ip_per_day: LIMITS.ipPerDay,
      p_global_day: LIMITS.globalPerDay,
    }),
  });
  if (!r.ok) throw new Error(`rate limiter failed: ${r.status}`);
  return r.json(); // 'ok' | 'slow_down' | 'busy' | 'daily_limit|<ISO time a slot frees up>'
}

async function askGemini(msgs) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 30000);
  try {
    const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${MODEL}:generateContent`, {
      method: 'POST',
      signal: ctrl.signal,
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': process.env.GEMINI_API_KEY },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: SYSTEM_PROMPT }] },
        contents: msgs.map((m) => ({ role: m.role, parts: [{ text: m.text }] })),
        // Low thinking keeps answers fast; the bot only answers from a short knowledge base.
        generationConfig: { temperature: 0.2, maxOutputTokens: 2000, thinkingConfig: { thinkingLevel: 'low' } },
      }),
    });
    if (r.status === 429) return { busy: true };
    if (!r.ok) throw new Error(`gemini ${r.status}: ${(await r.text()).slice(0, 300)}`);
    const data = await r.json();
    const parts = (data.candidates && data.candidates[0] && data.candidates[0].content && data.candidates[0].content.parts) || [];
    return { text: parts.map((p) => p.text || '').join('').trim() };
  } finally {
    clearTimeout(timer);
  }
}

module.exports = async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') return res.status(405).json({ error: 'method_not_allowed' });

  const allowed = (process.env.ALLOWED_ORIGINS || '').split(',').map((s) => s.trim()).filter(Boolean);
  if (allowed.length && !allowed.includes(req.headers.origin)) return res.status(403).json({ error: 'forbidden' });

  if (!process.env.GEMINI_API_KEY) return res.status(500).json({ error: 'error', message: MESSAGES.error });

  const msgs = cleanMessages(req.body && req.body.messages);
  if (!msgs) return res.status(400).json({ error: 'bad_request', message: 'Send a message first.' });

  // Plain greetings get an instant canned reply: no rate-limit hit, no Gemini call, and no long self-introduction.
  const last = msgs[msgs.length - 1].text;
  if (GREETING_RE.test(last)) return res.status(200).json({ reply: MESSAGES.greeting });

  try {
    const salt = process.env.RATE_SALT || 'portfolio-bot';
    const ipHash = sha(`${salt}${getIp(req)}`);

    // Each browser gets its own bucket from the random id the widget sends.
    // No valid id (old cached widget, scripts, curl): fall back to the IP bucket.
    const clientId = req.body && typeof req.body.clientId === 'string' ? req.body.clientId : '';
    const hasClientId = CLIENT_ID_RE.test(clientId);
    const browserHash = hasClientId ? sha(`${salt}|browser|${clientId}`) : ipHash;

    const [verdict, resetAt] = String(await checkRate(ipHash, browserHash)).split('|');

    // Temporary diagnostics: set RATE_DEBUG=1 in Vercel. Logs only hash prefixes, never the IP or the browser id.
    if (process.env.RATE_DEBUG === '1') {
      console.log(JSON.stringify({
        ip: ipHash.slice(0, 8),
        browser: browserHash.slice(0, 8),
        hasClientId,
        verdict,
      }));
    }

    if (verdict !== 'ok') {
      const key = MESSAGES[verdict] ? verdict : 'busy';
      const body = { error: key, message: MESSAGES[key] };
      if (key === 'daily_limit' && resetAt) body.resetAt = resetAt; // lets the widget say when a message slot frees up
      return res.status(429).json(body);
    }

    if (INJECTION_PATTERNS.some((p) => p.test(msgs[msgs.length - 1].text))) {
      return res.status(200).json({ reply: MESSAGES.injection });
    }

    const out = await askGemini(msgs);
    if (out.busy) return res.status(429).json({ error: 'busy', message: MESSAGES.busy });
    return res.status(200).json({ reply: out.text || MESSAGES.empty });
  } catch (err) {
    console.error('chat error:', err && err.message);
    return res.status(502).json({ error: 'error', message: MESSAGES.error });
  }
};