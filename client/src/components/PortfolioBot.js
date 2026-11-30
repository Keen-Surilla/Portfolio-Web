import React, { useEffect, useRef, useState } from 'react';
import './PortfolioBot.css';

const MAX_INPUT = 400;
const COOLDOWN_MS = 1500;

const STARTERS = [
  'What is your core tech stack?',
  'Tell me about ILOPRISAA',
  'Are you open to an OJT?',
  'How can I contact you?',
];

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

const PortfolioBot = () => {
  const [open, setOpen] = useState(false);
  const [expanded, setExpanded] = useState(false); // false = only the spinning sparkle, true = full "ask about keen" pill
  const [messages, setMessages] = useState([]); // { role: 'user' | 'assistant', content }
  const [draft, setDraft] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const lastSent = useRef(0);
  const listRef = useRef(null);
  const inputRef = useRef(null);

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

  useEffect(() => {
    if (open && inputRef.current) inputRef.current.focus();
  }, [open]);

  const ask = async (raw) => {
    const text = raw.replace(/\s+/g, ' ').trim().slice(0, MAX_INPUT);
    if (!text || loading) return;
    if (Date.now() - lastSent.current < COOLDOWN_MS) return;
    lastSent.current = Date.now();

    const next = [...messages, { role: 'user', content: text }];
    setMessages(next);
    setDraft('');
    setError('');
    setLoading(true);

    try {
      const res = await fetch('/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ messages: next.slice(-6) }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.reply) {
        setError(data.message || 'Couldn’t get an answer. Try again in a moment.');
      } else {
        setMessages((prev) => [...prev, { role: 'assistant', content: data.reply }]);
      }
    } catch (e) {
      setError('Couldn’t reach the assistant. Check your connection and try again.');
    } finally {
      setLoading(false);
    }
  };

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
        <section className="pbot" role="dialog" aria-label="Portfolio assistant">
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
            {messages.map((m, i) => (
              <p key={i} className={`pbot-msg ${m.role === 'user' ? 'pbot-user' : 'pbot-bot'}`}>
                {m.role === 'user' ? m.content : <Linkify text={m.content} />}
              </p>
            ))}
            {loading && <p className="pbot-msg pbot-bot pbot-typing" aria-label="Assistant is typing"><span className="pbot-spark pbot-pulse" aria-hidden="true">✦</span> thinking…</p>}
          </div>

          {error && <p className="pbot-error" role="alert">{error}</p>}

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
            <button className="pbot-send" type="submit" disabled={loading || !draft.trim()}>send ↵</button>
          </form>
        </section>
      )}
    </>
  );
};

export default PortfolioBot;