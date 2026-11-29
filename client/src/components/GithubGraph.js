import React, { useEffect, useState } from 'react';
import './GithubGraph.css';
import { profile } from '../data/content';

// The username is read from the github link in content.js (profile.links), so there is nothing to duplicate.
const githubLink = profile.links.find((l) => l.label.toLowerCase() === 'github');
const profileUrl = githubLink ? githubLink.href : 'https://github.com';
const username = profileUrl.replace(/\/+$/, '').split('/').pop();

// Public proxy that reads the contribution calendar from GitHub profiles (no token needed).
const API = `https://github-contributions-api.jogruber.de/v4/${username}?y=last`;
const CACHE_KEY = 'github-contributions-last';
const CACHE_MS = 6 * 60 * 60 * 1000; // reuse the last result for 6 hours

const readCache = () => {
  try {
    const saved = JSON.parse(localStorage.getItem(CACHE_KEY));
    if (saved && Date.now() - saved.at < CACHE_MS) return saved.data;
  } catch (e) {}
  return null;
};

const writeCache = (data) => {
  try { localStorage.setItem(CACHE_KEY, JSON.stringify({ at: Date.now(), data })); } catch (e) {}
};

// Put the days into week columns (Sunday on top) so the grid lines up like GitHub's calendar.
const toWeeks = (days) => {
  if (!days.length) return [];
  const weeks = [];
  let week = new Array(new Date(days[0].date + 'T00:00:00').getDay()).fill(null);
  days.forEach((d) => {
    week.push(d);
    if (week.length === 7) { weeks.push(week); week = []; }
  });
  if (week.length) { while (week.length < 7) week.push(null); weeks.push(week); }
  return weeks;
};

const GithubGraph = () => {
  const [data, setData] = useState(readCache);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (data) return undefined;
    let cancelled = false;
    fetch(API)
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error('bad response'))))
      .then((json) => {
        if (cancelled) return;
        const days = json.contributions || []; // the last 12 months, ending today
        const total = (json.total && (json.total.lastYear ?? Object.values(json.total)[0])) || 0;
        const next = { days, total };
        writeCache(next);
        setData(next);
      })
      .catch(() => { if (!cancelled) setFailed(true); });
    return () => { cancelled = true; };
  }, [data]);

  const weeks = data ? toWeeks(data.days) : [];

  return (
    <section id="github" className="section">
      <div className="section-head">
        <span className="section-index">04</span>
        <h2>github</h2>
        <a className="gh-handle" href={profileUrl} target="_blank" rel="noreferrer">@{username} ↗</a>
      </div>

      <div className="gh-scroll" aria-label={data ? `${data.total} contributions in the last year` : 'GitHub contributions'} role="img">
        <div className={`gh-grid${data ? '' : ' gh-loading'}`}>
          {data
            ? weeks.map((week, wi) => week.map((d, di) => (
                <span
                  key={`${wi}-${di}`}
                  className={`gh-dot${d ? ` l${d.level}` : ' empty'}`}
                  title={d ? `${d.count} contribution${d.count === 1 ? '' : 's'} on ${d.date}` : undefined}
                />
              )))
            : Array.from({ length: 53 * 7 }, (_, i) => <span key={i} className="gh-dot l0" />)}
        </div>
      </div>

      <p className="gh-caption">
        {data && `${data.total.toLocaleString()} contributions in the last year`}
        {!data && !failed && 'Loading contributions…'}
        {!data && failed && <>Couldn’t load contributions. <a href={profileUrl} target="_blank" rel="noreferrer">View them on GitHub</a></>}
      </p>
    </section>
  );
};

export default GithubGraph;