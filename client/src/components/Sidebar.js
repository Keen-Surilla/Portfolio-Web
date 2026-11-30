import React, { useState, useEffect, useRef } from 'react';
import { flushSync } from 'react-dom';
import './Sidebar.css';
import useTheme from '../hooks/useTheme';
import { emailProps } from '../utils/email';
import { profile, nav } from '../data/content';
import { chatClient } from '../utils/communitySupabase';
import { Avatar, AVATAR_COUNT } from './avatars';
import { isMuted, setMuted, onMutedChange, startUiSounds } from '../utils/sound';

const icons = {
  system: (
    <>
      <rect x="3" y="4" width="18" height="12" rx="2" />
      <path d="M8 20h8M12 16v4" />
    </>
  ),
  light: (
    <>
      <circle cx="12" cy="12" r="4" />
      <path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" />
    </>
  ),
  dark: <path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z" />,
  soundOn: (
    <>
      <path d="M11 5 6 9H3v6h3l5 4z" />
      <path d="M15.5 8.5a5 5 0 0 1 0 7M18.5 5.5a9 9 0 0 1 0 13" />
    </>
  ),
  soundOff: (
    <>
      <path d="M11 5 6 9H3v6h3l5 4z" />
      <path d="m16 9 5 6M21 9l-5 6" />
    </>
  ),
};

const AVATAR_KEY = 'community-chat-avatar';
const NAME_KEY = 'community-chat-name';
const VIEWER_KEY = 'community-viewer-avatar';
// The same avatar the chat and the game use for this browser.
const myAvatar = () => {
  try {
    const n = parseInt(localStorage.getItem(AVATAR_KEY), 10);
    if (n >= 0 && n < AVATAR_COUNT) return n;      // picked in the chat
    if (localStorage.getItem(NAME_KEY)) return 0;  // has a name but no saved look: the chat shows avatar 0
    // Never chatted: a random look, remembered so it doesn't change on every visit
    let v = parseInt(localStorage.getItem(VIEWER_KEY), 10);
    if (!(v >= 0 && v < AVATAR_COUNT)) {
      v = Math.floor(Math.random() * AVATAR_COUNT);
      localStorage.setItem(VIEWER_KEY, String(v));
    }
    return v;
  } catch (e) {}
  return 0;
};
const safeAvatar = (v) => { const n = parseInt(v, 10); return n >= 0 && n < AVATAR_COUNT ? n : 0; };

// Who is on the site right now (presence only, nothing is saved anywhere).
const useViewers = () => {
  const [viewers, setViewers] = useState([]);
  useEffect(() => {
    if (!chatClient) return undefined;
    const id = `${Math.random().toString(36).slice(2)}${Date.now().toString(36)}`;
    const channel = chatClient.channel('site-viewers', { config: { presence: { key: id } } });
    let ready = false;
    const track = () => {
      if (!ready) return;
      channel.track({ avatar: myAvatar() });
    };
    channel.on('presence', { event: 'sync' }, () => {
      const state = channel.presenceState();
      const list = Object.keys(state).map((key) => {
        const metas = state[key] || [];
        const meta = metas[metas.length - 1] || {}; // the newest entry, in case my avatar was updated
        return { id: key, avatar: safeAvatar(meta.avatar) };
      });
      list.sort((a, b) => (b.id === id) - (a.id === id)); // me first
      setViewers(list);
    });
    channel.subscribe((status) => { if (status === 'SUBSCRIBED') { ready = true; track(); } });
    window.addEventListener('community-identity', track);
    return () => {
      window.removeEventListener('community-identity', track);
      chatClient.removeChannel(channel);
    };
  }, []);
  return viewers;
};

const Icon = ({ children }) => (
  <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    {children}
  </svg>
);

