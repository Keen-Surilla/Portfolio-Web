import React, { useCallback, useEffect, useRef, useState } from 'react';
import './CommunityChat.css';
import { chatClient } from '../utils/communitySupabase';
import { Avatar, AVATAR_COUNT, AVATAR_NAMES } from './avatars';
import CommunityGame, { useMedia } from './CommunityGame';

const NAME_KEY = 'community-chat-name';
const AVATAR_KEY = 'community-chat-avatar';
const MAX_NAME = 24;
const MAX_BODY = 280;
const COOLDOWN_MS = 3000;
const SHOW_LAST = 50;

const readAvatar = () => {
  try {
    const n = parseInt(localStorage.getItem(AVATAR_KEY), 10);
    if (n >= 0 && n < AVATAR_COUNT) return n;
  } catch (e) {}
  return 0;
};

// React prints text as plain text, so messages can never run as HTML or scripts.
const cleanName = (v) =>
  v
    .replace(/[^\p{L}\p{N} _.-]/gu, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, MAX_NAME);
const cleanBody = (v) => v.replace(/\s+/g, ' ').trim().slice(0, MAX_BODY);

const ago = (iso, now) => {
  const s = Math.max(0, Math.floor((now - new Date(iso).getTime()) / 1000));
  if (s < 30) return 'just now';
  if (s < 3600) return `${Math.max(1, Math.floor(s / 60))}m ago`;
  if (s < 86400) return `${Math.floor(s / 3600)}h ago`;
  return `${Math.floor(s / 86400)}d ago`;
};

// Turns database errors into plain messages.
const explain = (error) => {
  const m = (error && error.message) || '';
  if (m.includes('slow_down')) return 'Slow down. Wait a few seconds between messages.';
  if (m.includes('rate_limit')) return 'You’ve sent a lot of messages. Try again in a few minutes.';
  if (m.includes('duplicate')) return 'You already sent that message.';
  if (m.includes('busy')) return 'The chat is busy right now. Try again in a minute.';
  if (m.includes('no_links')) return 'Links aren’t allowed in messages.';
  if (m.includes('name_chars'))
    return 'Names can use letters, numbers, spaces, dots, dashes and underscores.';
  return 'Couldn’t send your message. Try again.';
};

