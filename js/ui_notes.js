// Field notes: Rodney's sketches of what lives here, the Notes page in the wrist computer, and the small card when something new goes in the book.
import { h, fill, fmtDist } from './ui.js';

// ------------------------------------------------------------------ sketches, drawn on a 160 x 120 page. ink = pencil, glow = the light they make
const rng = s => () => (s = (s * 16807) % 2147483647) / 2147483647, f = v => v.toFixed(1);
const ink = (d, w = 1.5, o = .9) => `<path d="${d}" stroke="var(--bone)" stroke-width="${w}" opacity="${o}"/>`, lit = (d, w = 1.8, o = 1) => `<path d="${d}" stroke="var(--teal)" stroke-width="${w}" opacity="${o}"/>`, wash = (d, o = .2, c = 'teal') => `<path d="${d}" fill="var(--${c})" stroke="none" opacity="${o}"/>`;
const hatch = (x, y, w, n, l, r) => Array.from({ length: n }, (_, i) => `M${f(x + i * w / n + r() * 2)} ${f(y + r() * 2)}l${f(-l * .5)} ${f(l * (.7 + r() * .5))}`).join('');
const ART = {
  thread() {
    const r = rng(11); let hair = '', tips = ''; for (let i = 0; i < 17; i++) { const x = 34 + i * 5 + r() * 3, H = 30 + 34 * Math.sin((i + 1) / 18 * 3.1) + r() * 12, l = 20 + r() * 16 + i * .4, y = 93 + Math.sin(i * 1.7) * 3; hair += `M${f(x)} ${f(y)}C${f(x - 3)} ${f(y - H * .5)} ${f(x + l * .3)} ${f(y - H * .9)} ${f(x + l)} ${f(y - H)}`; if (i % 2) tips += `<circle cx="${f(x + l)}" cy="${f(y - H)}" r="1.500" fill="var(--teal)"/>`; }
    return { sil: 'M30 95C32 70 52 44 84 28c24-9 42-2 48 8-10 20-14 42-18 59z', art: wash('M36 94C44 70 60 50 92 38l34 2c-8 20-12 38-14 54z', .13) + lit(hair, 1.1, .95) + tips + ink('M10 98l14-3 9 5 12-7 15 5 11-4 14 5 12-6 13 4 10-4 12 6 20-4', 1.8) + ink('M20 108l16-5 13 4 16-5 18 5 20-6 16 5 18-4', 1.2, .6) + ink(hatch(36, 103, 86, 15, 9, r), .8, .5) };
  },
  lantern() {
    const hood = (x, y, s) => `M${f(x - 11 * s)} ${f(y + 9 * s)}C${f(x - 14 * s)} ${f(y - 9 * s)} ${f(x - 5 * s)} ${f(y - 17 * s)} ${f(x + 2 * s)} ${f(y - 17 * s)}C${f(x + 11 * s)} ${f(y - 15 * s)} ${f(x + 14 * s)} ${f(y - 3 * s)} ${f(x + 11 * s)} ${f(y + 9 * s)}Q${f(x)} ${f(y + 15 * s)} ${f(x - 11 * s)} ${f(y + 9 * s)}z`, r = rng(5);
    return { sil: 'M50 104C52 84 40 62 38 42c0-18 10-26 20-26 14 0 20 12 18 28l2 20c4-10 12-18 22-16 14 2 18 16 14 30l-4 26z',
      art: `<circle cx="58" cy="40" r="30" fill="url(#nt-glow)"/><circle cx="104" cy="64" r="20" fill="url(#nt-glow)"/>` + wash('M47 45C44 30 50 21 60 21s16 9 11 24q-12 7-24 0z', .2) + wash('M96 68C93 57 97 50 105 50s12 8 8 18q-9 5-17 0z', .2) + ink(hood(58, 38, 1.05)) + ink(hood(104, 62, .75)) + lit('M49 46q9 6 18 0M52 40v6M58 38v10M64 40v6', 1.6) + lit('M98 67q6 4 12 0M104 62v6', 1.4) + ink('M57 51c-2 18 3 34-1 53M61 51c1 18 3 36 1 53', 1.3) + ink('M103 73c-1 12 2 20 0 31M107 73c1 12 1 20 0 31', 1.2) + ink('M84 104c-1-8-1-12 1-15 3-2 5 1 5 5l-1 10', 1.3) + ink('M20 105q30-4 60-1t64-1', 1.7) + ink(hatch(30, 108, 96, 15, 6, r), .8, .5) };
  },
  skimmer() {
    const r = rng(21); let hair = '', hl = ''; for (let i = 0; i < 30; i++) { const a = -.15 + i / 29 * 3.45, x = 80 + Math.cos(a) * 41, y = 50 + Math.sin(a) * 15, l = 7 + r() * 5; (i % 3 ? hair += '' : 0); hair += `M${f(x)} ${f(y)}q${f(Math.cos(a) * 3)} ${f(l * .5)} ${f(Math.cos(a) * 7 - 2)} ${f(l)}`; } for (let i = 0; i < 5; i++) hl += `M${f(56 + i * 12)} ${f(44 - Math.sin(i / 4 * 3.1) * 3)}q3 6 1 13`;
    return { sil: 'M34 58C36 38 58 32 82 32s42 8 44 22c0 14-18 22-46 22-26 0-46-6-46-18z', art: wash('M40 50C44 38 62 35 80 35s40 6 41 15-18 15-41 15-42-5-40-15z', .16) + ink('M39 50C43 37 62 34 81 34s40 7 41 16-18 15.500-41 15.500S36 60 39 50z', 1.7) + ink('M48 48c8-7 20-8 33-8s26 2 32 8', 1, .6) + lit(hl, 1.5) + ink(hair, .9, .75) + `<circle cx="113" cy="47" r="1.600" fill="var(--bone)"/><circle cx="117" cy="51" r="1.400" fill="var(--bone)"/>` + ink('M12 86q18-9 36-1t36 0 36-1 30 1M22 98q18-8 34-1t34 0 34-1 24 1M40 109q14-6 28-1t28 0 24 0', 1.3, .65) + ink('M6 52h18M10 60h12M4 44h10', 1, .45) };
  },
  drifter() {
    const r = rng(9); let tail = ''; for (let i = 0; i < 11; i++) { const x = 58 + i * 4.4, L = 26 + r() * 22; tail += `M${f(x)} ${f(61 + Math.sin(i / 10 * 3.1) * 5)}c${f(-6 + r() * 4)} ${f(L * .3)} ${f(5 + r() * 5)} ${f(L * .6)} ${f(-3 + r() * 6)} ${f(L)}`; }
    return { sil: 'M48 58C44 30 60 14 82 14s36 18 32 44c-4 8-8 10-10 30l-14 18-18-4C66 82 54 74 48 58z', art: `<ellipse cx="81" cy="42" rx="42" ry="38" fill="url(#nt-glow)"/>` + wash('M52 56C48 32 62 18 81 18s33 15 29 38q-28 12-58 0z', .14) + ink('M52 56C48 32 62 18 81 18s33 15 29 38q-28 13-58 0z', 1.6) + ink('M64 57C60 38 68 24 80 19M98 57c4-18-3-32-15-38M81 61V20', .9, .5) + lit('M72 41q9-9 18 0-9 10-18 0z', 1.5) + lit(tail, 1, .85) + `<circle cx="128" cy="30" r="5" fill="none" stroke="var(--bone)" opacity=".5"/><path d="M125 35l-2 9M129 35v10" stroke="var(--bone)" opacity=".4"/><circle cx="30" cy="74" r="3.500" fill="none" stroke="var(--bone)" opacity=".4"/>` };
  },
  glass() {
    const hex = (x, y, s, k = .46) => Array.from({ length: 6 }, (_, i) => { const a = i / 6 * 6.283 + .2; return `${i ? 'L' : 'M'}${f(x + Math.cos(a) * s)} ${f(y + Math.sin(a) * s * k)}`; }).join('') + 'z', P = [[36, 82, 21], [70, 91, 19], [66, 70, 18], [101, 79, 21], [128, 92, 16], [97, 59, 15], [126, 66, 13]], r = rng(3);
    return { sil: 'M14 82l20-14 30-14 32-10 40 12 10 36-40 14-50-2z', art: `<ellipse cx="68" cy="76" rx="48" ry="26" fill="url(#nt-glow)"/>` + [0, 2, 3].map((i, n) => wash(hex(...P[i]), .5 - n * .14)).join('') + P.map(p => ink(hex(...p), 1.5)).join('') + P.map(([x, y, s]) => ink(`M${f(x - s * .95)} ${f(y + 1)}v5M${f(x + s * .2)} ${f(y + s * .45)}v5`, 1, .5)).join('') + lit('M30 82l9 1M44 79l10-4M76 71l12 3M112 76l8-5', 1.8) + ink('M34 40c-2 10-3 20 0 30l9 2c5 0 6-4 2-6l-5-3V39', 1.4, .8) + ink(hatch(20, 102, 118, 16, 5, r), .8, .45) };
  },
  neighbour() {
    const r = rng(17); let lobes = '', dots = ''; for (let i = 0; i < 7; i++) { const x = 32 + i * 16, H = 34 + 32 * Math.sin((i + .7) / 7.2 * 3.14) + r() * 6; lobes += `M${f(x - 9)} 98C${f(x - 14)} ${f(98 - H * .7)} ${f(x - 7)} ${f(98 - H)} ${f(x + 1)} ${f(98 - H)}S${f(x + 14)} ${f(98 - H * .6)} ${f(x + 9)} 98`; for (let k = 0; k < 3; k++) dots += `<circle cx="${f(x - 3 + r() * 7)}" cy="${f(98 - H * (.3 + k * .24))}" r="${f(1 + r())}" fill="var(--teal)"/>`; }
    return { sil: 'M14 99C12 66 30 34 62 24c34-8 66 8 76 40l6 35z', art: `<ellipse cx="80" cy="70" rx="68" ry="44" fill="url(#nt-glow)"/>` + wash('M20 98C16 68 36 38 66 30c32-6 60 12 68 42l4 26z', .13) + ink(lobes, 1.5) + dots + lit('M66 60q14-13 28 0M58 54q22-21 44 0M50 48q30-28 60 0', 1.4, .8) + ink('M8 99q38-4 74-1t72 0', 1.8) + ink('M147 98v-5l-1-4 1.500-3.500 2 3.500-.5 4v5', 1.5) + `<circle cx="147.800" cy="83.500" r="1.900" fill="none" stroke="var(--bone)" stroke-width="1.200"/>` + ink(hatch(20, 102, 110, 16, 6, r), .8, .5) };
  },
};
const DEFS = '<defs><radialGradient id="nt-glow"><stop offset="0" stop-color="var(--teal)" stop-opacity=".42"/><stop offset=".5" stop-color="var(--teal)" stop-opacity=".13"/><stop offset="1" stop-color="var(--teal)" stop-opacity="0"/></radialGradient><filter id="nt-hand" x="-5%" y="-5%" width="110%" height="110%"><feTurbulence type="fractalNoise" baseFrequency=".045" numOctaves="2" seed="4" result="n"/><feDisplacementMap in="SourceGraphic" in2="n" scale="3.200"/></filter></defs>';
/** an inline svg of one species. blank: only the shape of a guess */
export const sketch = (id, blank) => { const a = ART[id]?.(); return !a ? '' : `<svg class="sk${blank ? ' blank' : ''}" viewBox="0 0 160 120" aria-hidden="true" fill="none" stroke-linecap="round" stroke-linejoin="round">${DEFS}<g filter="url(#nt-hand)">${blank ? `<path d="${a.sil}" fill="rgba(241,234,220,.075)" stroke="rgba(241,234,220,.34)" stroke-width="1.300" stroke-dasharray="1.500 5.500"/>` : a.art}</g></svg>`; };