const Sidebar = ({ page, onOpenChat }) => {
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState('');
  const lockRef = useRef(null); // section the visitor just clicked in the sidebar
  const { preference, setPreference } = useTheme();
  const viewers = useViewers();
  const [muted, setMutedState] = useState(isMuted);
  useEffect(() => onMutedChange(setMutedState), []);
  useEffect(() => startUiSounds(), []); // hover and click sounds across the whole site

  // While the phone menu is open: lock the page behind it (so it can't scroll) and hide the AI chat (see Sidebar.css).
  useEffect(() => {
    document.body.classList.toggle('menu-open', open);
    window.dispatchEvent(new CustomEvent('site-menu', { detail: open })); // the AI chat listens for this
    return () => {
      document.body.classList.remove('menu-open');
      window.dispatchEvent(new CustomEvent('site-menu', { detail: false }));
    };
  }, [open]);

  // If the window grows past the phone layout (rotating a tablet, resizing), close the menu so nothing stays locked.
  useEffect(() => {
    const mq = window.matchMedia('(min-width: 901px)');
    const on = () => { if (mq.matches) setOpen(false); };
    mq.addEventListener('change', on);
    return () => mq.removeEventListener('change', on);
  }, []);

  // Highlight the section being read. The last section (Contact) is short, so
  // when the page is scrolled all the way down we always pick the last one.
  useEffect(() => {
    if (page !== 'home') return undefined;
    const ids = nav.map((n) => n.id);

    const update = () => {
      // After a sidebar click, keep that item highlighted until the visitor scrolls by hand.
      if (lockRef.current) {
        setActive(lockRef.current);
        return;
      }
      const atBottom = window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 4;
      if (atBottom) {
        setActive(ids[ids.length - 1]);
        return;
      }
      let current = '';
      ids.forEach((id) => {
        const el = document.getElementById(id);
        if (el && el.getBoundingClientRect().top <= window.innerHeight * 0.4) current = id;
      });
      setActive(current);
    };

    const release = () => { lockRef.current = null; };
    const userEvents = ['wheel', 'touchmove', 'keydown', 'pointerdown'];

    update();
    window.addEventListener('scroll', update, { passive: true });
    window.addEventListener('resize', update);
    userEvents.forEach((e) => window.addEventListener(e, release, { passive: true }));
    return () => {
      window.removeEventListener('scroll', update);
      window.removeEventListener('resize', update);
      userEvents.forEach((e) => window.removeEventListener(e, release));
    };
  }, [page]);

  // On the full pages, the matching sidebar item stays highlighted.
  const pageId = page === 'projects' || page === 'certificates' ? page : null;
  const current = pageId || active;

  // Theme change: a circle grows from the clicked button and reveals the new theme.
  // Falls back to a plain switch in browsers without View Transitions or with reduced motion.
  const switchTheme = (mode, event) => {
    if (mode === preference) return;
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (!document.startViewTransition || reduce) {
      setPreference(mode);
      return;
    }
    const rect = event.currentTarget.getBoundingClientRect();
    const x = rect.left + rect.width / 2;
    const y = rect.top + rect.height / 2;
    const radius = Math.hypot(Math.max(x, window.innerWidth - x), Math.max(y, window.innerHeight - y));
    const transition = document.startViewTransition(() => {
      flushSync(() => setPreference(mode));
    });
    transition.ready
      .then(() => {
        document.documentElement.animate(
          { clipPath: [`circle(0px at ${x}px ${y}px)`, `circle(${radius}px at ${x}px ${y}px)`] },
          { duration: 650, easing: 'ease-in-out', pseudoElement: '::view-transition-new(root)' }
        );
      })
      .catch(() => {});
  };

  return (
    <aside className="sidebar">
      <div className="sidebar-top">
        <a href="#home" className="sidebar-brand" onClick={() => setOpen(false)}>{profile.name}</a>
        <button className="sidebar-burger" onClick={() => setOpen(!open)} aria-label="Toggle menu" aria-expanded={open}>
          <span></span><span></span><span></span>
        </button>
      </div>

      <div className={`sidebar-body ${open ? 'active' : ''}`}>
        <nav className="sidebar-nav">
          {nav.map((item) => (
            <a
              key={item.id}
              href={item.id === pageId ? `#/${item.id}` : `#${item.id}`}
              className={`sidebar-link ${current === item.id ? 'current' : ''}`}
              onClick={() => {
                lockRef.current = item.id;
                setActive(item.id);
                setOpen(false);
              }}
            >
              {item.label}
            </a>
          ))}
        </nav>

        <div className="sidebar-footer">
          {viewers.length > 0 && (
            <div className="sidebar-viewers">
              <div className="viewer-avatars">
                {viewers.slice(0, 3).map((v) => (
                  <span className="viewer-avatar" key={v.id}><Avatar id={v.avatar} /></span>
                ))}
              </div>
              <p className="viewer-count"><strong>{viewers.length}</strong> {viewers.length === 1 ? 'person' : 'people'} viewing now</p>
            </div>
          )}
          <button type="button" className="sidebar-chat" onClick={() => { setOpen(false); onOpenChat(); }}>
            <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M21 15a2 2 0 0 1-2 2H8l-5 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />
            </svg>
            <span>community chat</span>
          </button>
          <div className="sidebar-lower">
          <div className="sidebar-controls">
          <div className="theme-switch" role="group" aria-label="Theme">
            {['system', 'light', 'dark'].map((mode) => (
              <button
                key={mode}
                className={preference === mode ? 'on' : ''}
                onClick={(e) => switchTheme(mode, e)}
                aria-label={`${mode} theme`}
                aria-pressed={preference === mode}
                title={mode}
              >
                <Icon>{icons[mode]}</Icon>
              </button>
            ))}
          </div>
          <button
            type="button"
            className="sound-btn"
            onClick={() => setMuted(!muted)}
            aria-label={muted ? 'Turn site sounds on' : 'Turn site sounds off'}
            aria-pressed={muted}
            title={muted ? 'sound off' : 'sound on'}
          >
            <Icon>{muted ? icons.soundOff : icons.soundOn}</Icon>
          </button>
          </div>
          <p className="small">For work, collabs and everything else, reach me at</p>
          <a {...emailProps(profile.email)} className="sidebar-email">
            <svg className="sidebar-email-icon" viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <rect x="3" y="5" width="18" height="14" rx="2" />
              <path d="m3 7 9 6 9-6" />
            </svg>
            <span>{profile.email}</span>
          </a>
          </div>
        </div>
      </div>
    </aside>
  );
};

export default Sidebar;