const CommunityChat = ({ open, onClose }) => {
  const [messages, setMessages] = useState([]);
  const [count, setCount] = useState(null);
  const [name, setName] = useState(() => {
    try {
      return cleanName(localStorage.getItem(NAME_KEY) || '');
    } catch (e) {
      return '';
    }
  });
  const [avatar, setAvatar] = useState(readAvatar);
  const [avatarDraft, setAvatarDraft] = useState(0);
  const [nameDraft, setNameDraft] = useState(''); // the name is saved in this browser and can't be changed afterwards
  const [draft, setDraft] = useState('');
  const [error, setError] = useState('');
  const [sending, setSending] = useState(false);
  const [now, setNow] = useState(Date.now());
  const lastSent = useRef(0);
  const trap = useRef(null); // hidden field only bots fill in
  const listRef = useRef(null);
  const overlayRef = useRef(null);
  const phone = useMedia('(max-width: 899px)'); // small screens: Game and Chat become two tabs
  const hasCursor = useMedia('(hover: hover) and (pointer: fine)'); // a mouse: clicking the empty space closes the chat
  const [tab, setTab] = useState('chat');
  const [unread, setUnread] = useState(0); // messages that arrived while you were on the game tab
  const [online, setOnline] = useState(0);
  const tabRef = useRef(tab);
  tabRef.current = tab;
  const phoneRef = useRef(phone);
  phoneRef.current = phone;

  const load = useCallback(async () => {
    if (!chatClient) return;
    const { data } = await chatClient
      .from('messages')
      .select('id,name,body,avatar,created_at')
      .order('created_at', { ascending: false })
      .limit(SHOW_LAST);
    if (data) setMessages(data.slice().reverse());
    // Lifetime total (old messages are deleted automatically, the counter keeps going)
    const { data: stats } = await chatClient
      .from('chat_stats')
      .select('total')
      .eq('id', 1)
      .maybeSingle();
    if (stats && stats.total != null) setCount(Number(stats.total));
  }, []);

  useEffect(() => {
    if (!chatClient || !open) return undefined;
    load();
    const channel = chatClient
      .channel('community-chat')
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'messages' },
        ({ new: row }) => {
          setMessages((prev) =>
            prev.some((m) => m.id === row.id) ? prev : [...prev, row].slice(-SHOW_LAST)
          );
          setCount((c) => (typeof c === 'number' ? c + 1 : c));
          if (phoneRef.current && tabRef.current === 'game') setUnread((u) => u + 1);
        }
      )
      .subscribe();
    return () => {
      chatClient.removeChannel(channel);
    };
  }, [load, open]);

  // Refresh the "5m ago" labels.
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 30000);
    return () => clearInterval(t);
  }, []);

  // Keep the newest message in view (inside the chat box only, the page does not move).
  useEffect(() => {
    const el = listRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [messages, open, tab]);

  // Esc closes the chat, and the page behind it is frozen while it is open. Safari ignores overflow:hidden on the
  // body when a field is focused (it scrolls the page to reveal the field), so the body is pinned in place instead
  // and the scroll position is restored on close.
  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    const body = document.body;
    const scrollY = window.scrollY || window.pageYOffset || 0;
    const prev = {
      overflow: body.style.overflow,
      position: body.style.position,
      top: body.style.top,
      left: body.style.left,
      right: body.style.right,
      width: body.style.width,
    };
    body.style.overflow = 'hidden';
    body.style.position = 'fixed';
    body.style.top = `-${scrollY}px`;
    body.style.left = '0';
    body.style.right = '0';
    body.style.width = '100%';
    body.classList.add('community-open'); // hides the floating assistant button (see PortfolioBot.css)
    // On phones (chat and game tabs), dragging anywhere except the message list must not move anything.
    const el = overlayRef.current;
    const stopDrag = (e) => {
      if (!phoneRef.current) return;
      if (e.target && e.target.closest && e.target.closest('.chat-list')) return;
      e.preventDefault();
    };
    if (el) el.addEventListener('touchmove', stopDrag, { passive: false });
    return () => {
      window.removeEventListener('keydown', onKey);
      if (el) el.removeEventListener('touchmove', stopDrag);
      Object.assign(body.style, prev);
      body.classList.remove('community-open');
      window.scrollTo({ top: scrollY, left: 0, behavior: 'instant' });
    };
  }, [open, onClose]);

  // Phones: the keyboard covers the bottom of the screen. The overlay itself always stays full screen and
  // never moves; only the chat inside is padded so it sits in the part of the screen you can actually see
  // (the visual viewport). The browser scrolls the visible area while a field is focused, so that offset
  // (--vvt) is used only while typing and is forced back to 0 the moment typing ends.
  useEffect(() => {
    const vv = window.visualViewport;
    const el = overlayRef.current;
    if (!open || !vv || !el) return undefined;
    // On a phone, while you type (keyboard up or a field focused) the Game/Chat tabs and the exit button slide away so the
    // chat gets the whole screen. They come back when you tap Done (the keyboard closes and the field loses focus).
    let kbOpen = false;
    let focused = false;
    let raf = 0;
    let timers = [];
    let lastKey = '';
    let pinRaf = 0;
    let pinUntil = 0;
    const last = {};
    // While the chat box grows or shrinks with the keyboard, keep the newest message stuck to the bottom of the
    // list on every frame, so the messages glide with the box instead of jumping.
    const pin = (ms = 450) => {
      pinUntil = performance.now() + ms;
      if (pinRaf) return;
      const step = () => {
        const list = listRef.current;
        if (list) list.scrollTop = list.scrollHeight;
        pinRaf = performance.now() < pinUntil ? requestAnimationFrame(step) : 0;
      };
      pinRaf = requestAnimationFrame(step);
    };
    const setVar = (k, v) => {
      if (last[k] === v) return; // only touch the DOM when something really changed
      last[k] = v;
      if (v === null) el.style.removeProperty(k);
      else el.style.setProperty(k, v);
    };
    const mark = () => {
      const v = phoneRef.current && (kbOpen || focused) ? 'true' : 'false';
      if (el.dataset.typing !== v) el.dataset.typing = v;
    };
    const apply = () => {
      raf = 0;

      const zoomed = vv.scale > 1.01;

      const isTablet = !phoneRef.current && window.matchMedia('(any-pointer: coarse)').matches;

      const kb = zoomed
        ? 0
        : Math.max(0, Math.round(window.innerHeight - vv.height - vv.offsetTop));

      kbOpen = kb > 120;

      const typing = !zoomed && (kbOpen || focused);

      const top = typing ? Math.max(0, Math.round(vv.offsetTop)) : 0;

      // Tablet uses the actual visible viewport.
      if (isTablet) {
        setVar('--tablet-top', `${vv.offsetTop}px`);
        setVar('--tablet-height', `${vv.height}px`);
      } else {
        setVar('--tablet-top', null);
        setVar('--tablet-height', null);
      }

      setVar('--kb', `${kb}px`);
      setVar('--vvt', `${top}px`);
      setVar('--vvh', zoomed ? null : `${Math.round(vv.height)}px`);

      mark();

      const key = `${kb}|${top}|${typing}|${vv.height}`;

      if (key !== lastKey) {
        lastKey = key;
        pin();
      }
    };

    const fit = () => {
      if (!raf) raf = requestAnimationFrame(apply);
    }; // at most one update per frame
    // The keyboard animates and the browser reports its final size late, so measure again as it settles.
    const settle = (resetScroll) => {
      timers.forEach(clearTimeout);
      timers = [80, 300, 700].map((ms) =>
        setTimeout(() => {
          if (resetScroll && !focused && phoneRef.current) {
            window.scrollTo(0, 0);
          } // undo the browser's leftover scroll after the keyboard closes
          fit();
        }, ms)
      );
    };
    const onFocusIn = (e) => {
      if (e.target && e.target.tagName === 'INPUT') {
        focused = true;
        mark();
        pin();
        fit();
        settle(false);
      }
    };
    const onFocusOut = (e) => {
      if (!e.relatedTarget || e.relatedTarget.tagName !== 'INPUT') {
        focused = false;
        mark();
        pin();
        fit();
        settle(true);
      }
    };
    apply();
    vv.addEventListener('resize', fit);
    vv.addEventListener('scroll', fit);
    el.addEventListener('focusin', onFocusIn);
    el.addEventListener('focusout', onFocusOut);
    return () => {
      if (raf) cancelAnimationFrame(raf);
      if (pinRaf) cancelAnimationFrame(pinRaf);
      timers.forEach(clearTimeout);
      vv.removeEventListener('resize', fit);
      vv.removeEventListener('scroll', fit);
      el.removeEventListener('focusin', onFocusIn);
      el.removeEventListener('focusout', onFocusOut);
      delete el.dataset.tabletKeyboard;
    };
  }, [open]);

  // Each time it opens on a phone: always start on the chat.
  useEffect(() => {
    if (open) {
      setTab('chat');
      setUnread(0);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const showTab = (t) => {
    setTab(t);
    if (t === 'chat') setUnread(0);
  };

  const saveName = (e) => {
    e.preventDefault();
    const n = cleanName(nameDraft);
    if (!n) return;
    setName(n);
    setAvatar(avatarDraft);
    setError('');
    try {
      localStorage.setItem(NAME_KEY, n);
      localStorage.setItem(AVATAR_KEY, String(avatarDraft));
    } catch (err) {}
    window.dispatchEvent(new Event('community-identity')); // lets the sidebar update my avatar
  };

  const send = async (e) => {
    e.preventDefault();
    if (!chatClient || sending) return;
    const body = cleanBody(draft);
    if (!body) return;
    if (trap.current && trap.current.value) {
      setDraft('');
      return;
    } // bot: pretend it worked
    const wait = COOLDOWN_MS - (Date.now() - lastSent.current);
    if (wait > 0) {
      setError(`Wait ${Math.ceil(wait / 1000)}s before sending again.`);
      return;
    }

    setSending(true);
    setError('');
    const { error: err } = await chatClient.from('messages').insert({ name, body, avatar });
    setSending(false);
    if (err) {
      setError(explain(err));
      return;
    }
    lastSent.current = Date.now();
    window.dispatchEvent(new CustomEvent('community-say', { detail: { text: body } })); // shows the bubble in the game
    setDraft('');
    load();
  };

  if (!open) return null;

  return (
    <div
      className={`chat-overlay${phone ? ' has-tabs' : ''}`}
      data-tab={phone ? tab : undefined}
      ref={overlayRef}
      onMouseDown={(e) => {
        if (hasCursor && e.target === e.currentTarget) onClose();
      }}
    >
      <CommunityGame
        active={open}
        name={name}
        avatar={avatar}
        onClose={onClose}
        compact={phone}
        hidden={phone && tab === 'chat'}
        onOnline={setOnline}
      />
      {phone && (
        <div className="chat-tabs" role="tablist" aria-label="Game or chat">
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'game'}
            className={`chat-tab${tab === 'game' ? ' on' : ''}`}
            onClick={() => showTab('game')}
          >
            game
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'chat'}
            className={`chat-tab${tab === 'chat' ? ' on' : ''}`}
            onClick={() => showTab('chat')}
          >
            chat{unread > 0 && <span className="chat-badge">{unread > 9 ? '9+' : unread}</span>}
          </button>
          <span className="chat-online">{online} online</span>
          <button type="button" className="chat-exit" onClick={onClose} aria-label="Exit">
            exit ✕
          </button>
        </div>
      )}
      <div
        className={`chat-wrap${phone && tab === 'game' ? ' is-away' : ''}`}
        role="dialog"
        aria-modal="true"
        aria-label="Community chat"
      >
        <div className="chat-head">
          <svg
            viewBox="0 0 24 24"
            width="14"
            height="14"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.8"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <path d="M21 15a2 2 0 0 1-2 2H8l-5 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />
          </svg>
          <span>{typeof count === 'number' ? `${count} messages` : 'community chat'}</span>
          <button type="button" className="chat-close" onClick={onClose} aria-label="Close chat">
            {hasCursor ? 'esc ✕' : 'exit ✕'}
          </button>
        </div>

        {!chatClient ? (
          <p className="chat-note">
            The chat isn’t set up yet. Add the two REACT_APP_CHAT_SUPABASE_ values to your .env file
            and restart the app.
          </p>
        ) : (
          <>
            <div className="chat-list" ref={listRef} aria-live="polite">
              {messages.length === 0 && <p className="chat-note">No messages yet. Say hi.</p>}
              {messages.map((m) => (
                <div className="chat-msg" key={m.id}>
                  <span className="chat-avatar">
                    <Avatar id={m.avatar || 0} />
                  </span>
                  <div className="chat-main">
                    <div className="chat-meta">
                      <span className="chat-name">{m.name}</span>
                      <span className="chat-dot">·</span>
                      <span>{ago(m.created_at, now)}</span>
                    </div>
                    <p className="chat-bubble">{m.body}</p>
                  </div>
                </div>
              ))}
            </div>

            {!name ? (
              <>
                <p className="chat-as">pick your hero and a name</p>
                <div className="chat-picks" role="radiogroup" aria-label="Pick an avatar">
                  {Array.from({ length: AVATAR_COUNT }, (_, i) => (
                    <button
                      key={i}
                      type="button"
                      role="radio"
                      aria-checked={avatarDraft === i}
                      aria-label={AVATAR_NAMES[i]}
                      title={AVATAR_NAMES[i]}
                      className={`chat-pick${avatarDraft === i ? ' on' : ''}`}
                      onClick={() => setAvatarDraft(i)}
                    >
                      <Avatar id={i} />
                    </button>
                  ))}
                </div>
                <form className="chat-form" onSubmit={saveName}>
                  <input
                    className="chat-input"
                    value={nameDraft}
                    onChange={(e) => setNameDraft(e.target.value)}
                    maxLength={MAX_NAME}
                    placeholder="your name"
                    aria-label="Your chat name"
                    autoComplete="off"
                    autoFocus
                  />
                  <button className="chat-send" type="submit" disabled={!cleanName(nameDraft)}>
                    next ↵
                  </button>
                </form>
              </>
            ) : (
              <>
                <p className="chat-as">
                  chatting as <strong>{name}</strong>
                </p>
                <form className="chat-form" onSubmit={send}>
                  <input
                    className="chat-input"
                    value={draft}
                    onChange={(e) => setDraft(e.target.value.slice(0, MAX_BODY))}
                    maxLength={MAX_BODY}
                    placeholder="say something…"
                    aria-label="Message"
                    autoComplete="off"
                    autoFocus
                  />
                  <input
                    ref={trap}
                    className="chat-trap"
                    name="website"
                    tabIndex={-1}
                    autoComplete="off"
                    aria-hidden="true"
                  />
                  <button
                    className="chat-send"
                    type="submit"
                    disabled={sending || !cleanBody(draft)}
                  >
                    {sending ? 'sending…' : 'send ↵'}
                  </button>
                </form>
              </>
            )}
            {error && (
              <p className="chat-error" role="alert">
                {error}
              </p>
            )}
          </>
        )}
      </div>
    </div>
  );
};

export default CommunityChat;
