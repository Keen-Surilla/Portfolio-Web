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
        <button type="button" className="pbot-fab" onClick={() => setOpen(true)} aria-label="Open the portfolio assistant">
          {/* a chat bubble with a sparkle inside, so it looks different from the community chat's plain bubble */}
          <svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M21 15a2 2 0 0 1-2 2H8l-5 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />
            <path d="M11.5 5.6 L12.6 8.9 L15.9 10 L12.6 11.1 L11.5 14.4 L10.4 11.1 L7.1 10 L10.4 8.9 Z" fill="currentColor" stroke="none" />
            <path d="M17 5.6 L17.5 7 L18.9 7.5 L17.5 8 L17 9.4 L16.5 8 L15.1 7.5 L16.5 7 Z" fill="currentColor" stroke="none" />
          </svg>
          ask about keen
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