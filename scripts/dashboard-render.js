'use strict';
// Pure SVG render module for the 0x142857 developer dashboard.
// No side effects: buildTop / buildBottom / writingMarkdown take a data object.
// The daily generator (scripts/generate-dashboard.js) fetches real data and calls these.

// viewBox width == GitHub content box width, so x=0 maps exactly onto the
// markdown text left edge (image is displayed at width:100%). No internal
// side padding => SVG rows and native markdown line up on GitHub.
// viewBox width = GitHub content box width (padding kept for consistent internal layout).
// SVG inner side padding is retained so elements (stats bars, language bars, masthead)
// sit at the same relative positions in both dark/light and across renders.
const W = 960, P = 40, RIGHT = W - P;
const MONO = "ui-monospace,'SF Mono',SFMono-Regular,Menlo,Consolas,monospace";

const PAL = {
  dark:  { ink: '#e8e8e8', dim: '#9a9a9a', faint: '#7d8590', rule: '#262626' },
  light: { ink: '#2f3437', dim: '#6e6e6e', faint: '#767676', rule: '#e6e6e6' },
};

const esc = s => String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
const cw = c => c.charCodeAt(0) > 0x2e80 ? 1 : 0.6;
const twidth = (s, fs) => [...String(s)].reduce((a,c)=>a+cw(c),0) * fs;
function wrapPx(s, maxPx, fs, maxLines) {
  const words = String(s).trim().split(/\s+/); const lines=[]; let cur='';
  for (let i=0;i<words.length;i++){
    let w=words[i];
    while (twidth(w,fs)>maxPx && w.length){ if(cur){lines.push(cur);cur='';} let part='',j=0; for(const c of w){ if(twidth(part+c,fs)>maxPx && part) break; part+=c;j++; } lines.push(part); w=w.slice(j); }
    const cand=cur?cur+' '+w:w;
    if(twidth(cand,fs)<=maxPx)cur=cand; else {if(cur)lines.push(cur);cur=w;}
    if(lines.length>=maxLines){ if(cur&&lines.length<maxLines)lines.push(cur); break; }
  }
  if(cur&&lines.length<maxLines)lines.push(cur);
  const out=lines.slice(0,maxLines);
  if(out.join(' ').length<String(s).trim().length && out.length) out[out.length-1]=out[out.length-1].replace(/\s+\S*$/,'')+'…';
  return out.length?out:['—'];
}
function t(x,y,str,{fs=14,fill,weight=400,anchor='start',ls=0}={}){
  return `<text x="${x}" y="${y}" font-family="${MONO}" font-size="${fs}" fill="${fill}" font-weight="${weight}" text-anchor="${anchor}"${ls?` letter-spacing="${ls}"`:''}>${esc(str)}</text>\n`;
}
const rule = (c,yy)=>`<line x1="${P}" y1="${yy}" x2="${RIGHT}" y2="${yy}" stroke="${c.rule}" stroke-width="1"/>\n`;
const svgOpen = h => `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${h}" viewBox="0 0 ${W} ${h}" role="img" aria-label="0x142857 developer dashboard">\n`;

