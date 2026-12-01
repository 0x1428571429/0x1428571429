'use strict';
// Daily generator for the 0x142857 profile dashboard.
// Fetches GitHub + blog data, renders dash-top / dash-bottom SVGs and the
// clickable "Latest writing" markdown block inside README.md.
const fs = require('fs');
const path = require('path');
const https = require('https');
const { buildTop, buildBottom, writingMarkdown } = require('./dashboard-render');

const TOKEN = process.env.METRICS_TOKEN || '';
const USER = '0x1428571429';
const NAME = '0x142857';
const ROOT = path.join(__dirname, '..');
const ARTICLES = 8, STAR_LIMIT = 10;

const now = new Date();
const DAY = 86400000;

// ---------- http ----------
function fetchJSON(url, tok, extra) {
  const o = { headers: { 'User-Agent': 'dashboard-gen', ...(extra||{}) } };
  if (tok) o.headers['Authorization'] = `Bearer ${tok}`;
  return new Promise((res, rej) => {
    https.get(url, o, r => {
      let d = ''; r.on('data', c => d += c);
      r.on('end', () => { try { res(JSON.parse(d)); } catch (e) { rej(e); } });
    }).on('error', rej);
  });
}
function fetchText(url) {
  return new Promise((res, rej) => {
    https.get(url, { headers: { 'User-Agent': 'dashboard-gen' } }, r => {
      let d = ''; r.on('data', c => d += c); r.on('end', () => res(d));
    }).on('error', rej);
  });
}
const unesc = s => String(s)
  .replace(/<!\[CDATA\[|\]\]>/g, '')
  .replace(/&#8217;|&#039;/g, "'").replace(/&#8216;/g, "'")
  .replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>')
  .replace(/&quot;/g, '"').replace(/&#8211;/g, '–').replace(/&#8212;/g, '—').trim();

// ---------- fetchers ----------
async function fetchUser() { return fetchJSON(`https://api.github.com/users/${USER}`, TOKEN).catch(() => null); }
async function fetchRepos() {
  const r = await fetchJSON(`https://api.github.com/users/${USER}/repos?per_page=100&sort=updated`, TOKEN).catch(() => []);
  return Array.isArray(r) ? r : [];
}
async function fetchRecentStars(tok) {
  const out = [];
  for (let page = 1; page <= 5 && out.length < STAR_LIMIT; page++) {
    const items = await fetchJSON(
      `https://api.github.com/users/${USER}/starred?sort=created&direction=desc&per_page=100&page=${page}`,
      tok, { 'Accept': 'application/vnd.github.star+json' }
    ).catch(() => []);
    if (!Array.isArray(items) || !items.length) break;
    for (const it of items) { if (!it.starred_at) continue; out.push({ at: it.starred_at, repo: it.repo || it }); if (out.length >= STAR_LIMIT) break; }
    if (items.length < 100) break;
  }
  return out;
}
async function fetchEvents() {
  const e = await fetchJSON(`https://api.github.com/users/${USER}/events/public?per_page=50`, TOKEN).catch(() => []);
  return Array.isArray(e) ? e : [];
}
async function fetchContributions() {
  // public, no-auth service; returns per-day counts for the last year
  const r = await fetchJSON(`https://github-contributions-api.jogruber.de/v4/${USER}?y=last`, '').catch(() => null);
  if (!r || !Array.isArray(r.contributions)) return null;
  return r;
}
async function fetchRSS() { return fetchText('https://time-friend.com/en/index.xml').catch(() => ''); }
async function fetchQuotes() { return fetchJSON('https://time-friend.com/data/quotes.json', '').catch(() => null); }

// ---------- transforms ----------
const fmt = n => Number(n).toLocaleString('en-US');
function ago(iso) {
  const m = Math.floor((now - new Date(iso)) / 60000);
  if (m < 60) return m + 'm ago';
  const h = Math.floor(m / 60); if (h < 24) return h + 'h ago';
  const d = Math.floor(h / 24);
  return d < 30 ? d + 'd ago' : new Date(iso).toISOString().slice(0, 10);
}
function parseRSS(x) {
  const out = [];
  const re = /<item>([\s\S]*?)<\/item>/g; let m;
  while ((m = re.exec(x)) && out.length < ARTICLES) {
    const title = unesc((m[1].match(/<title>([\s\S]*?)<\/title>/) || [])[1] || '');
    const link = unesc((m[1].match(/<link>([\s\S]*?)<\/link>/) || [])[1] || '');
    const d = (m[1].match(/<pubDate>([\s\S]*?)<\/pubDate>/) || [])[1] || '';
    if (!title) continue;
    out.push([d ? new Date(d).toISOString().slice(0, 10) : '', title, link]);
  }
  return out;
}
function aggregateActivity(events) {
  const keep = ['PushEvent', 'ReleaseEvent', 'CreateEvent', 'PullRequestEvent'];
  const map = {};
  for (const x of events) {
    if (!keep.includes(x.type)) continue;
    const full = (x.repo && x.repo.name) || '';
    if (!full) continue;
    const short = full.startsWith(USER + '/') ? full.slice(USER.length + 1) : full;
    map[short] = map[short] || { p: 0, rel: 0, cr: 0, pr: 0, last: x.created_at };
    if (x.type === 'PushEvent') map[short].p++;
    if (x.type === 'ReleaseEvent') map[short].rel++;
    if (x.type === 'CreateEvent') map[short].cr++;
    if (x.type === 'PullRequestEvent') map[short].pr++;
    if (new Date(x.created_at) > new Date(map[short].last)) map[short].last = x.created_at;
  }
  return Object.entries(map)
    .sort((a, b) => new Date(b[1].last) - new Date(a[1].last))
    .slice(0, 3)
    .map(([repo, v]) => {
      const parts = [];
      if (v.p) parts.push(`${v.p} push${v.p > 1 ? 'es' : ''}`);
      if (v.rel) parts.push(`${v.rel} release${v.rel > 1 ? 's' : ''}`);
      if (v.cr) parts.push(`${v.cr} branch${v.cr > 1 ? 'es' : ''}`);
      if (v.pr) parts.push(`${v.pr} PR${v.pr > 1 ? 's' : ''}`);
      return [repo, parts.join(' · '), ago(v.last)];
    });
}
function contributionStats(c) {
  if (!c) return [['contributions', '—'], ['current streak', '—'], ['best day', '—'], ['active days', '—']];
  const days = c.contributions;
  const total = (c.total && c.total.lastYear) || days.reduce((a, d) => a + (d.count || 0), 0);
  let best = 0, active = 0, cur = 0;
  for (const d of days) { const n = d.count || 0; if (n > 0) { active++; if (n > best) best = n; } }
  for (let i = days.length - 1; i >= 0; i--) { if ((days[i].count || 0) > 0) cur++; else break; }
  return [['contributions', fmt(total)], ['current streak', cur + 'd'], ['best day', fmt(best)], ['active days', fmt(active)]];
}

async function main() {
  console.log('Fetching…');
  const [user, repos] = await Promise.all([fetchUser(), fetchRepos()]);
  const [stars, events, contributions, rss, quotes] = await Promise.all([
    fetchRecentStars(TOKEN), fetchEvents(), fetchContributions(), fetchRSS(), fetchQuotes(),
  ]);

  // stats
  const totalStars = repos.reduce((a, r) => a + (r.stargazers_count || 0), 0);
  const createdYear = user && user.created_at ? new Date(user.created_at).getFullYear() : '';
  const daysCoding = user && user.created_at ? Math.floor((now - new Date(user.created_at)) / DAY) : '';

  // languages
  const lc = {}; repos.forEach(r => { if (r.language) lc[r.language] = (lc[r.language] || 0) + 1; });
  let langs = Object.entries(lc).sort((a, b) => b[1] - a[1]).slice(0, 5);
  if (!langs.length) langs = [['—', 1]];

  // projects (top by stars, non-fork)
  const projects = repos.filter(r => !r.fork).sort((a, b) => (b.stargazers_count || 0) - (a.stargazers_count || 0)).slice(0, 4)
    .map(r => [String(r.stargazers_count || 0), r.name]);
  if (!projects.length) projects.push(['0', 'time-friend.com']);

  // recent stars rows
  const starRows = (stars.length ? stars : []).slice(0, STAR_LIMIT)
    .map(s => [ago(s.at), (s.repo && (s.repo.full_name || s.repo.name)) || '']);

  // activity rows
  const activity = aggregateActivity(events);
  let activityWindow = 'recent';
  if (activity.length) {
    const ages = activity.map(a => Math.floor((now - new Date(events.find(e => ((e.repo && e.repo.name || '').endsWith(a[0])))?.created_at || now)) / DAY)).filter(n => n >= 0);
    const maxd = Math.max(...ages, 0);
    activityWindow = maxd ? `last ${maxd + 1} days` : 'recent';
  }

  // articles + quote (quote chosen deterministically per UTC day so reruns are stable)
  const articles = parseRSS(rss);
  const qi = (Array.isArray(quotes) && quotes.length) ? Math.floor(now.getTime() / DAY) % quotes.length : -1;
  const q = qi >= 0 ? quotes[qi] : null;
  const quote = q && q.en ? { en: q.en, zh: q.zh || '', by: q.author || '' } : { en: 'Talk is cheap. Show me the code.', zh: '空谈无益，放码过来。', by: 'Linus Torvalds' };

  const data = {
    handle: NAME, full: USER, since: createdYear || '2014',
    role: 'Software engineer. Writes about emulation, on-chain systems, and coding agents.',
    tagline: 'There is no place like 127.0.0.1',
    stats: [['stars', fmt(totalStars)], ['repos', fmt(user ? user.public_repos : repos.length)], ['followers', fmt(user ? user.followers : 0)], ['following', fmt(user ? user.following : 0)]],
    year: contributionStats(contributions),
    langs, activity, activityWindow,
    stars: starRows.length ? starRows : [['—', 'no recent stars']],
    projects, quote,
    built: now.toISOString().slice(0, 10),
    daysCoding: daysCoding || 0,
    articles,
  };

  // ---------- render + write ----------
  console.log('Rendering…');
  const write = (f, s) => fs.writeFileSync(path.join(ROOT, f), s);
  write('dash-top.dark.svg', buildTop(data, 'dark'));
  write('dash-top.light.svg', buildTop(data, 'light'));
  write('dash-bottom.dark.svg', buildBottom(data, 'dark'));
  write('dash-bottom.light.svg', buildBottom(data, 'light'));
  const md = writingMarkdown(data);
  write('writing.md', md);

  // update README between markers
  const readmePath = path.join(ROOT, 'README.md');
  const START = '<!-- DASH:START -->', END = '<!-- DASH:END -->';
  const block =
`${START}
<a href="https://time-friend.com/en/" target="_blank">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="dash-top.dark.svg">
    <img src="dash-top.light.svg" alt="0x142857 — overview, stats, languages" width="100%">
  </picture>
</a>

${md.trimEnd()}

<a href="https://github.com/${USER}?tab=repositories" target="_blank">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="dash-bottom.dark.svg">
    <img src="dash-bottom.light.svg" alt="0x142857 — activity, stars, repositories" width="100%">
  </picture>
</a>
${END}`;
  let readme = '';
  try { readme = fs.readFileSync(readmePath, 'utf8'); } catch (e) {}
  if (readme.includes(START) && readme.includes(END)) {
    readme = readme.replace(new RegExp(`${START}[\\s\\S]*?${END}`), block);
  } else {
    readme = block + '\n';
  }
  fs.writeFileSync(readmePath, readme);

  console.log(`Done. stars=${totalStars} repos=${repos.length} langs=${langs.length} activity=${activity.length} articles=${articles.length}`);
}

if (require.main === module) main().catch(e => { console.error(e); process.exit(1); });
module.exports = { parseRSS, aggregateActivity, contributionStats, ago };