// map marks for living things, on a 16 x 16 box
export const ICON = { thread: 'M3 14C3 8 6 5 10 3M6 14C6 9 9 7 13 6M9 14c0-3 2-5 5-5', lantern: 'M8 15V9M4 9C3 4 5 1.500 8 1.500S13 4 12 9Q8 11 4 9z', skimmer: 'M1.500 8C3 4.500 13 4.500 14.500 8S3 11.500 1.500 8zM4 11l-1 3M8 11.500V14M12 11l1 3', drifter: 'M3 8C2 3 5 1.500 8 1.500S14 3 13 8Q8 10 3 8zM5 10c-1 2 1 3 0 5M8 10v5M11 10c1 2-1 3 0 5', glass: 'M8 1.500l5.500 3.200v6.500L8 14.500 2.500 11.200V4.700z', neighbour: 'M2 14C1 7 4 2 8 2s7 5 6 12zM5.500 9q2.500-3 5 0' };
const KIN = { lanterns: 'lantern', skimmers: 'skimmer', splinter: 'thread', hole: 'neighbour' };
export const speciesOf = s => s?.species ?? KIN[String(s?.id).split('_')[0]] ?? null;

// ------------------------------------------------------------------ the page
export function createNotes(G, U) {
  const M = () => G.missions, L = () => M()?.LORE ?? { SPECIES: [], SIGNALS: [], PAGES: {} };
  const one = (sp, got) => h('article.sp' + (got ? '' : '.un'), { 'aria-label': got ? sp.name : 'Not recorded yet' }, h('div.pl', { html: sketch(sp.id, !got) }), h('div', got ? [h('h3', sp.name), h('small', sp.where), h('p', sp.text)] : [h('h3', 'Not seen yet'), h('p', sp.hint)]));
  function mount(p) {
    const st = M().state, life = st.life ?? [], S = L().SPECIES, n = S.filter(s => life.includes(s.id)).length, sig = st.signals ?? {}, X = G.explore;
    const open = Object.keys(sig).filter(k => sig[k].s === 'heard').map(k => ({ k, r: sig[k] })), pages = (st.pages ?? []).filter(k => L().PAGES[k]), q = G.player?.pos;
    const page = (k, first) => { const [t, text] = L().PAGES[k], b = h('button.lnk', { 'aria-expanded': String(first) }, t), d = h('p.pg', { hidden: !first }, text); b.onclick = () => { d.hidden = !d.hidden; b.setAttribute('aria-expanded', String(!d.hidden)); }; return h('div', b, d); };
    const touch = document.body.classList.contains('touch'), heard = !st.flags.listener && !open.length ? null : [h('h3.hd', 'Heard, not found'), open.length ? open.map(({ r }) => h('div.row', h('span', 'Something, in a circle ', h('span.num', fmtDist(Math.max(10, r.r * 2))), ' across'), h('span.num.dim', q ? fmtDist(Math.round(Math.hypot(r.x - q.x, r.z - q.z) / 20) * 20) : ''), h('p', r.from.length > 1 ? 'Each new place to listen from closes the circle.' : 'Listen again from somewhere else. The map has a ring.'))) : h('p.dim', touch ? 'Nothing waiting. Press Listen out in the open. High ground hears further.' : 'Nothing waiting. Press Q out in the open. High ground hears further.')];
    fill(p, h('div.notes', h('header', h('h2', n === S.length ? 'Everybody, as far as I know' : n ? 'Field notes' : 'Field notes, mostly blank'), h('p.dim', h('b.num', n), ` of ${S.length} recorded`)), h('div.spp', S.map(s => one(s, life.includes(s.id)))), h('div.cols', h('section', h('h3.hd', 'Pages'), pages.length ? pages.slice().reverse().map((k, i) => page(k, i === 0)) : h('p.dim', 'Nothing written down yet. Some places deserve a page.')), h('section', heard))));
    return null;
  }
  /** the card in the corner of the visor when a new one goes in the book */
  function card(id) {
    const S = L().SPECIES, s = S.find(k => k.id === id); if (!s) return null; const n = Math.max(1, (M().state.life ?? []).length);
    return h('div.found', { role: 'status' }, h('div.pl', { html: sketch(id) }), h('h3', s.name), h('p', s.tag), h('small.num', `${n} of ${S.length}`, h('span', S.map(k => h('i' + ((M().state.life ?? []).includes(k.id) || k.id === id ? '.on' : ''))))));
  }
  return { mount, card };
}
