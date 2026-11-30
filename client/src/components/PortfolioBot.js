import React, { useEffect, useRef, useState } from 'react';
import './PortfolioBot.css';

const MAX_INPUT = 400;
const COOLDOWN_MS = 1500;
const CONTACT_EMAIL = 'keendraylinsurilla@gmail.com';
const CLIENT_ID_KEY = 'pbot_client_id';

const STARTERS = [
  'What is your core tech stack?',
  'Tell me about ILOPRISAA',
  'Are you open to an OJT?',
  'How can I contact you?',
];

// A random id that identifies this browser to the server, so each browser gets its own message limit.
// Kept in localStorage; if storage is blocked, an in-memory id lasts until the page is reloaded.
let memoryClientId = '';

const makeId = () => {
  try {
    if (window.crypto && window.crypto.randomUUID) return window.crypto.randomUUID();
    const bytes = new Uint8Array(16);
    window.crypto.getRandomValues(bytes);
    return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  } catch (e) {
    return `${Date.now().toString(36)}${Math.random().toString(36).slice(2)}${Math.random().toString(36).slice(2)}`;
  }
};

const getClientId = () => {
  try {
    const saved = window.localStorage.getItem(CLIENT_ID_KEY);
    if (saved && /^[A-Za-z0-9_-]{16,64}$/.test(saved)) return saved;
    const fresh = makeId();
    window.localStorage.setItem(CLIENT_ID_KEY, fresh);
    return fresh;
  } catch (e) {
    if (!memoryClientId) memoryClientId = makeId();
    return memoryClientId;
  }
};

// Touch devices (phones, iPad): focusing the input right away would pop the keyboard over the panel.
const isTouchDevice = () =>
  typeof window !== 'undefined' && window.matchMedia && window.matchMedia('(pointer: coarse)').matches;

// Turns URLs and email addresses in a reply into clickable links (everything else stays plain text).
const LINK_RE = /(https?:\/\/[^\s<>"]+|[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,})/g;

const Linkify = ({ text }) =>
  text.split(LINK_RE).map((part, i) => {
    if (i % 2 === 0) return part; // even indexes are normal text, odd indexes are matches
    let url = part;
    let tail = '';
    const m = url.match(/[.,;:!?)\]]+$/); // keep trailing punctuation outside the link
    if (m) { tail = m[0]; url = url.slice(0, -tail.length); }
    const isMail = !/^https?:\/\//i.test(url);
    return (
      <React.Fragment key={i}>
        <a
          className="pbot-link"
          href={isMail ? `mailto:${url}` : url}
          {...(isMail ? {} : { target: '_blank', rel: 'noopener noreferrer' })}
        >
          {url}
        </a>
        {tail}
      </React.Fragment>
    );
  });

// The model sometimes slips into markdown; flatten [label](url) to the bare url so Linkify can handle it.
const cleanReply = (t) => t.replace(/\[([^\]]*)\]\((?:mailto:)?([^)]+)\)/g, '$2').replace(/\*\*/g, '');

const prefersReducedMotion = () =>
  typeof window !== 'undefined' && window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

// Types a fresh reply out character by character like a streaming AI, then turns links clickable once it is done.
const Typed = ({ text, animate, onTick }) => {
  const [n, setN] = useState(animate ? 0 : text.length);
  const done = n >= text.length;

  useEffect(() => {
    if (done) return undefined;
    // Longer replies type a little faster so nobody waits more than ~4 seconds.
    const step = Math.max(1, Math.ceil(text.length / 200));
    const t = setTimeout(() => setN((v) => Math.min(text.length, v + step)), 16);
    return () => clearTimeout(t);
  }, [n, done, text]);

  useEffect(() => { if (onTick) onTick(); }, [n]); // eslint-disable-line react-hooks/exhaustive-deps

  if (done) return <Linkify text={text} />;
  return (
    <>
      {text.slice(0, n)}
      <span className="pbot-caret" aria-hidden="true" />
    </>
  );
};