// masthead + profile stats + this-year + languages
function buildTop(d, theme, { static: isStatic } = {}) {
  const c = PAL[theme];
  let s = svgOpen(460);

  // cyclic-number motif: square 3x2 grid of 1/7 rotations, longer decimal in caption
  const mult = [[1,'142857'],[2,'285714'],[3,'428571'],[4,'571428'],[5,'714285'],[6,'857142']];
  s += t(RIGHT, 27, '1 ÷ 7 = 0.142857142857…', {fs:14, fill:c.faint, anchor:'end', ls:0.4});
  const GX = RIGHT - 126, GY = 54, CELL = 62;   // square 3x2 grid, 14px digits
  mult.forEach((m,i)=>{
    const col = i % 2, row = Math.floor(i / 2);
    const gx = GX + col*CELL, gy = GY + row*42;
    s += `<rect x="${gx}" y="${gy-16}" width="59" height="38" rx="2" fill="none" stroke="${c.dim}" stroke-opacity="0.45" stroke-width="1"/>\n`;
    s += t(gx+29.5, gy, `×${m[0]}`, {fs:14, fill:c.faint, anchor:'middle'});
    s += t(gx+29.5, gy+17, m[1], {fs:14, fill:c.ink, anchor:'middle', ls:0.3});
  });

  s += t(P, 78, d.handle, {fs:36, fill:c.ink, weight:600, ls:-0.5});
  s += t(P, 104, d.role, {fs:14, fill:c.dim});

  const TL=(d.quote && d.quote.en) || d.tagline;
  const TLFS = twidth(TL, 18) > (RIGHT - P - 24) ? 15 : 18;
  const TLX=P, TLY=138, TLW=twidth(TL,TLFS), curW=Math.round(TLFS*0.55),curH=Math.round(TLFS*1.2),curY=TLY-Math.round(TLFS*0.95);
  if (isStatic) {
    s += t(TLX,TLY,TL,{fs:TLFS,fill:c.ink});
    s += `<rect x="${TLX+TLW+2}" y="${curY}" width="${curW}" height="${curH}" fill="${c.ink}"/>\n`;
  } else {
    const n=[...TL].length;
    s += `<style>
  .tlreveal{width:0;animation:tlr 2.2s steps(${n},end) .25s forwards}
  @keyframes tlr{from{width:0}to{width:${TLW}px}}
  .tlcur{transform:translateX(0);animation:tlm 2.2s steps(${n},end) .25s forwards, tlblink .9s step-end 2.45s infinite}
  @keyframes tlm{from{transform:translateX(0)}to{transform:translateX(${TLW+2}px)}}
  @keyframes tlblink{0%,100%{opacity:1}50%{opacity:0}}
  @media (prefers-reduced-motion:reduce){.tlreveal{animation:none;width:${TLW}px}.tlcur{animation:none;transform:translateX(${TLW+2}px)}}
</style>
<defs><clipPath id="tlclip"><rect class="tlreveal" x="${TLX}" y="${TLY-24}" width="0" height="30"/></clipPath></defs>
<text x="${TLX}" y="${TLY}" font-family="${MONO}" font-size="${TLFS}" fill="${c.ink}" clip-path="url(#tlclip)">${esc(TL)}</text>
<rect class="tlcur" x="${TLX}" y="${curY}" width="${curW}" height="${curH}" fill="${c.ink}"/>\n`;
  }

  // profile stats (4-up)
  s += rule(c,164);
  const cN=(RIGHT-P)/d.stats.length;
  d.stats.forEach((st,i)=>{ const x=P+i*cN; if(i)s+=`<line x1="${x}" y1="182" x2="${x}" y2="222" stroke="${c.rule}" stroke-width="1"/>\n`;
    s += t(x+(i?16:0),202,st[1],{fs:24,fill:c.ink,weight:600}); s += t(x+(i?16:0),224,st[0],{fs:14,fill:c.dim,ls:0.3}); });
  s += rule(c,244);

  // this year (4-up)
  s += t(P, 272, 'this year', {fs:14, fill:c.faint, ls:0.4});
  s += t(RIGHT, 272, 'from public contributions', {fs:14, fill:c.faint, anchor:'end'});
  const c4=(RIGHT-P)/4;
  d.year.forEach((st,i)=>{ const x=P+i*c4; if(i)s+=`<line x1="${x}" y1="286" x2="${x}" y2="320" stroke="${c.rule}" stroke-width="1"/>\n`;
    s += t(x+(i?16:0),311,st[1],{fs:24,fill:c.ink,weight:600}); s += t(x+(i?16:0),331,st[0],{fs:14,fill:c.dim,ls:0.3}); });
  s += rule(c,348);

  // languages
  s += t(P, 384, 'Languages', {fs:16, fill:c.ink, weight:600});
  s += t(RIGHT, 384, 'primary language across public repos', {fs:14, fill:c.faint, anchor:'end'});
  const total=d.langs.reduce((a,l)=>a+l[1],0)||1, barY=400, barH=10, gap=3, usable=(RIGHT-P)-gap*(d.langs.length-1), ops=[0.92,0.74,0.56,0.42,0.3];
  let bx=P; d.langs.forEach((l,i)=>{ const w=usable*l[1]/total; s+=`<rect x="${bx.toFixed(1)}" y="${barY}" width="${w.toFixed(1)}" height="${barH}" fill="${c.ink}" opacity="${ops[i]||0.3}"/>\n`; bx+=w+gap; });
  let lx=P; d.langs.forEach((l,i)=>{ s+=`<rect x="${lx}" y="${barY+22}" width="8" height="8" fill="${c.ink}" opacity="${ops[i]||0.3}"/>\n`; const lab=`${l[0]} ${l[1]}`; s+=t(lx+14,barY+30,lab,{fs:14,fill:c.dim}); lx+=14+twidth(lab,14)+26; });
  s += rule(c,442);
  s += `</svg>`; return s;
}