const PortfolioBot = () => {
  const [open, setOpen] = useState(false);
  const [expanded, setExpanded] = useState(false); // false = only the spinning sparkle, true = full "ask about keen" pill
  const [messages, setMessages] = useState([]); // { role: 'user' | 'assistant', content }
  const [draft, setDraft] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [limited, setLimited] = useState(false); // true only while the server says THIS browser hit its daily limit
  const [limitUntil, setLimitUntil] = useState(''); // local time when messages come back, e.g. "8:00 AM"
  const [limitUntilMs, setLimitUntilMs] = useState(0); // same moment as a timestamp, used to unlock automatically
  const lastSent = useRef(0);
  const panelRef = useRef(null);
  const listRef = useRef(null);
  const inputRef = useRef(null);

  const scrollToEnd = () => {
    const el = listRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  };

  // Clears the daily-limit state (notice bar + disabled send button).
  const clearLimit = () => {
    setLimited(false);
    setLimitUntil('');
    setLimitUntilMs(0);
  };

  // Keep the newest message in view.
  useEffect(() => {
    const el = listRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [messages, loading, open]);

  // Esc closes the panel.
  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e) => { if (e.key === 'Escape') setOpen(false); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open]);

  // Intro animation: the sparkle spins alone, then the label slides open.
  // The 3000ms here matches the spin in PortfolioBot.css (1s x 3 iterations).
  useEffect(() => {
    if (open) return undefined;
    setExpanded(false);
    const t = setTimeout(() => setExpanded(true), 3000);
    return () => clearTimeout(t);
  }, [open]);

  // Desktop: focus the input when the panel opens. Touch devices: wait for a tap, so the keyboard doesn't pop up over the panel.
  useEffect(() => {
    if (open && inputRef.current && !isTouchDevice()) inputRef.current.focus();
  }, [open]);

  // On-screen keyboard (iPad / iPhone Safari): the keyboard covers the page instead of resizing it,
  // so lift the panel by the keyboard's height and limit its height to the visible area.
  useEffect(() => {
    if (!open) return undefined;
    const vv = window.visualViewport;
    const panel = panelRef.current;
    if (!vv || !panel) return undefined;

    const update = () => {
      const keyboard = Math.max(0, Math.round(window.innerHeight - vv.height - vv.offsetTop));
      panel.style.setProperty('--pbot-kb', `${keyboard}px`);
      panel.style.setProperty('--pbot-vh', `${Math.round(vv.height)}px`);
      scrollToEnd(); // keep the latest message visible above the keyboard
    };

    update();
    vv.addEventListener('resize', update);
    vv.addEventListener('scroll', update);
    return () => {
      vv.removeEventListener('resize', update);
      vv.removeEventListener('scroll', update);
      panel.style.removeProperty('--pbot-kb');
      panel.style.removeProperty('--pbot-vh');
    };
  }, [open]);

  // When the reset time arrives, re-enable sending without waiting for a manual Retry.
  useEffect(() => {
    if (!limited || !limitUntilMs) return undefined;
    const wait = limitUntilMs - Date.now();
    if (wait <= 0) return undefined; // clock skew or stale time: leave it to Retry, the server decides
    const t = setTimeout(() => {
      setLimited(false);
      setLimitUntil('');
      setLimitUntilMs(0);
    }, Math.min(wait, 2147483647));
    return () => clearTimeout(t);
  }, [limited, limitUntilMs]);

  // Marks one user message as "Failed to send" (retryable = show the Retry button).
  const markFailed = (idx, retryable) =>
    setMessages((prev) => prev.map((m, i) => (i === idx ? { ...m, failed: true, retryable } : m)));

  const ask = async (raw, retryIndex = null) => {
    const text = raw.replace(/\s+/g, ' ').trim().slice(0, MAX_INPUT);
    // While limited, typing is allowed but sending is not. Only Retry may re-check with the server.
    if (!text || loading || (limited && retryIndex === null)) return;
    if (Date.now() - lastSent.current < COOLDOWN_MS) return;
    lastSent.current = Date.now();

    // When retrying, the old failed copy is replaced by the new attempt.
    const base = retryIndex === null ? messages : messages.filter((_, i) => i !== retryIndex);
    const next = [...base, { role: 'user', content: text }];
    setMessages(next);
    setDraft('');
    setError('');
    setLoading(true);

    try {
      const res = await fetch('/api/chat', {
        method: 'POST',
        cache: 'no-store',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          clientId: getClientId(),
          messages: next.filter((m) => !m.failed).slice(-6).map(({ role, content }) => ({ role, content })),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.reply) {
        if (data.error === 'daily_limit') {
          // Daily limit for THIS browser: block sending and flag the message. Retry re-checks with the server.
          markFailed(next.length - 1, true);
          setLimited(true);
          setLimitUntil('');
          setLimitUntilMs(0);
          if (data.resetAt) {
            const d = new Date(data.resetAt);
            if (!Number.isNaN(d.getTime())) {
              setLimitUntil(d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }));
              setLimitUntilMs(d.getTime());
            }
          }
        } else {
          // Any other answer (busy, slow_down, server error) is NOT a daily limit, so do not keep showing the limit notice.
          markFailed(next.length - 1, true);
          clearLimit();
          setError(data.message || 'Couldn’t get an answer. Try again in a moment.');
        }
      } else {
        clearLimit();
        setMessages((prev) => [...prev, { role: 'assistant', content: cleanReply(data.reply), fresh: !prefersReducedMotion() }]);
      }
    } catch (e) {
      markFailed(next.length - 1, true);
      setError('Couldn’t reach the assistant. Check your connection and try again.');
    } finally {
      setLoading(false);
    }
  };

  const retry = (i) => ask(messages[i].content, i);

  const onSubmit = (e) => {
    e.preventDefault();
    ask(draft);
  };

  return (
    <>
      {!open && (
        <button
          type="button"
          className={`pbot-fab ${expanded ? 'pbot-fab--open' : ''}`}
          onClick={() => setOpen(true)}
          aria-label="Open the portfolio assistant"
        >
          {/* a sparkle that spins on its own first, then the label slides open next to it */}
          <svg className="pbot-fab-icon" viewBox="0 0 24 24" width="18" height="18" fill="currentColor" aria-hidden="true">
            <path d="M12 2c.6 5.6 4.4 9.4 10 10-5.6.6-9.4 4.4-10 10-.6-5.6-4.4-9.4-10-10 5.6-.6 9.4-4.4 10-10z" />
          </svg>
          <span className="pbot-fab-label">ask about keen</span>
        </button>
      )}

      {open && (
        <section className="pbot" role="dialog" aria-label="Portfolio assistant" ref={panelRef}>
          <header className="pbot-head">
            <p className="pbot-title"><span className="pbot-spark" aria-hidden="true">✦</span> portfolio assistant</p>
            <button type="button" className="pbot-close" onClick={() => setOpen(false)} aria-label="Close assistant">esc ✕</button>
          </header>

          <div className="pbot-list" ref={listRef} aria-live="polite">
            {messages.length === 0 && (
              <>
                <p className="pbot-note">Ask about Keen’s projects, stack, training, or availability for an OJT.</p>
                <div className="pbot-starters">
                  {STARTERS.map((s) => (
                    <button key={s} type="button" className="pbot-chip" onClick={() => ask(s)}>{s}</button>
                  ))}
                </div>
              </>
            )}
            {messages.map((m, i) =>
              m.role === 'user' ? (
                <div key={i} className="pbot-row">
                  <p className="pbot-msg pbot-user">{m.content}</p>
                  {m.failed && (
                    <p className="pbot-failed" role="alert">
                      Failed to send
                      {m.retryable && !loading && (
                        <button type="button" className="pbot-retry" onClick={() => retry(i)}>Retry</button>
                      )}
                    </p>
                  )}
                </div>
              ) : (
                <p key={i} className="pbot-msg pbot-bot">
                  <Typed text={m.content} animate={!!m.fresh} onTick={scrollToEnd} />
                </p>
              ),
            )}
            {loading && <p className="pbot-msg pbot-bot pbot-typing" aria-label="Assistant is typing"><span className="pbot-spark pbot-pulse" aria-hidden="true">✦</span> thinking<span className="pbot-dots" aria-hidden="true"><i /><i /><i /></span></p>}
          </div>

          {error && <p className="pbot-error" role="alert">{error}</p>}

          {limited && (
            <div className="pbot-limit-note" role="status">
              <span>{limitUntil ? `You are out of free messages until ${limitUntil}` : 'You are out of free messages for today'}</span>
              <a className="pbot-limit-btn" href={`mailto:${CONTACT_EMAIL}`}>Email Keen</a>
            </div>
          )}

          <form className="pbot-form" onSubmit={onSubmit}>
            <input
              ref={inputRef}
              className="pbot-input"
              value={draft}
              onChange={(e) => setDraft(e.target.value.slice(0, MAX_INPUT))}
              maxLength={MAX_INPUT}
              placeholder="ask something…"
              aria-label="Your question"
              autoComplete="off"
            />
            <button className="pbot-send" type="submit" disabled={loading || limited || !draft.trim()}>send ↵</button>
          </form>
        </section>
      )}
    </>
  );
};

export default PortfolioBot;