// latest writing + activity + stars + repos + quote + statusline
function buildBottom(d, theme) {
  const c = PAL[theme];
  let s = svgOpen(980);
  const ROW=27, textX = P + 92;
  let y = 44;

  // Latest writing (text only; no links — keeps SVG scaling consistent on GitHub)
  s += t(P, y, 'Latest writing', {fs:16, fill:c.ink, weight:600});
  s += t(RIGHT, y, 'time-friend.com', {fs:14, fill:c.faint, anchor:'end'});
  y += 30;
  (d.articles || []).forEach(([date,title])=>{
    const lines = wrapPx(title, RIGHT - textX, 14, 2);
    s += t(P, y, date, {fs:14, fill:c.faint});
    lines.forEach((ln,li)=> s += t(textX, y + li*18, ln, {fs:14, fill:c.ink}));
    y += (lines.length - 1) * 18 + ROW;
  });
  let yr = y - ROW + 16; s += rule(c,yr);

  // Recent activity
  let ay = yr + 38;
  s += t(P, ay, 'Recent activity', {fs:16, fill:c.ink, weight:600});
  s += t(RIGHT, ay, d.activityWindow || 'last 20 days', {fs:14, fill:c.faint, anchor:'end'});
  ay += 30;
  d.activity.forEach(([repo,sum,ago])=>{
    s += t(P, ay, repo, {fs:14, fill:c.ink});
    s += t(P + Math.max(twidth(repo,14)+18, 150), ay, sum, {fs:14, fill:c.dim});
    s += t(RIGHT, ay, ago, {fs:14, fill:c.faint, anchor:'end'});
    ay += ROW;
  });
  yr = ay - ROW + 16; s += rule(c,yr);

  // Recent stars
  let sy = yr + 38;
  s += t(P, sy, 'Recent stars', {fs:16, fill:c.ink, weight:600});
  sy += 30;
  d.stars.forEach(([ago,repo])=>{ s += t(P, sy, ago, {fs:14, fill:c.faint}); s += t(textX, sy, repo, {fs:14, fill:c.ink}); sy += ROW; });
  yr = sy - ROW + 16; s += rule(c,yr);

  // Selected repos
  let py = yr + 38;
  s += t(P, py, 'Selected repos', {fs:16, fill:c.ink, weight:600});
  py += 30;
  d.projects.forEach(([star,name])=>{ s += t(P, py, `★ ${star}`, {fs:14, fill:c.faint}); s += t(P+64, py, name, {fs:14, fill:c.ink}); py += ROW; });
  yr = py - ROW + 16; s += rule(c,yr);

  // statusline
  const sty = yr + 34;
  s += rule(c, sty - 16);
  s += t(P, sty, '~/0x142857', {fs:14, fill:c.ink});
  s += t(P + twidth('~/0x142857',14) + 14, sty, '·  UTC+4  ·  127.0.0.1', {fs:14, fill:c.faint});
  s += t(RIGHT, sty, `built ${d.built}`, {fs:14, fill:c.faint, anchor:'end'});
  const H = sty + 22;
  s = s.replace(/height="980"/, `height="${H}"`).replace(/viewBox="0 0 960 980"/, `viewBox="0 0 960 ${H}"`);
  s += `</svg>`; return s;
}

function writingMarkdown(d) {
  // plain lines (no <ul> indent) so they share the exact left edge with the SVGs
  const lines = d.articles.map(([date,title,url]) => `${date} · [${title}](${url})`);
  return `### Latest writing\n\n${lines.join('<br>\n')}\n`;
}

module.exports = { buildTop, buildBottom, writingMarkdown, PAL, W, P, RIGHT, MONO };
