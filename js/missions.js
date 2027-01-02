// Story state machine, interactables and scripted moments. No DOM, no three.js import.
// UI is driven only through events: 'objective','chapter','caption','log','toast','ui','ending','found','missed'.
import { LOG, SAY, PLACES, FINDS, CORES, RADIO, DEATH, ENDINGS, COLOUR, POOL, POOL_KNOCK, POOL_AFTER } from './story.js';
import * as LORE from './lore.js';

const HOME = { x: 0, z: 9 };
const muleSide = () => { // the nearest place on the Mule's flank or end, where its sockets are
  const r = window.G?.rover, P = window.G?.player; if (!r?.pos || !P) return null; const s = Math.sin(r.yaw), c = Math.cos(r.yaw), dx = P.pos.x - r.pos.x, dz = P.pos.z - r.pos.z, u = dx * c - dz * s, v = dx * s + dz * c, end = Math.abs(v) > 1.6, cl = (a, m) => Math.max(-m, Math.min(m, a)), x = end ? cl(u, .4) : Math.sign(u || 1) * .58, z = end ? Math.sign(v) * 1.62 : cl(v, 1.1);
  return { x: r.pos.x + x * c + z * s, y: r.pos.y + .95, z: r.pos.z - x * s + z * c };
};
const ANCHOR = { // used when world.js has not registered the interactable. Contract positions.
  bed: [-2.6, .7, -2.4], console: [2.6, .7, -2.6], workbench: [-9, .7, -1.4], oxygenator: [2.9, .7, 2.4], battery: [-10.8, .7, 1.4], locker: [2, .7, 3], water_tank: [-11.1, .7, 1.2], oven: [24, 0, 20], mast: [-16, 0, -8],
  breach_0: [-3.6, .7, 1.8], breach_1: [12, .7, -2.2], breach_2: [-7.2, .7, 1.7], door_outer: [0, 0, 8.4],
  ...Object.fromEntries(Array.from({ length: 6 }, (_, i) => [`planter_${i}`, [8.4 + i * 1.7, .7, i % 2 ? 1.5 : -1.5]])),
  ...Object.fromEntries(Array.from({ length: 8 }, (_, i) => [`panel_${i}`, [-12 + (i % 4) * 8, 0, i < 4 ? -27 : -37]])),
};
const PAD = { x: -70, z: 60, r: 12 };
const FALL_SITES = { clay: [[-205, 118], [-230, -80], [180, 210]], pods: [[245, -150], [-150, -290], [430, 260]], oldRover: [-300, 235], relay: [-420, -420], ripples: [320, 60], route: [[-330, -60], [-352, -140], [-372, -215], [-390, -290], [-405, -355]] };

export async function createMissions(G) {
  const emit = (n, d) => G.events.emit(n, d), sv = () => G.survival, st = () => G.survival.st, inv = () => G.inventory;
  const sfx = (n, o) => { try { G.audio?.play?.(n, o); } catch { /* optional */ } };
  const fx = (k, p, o) => { try { G.fx?.burst?.(k, p, o); } catch { /* optional */ } };
  const V = (x, y, z) => (G.THREE ? new G.THREE.Vector3(x, y, z) : { x, y, z, set(a, b, c) { this.x = a; this.y = b; this.z = c; return this; } });
  const gy = (x, z) => { try { return G.terrain?.height?.(x, z) ?? 0; } catch { return 0; } };
  const toast = (text, o) => emit('toast', { text, ...o });

  // ------------------------------------------------------------------ places
  const raw = G.terrain?.sites ?? {};
  const pt = v => !v ? null : Array.isArray(v) ? (v.length > 2 ? { x: v[0], z: v[2] } : { x: v[0], z: v[1] }) : { x: v.x, z: v.z };
  const pick = (...names) => { for (const n of names) if (raw[n]) return raw[n]; return null; };
  const listOf = (v, fb) => { const a = Array.isArray(v) ? v : v ? Object.values(v) : null; const out = (a ?? []).map(pt).filter(p => p && isFinite(p.x) && isFinite(p.z)); return out.length ? out : fb.map(pt); };
  const near = a => a.slice().sort((p, q) => Math.hypot(p.x, p.z) - Math.hypot(q.x, q.z));
  const site = {
    clay: near(listOf(pick('hydratedClay', 'clay'), FALL_SITES.clay)),
    pods: near(listOf(pick('pods', 'cargoPods', 'podSites', 'dropship', 'cargo'), FALL_SITES.pods)).slice(0, 3),
    oldRover: pt(pick('oldRover')) ?? pt(FALL_SITES.oldRover),
    relaySite: pt(pick('relaySite', 'relay')) ?? pt(FALL_SITES.relay),
    ripples: pt([].concat(pick('ripples') ?? [])[0]) ?? pt(FALL_SITES.ripples),
    route: listOf(pick('routeUp', 'route'), FALL_SITES.route),
  };
  while (site.pods.length < 3) site.pods.push(pt(FALL_SITES.pods[site.pods.length]));
  const PANTRY = { x: -318, z: 292 };
  const SOUNDER = { x: 579, z: 444 }; // flat spot on the rim of Little Bowl, 8 m from the overlook
  const EXTRA = { overhang: [-268, -78], littleBowlRim: [582, 436], anvilBase: [-986, 1392], spurView: [550, -930] };
  const at = v => { if (typeof v !== 'string') return pt(v); const [n, d] = v.split('+'), p = site[n] ?? pt(raw[n]) ?? pt(EXTRA[n]); return { x: p.x + (d ? d * .8 : 0), z: p.z + (d ? d * .6 : 0) }; };

  // ------------------------------------------------------------------ state
  const blank = () => ({ running: false, idx: 0, step: 0, flags: {}, done: [], log: [], found: [], said: {}, stationOnline: false, endless: false, route: 0, debris: [1, 0, 1, 1, 0], beacons: [0, 0, 0, 0, 0, 0], pods: [0, 0, 0], landing: null, ended: null, missed: false, lastSol: 212, calls: 0, callSol: 0, cores: [], life: [], pages: [] });
  const M = { LORE, state: blank(), site, RADIO, DEATH, ENDINGS, PLACES, FINDS, CORES, PANTRY, SOUNDER, LOG: { ...LORE.PAGES, ...LOG } };
  const S = () => M.state, F = () => M.state.flags;
  const say = (k, delay = 0) => { if (!SAY[k] || S().said[k]) return; S().said[k] = 1; emit('caption', { text: SAY[k], key: k, delay }); };
  const log = k => { const e = M.LOG[k]; if (!e || S().log.some(l => l.k === k)) return; S().log.push({ k, sol: G.time.sol, hour: G.time.hour }); emit('log', { key: k, title: e[0], text: e[1] }); };
  const page = k => { if (!LORE.PAGES[k] || S().pages.includes(k)) return; S().pages.push(k); log(k); };
  const flag = (k, v = 1) => { if (F()[k] === v) return; F()[k] = v; emit('story', { flag: k }); };
  const SPLINTER = { x: 250, z: -110 }, HOLE = { x: 690, z: 470 }, HERON = { x: 170, z: 70 };
  const alive = id => S().life.includes(id);
  const knocks = (vol = 1, gap = .95) => { for (let i = 0; i < 3; i++) sfx('knock', { vol, delay: i * gap }); };
  const later = []; // {t, f}: small staged moments on game time
  const after = (t, f) => later.push({ t, f });
  const count = (arr, f) => arr.reduce((a, v) => a + (f(v) ? 1 : 0), 0);
  const dist = p => { const q = G.player?.pos; return q ? Math.hypot(q.x - p.x, q.z - p.z) : 1e9; };
  const upN = () => count(st().panels, p => p.up), cleanN = () => count(st().panels, p => p.up && p.dust < .3), openN = () => count(st().breaches, b => b);
  const beaconPos = i => { const a = i / 6 * Math.PI * 2 + .26; return { x: PAD.x + Math.cos(a) * 13.4, z: PAD.z + Math.sin(a) * 13.4 }; };
  const debrisPos = [[-74, 55], [-65, 64], [-61.5, 54], [-77, 66], [-69, 68.5]].map(pt);
  const nearestOf = (ids) => { let b = null, bd = 1e9; for (const id of ids) { const p = M.posOf(id); if (!p) continue; const d = dist(p); if (d < bd) { bd = d; b = id; } } return b; };

  // ------------------------------------------------------------------ missions
  // step: {id, text, at(): id|{x,z}|null, n(): [have, need], done(): bool, enter()}
  const all = (n, f) => Array.from({ length: n }, (_, i) => i).filter(f);
  const morningSleep = (id, text, extra = {}) => ({ id, text, at: () => 'bed', done: () => !!F()['slept_' + id], enter: () => { F().awaitSleep = id; }, ...extra });
  const shortKits = () => inv().reach('patch') < openN() && !inv().reach('polymer');
  const MISSIONS = [
    { id: 'airburst', title: 'Airburst', sol: 212, steps: [
      { id: 'seal', text: 'Seal the tear in your glove', at: () => 'self_patch', done: () => sv().s.integrity > 95 },
      { id: 'inside', text: 'Get to the airlock', at: () => 'door_outer', done: () => sv().indoors, enter: () => say('sealed', 1) },
      { id: 'fill', text: 'Let the suit tank fill', done: () => sv().s.o2 > 90, enter: () => { say('inside', .6); sv().tutorialFloor = 0; } },
    ], end: () => { sv().tutorialFloor = 0; log('inside'); }, settle: () => { const s = sv().s; s.integrity = 100; s.o2 = 100; s.power = 100; inv().pack.patch = 0; delete inv().pack.patch; sv().tutorialFloor = 0; } },

    { id: 'pressure', title: 'Holding pressure', sol: 212, steps: [
      { id: 'kits', text: () => shortKits() ? 'Out of polymer. Cut some from the fallen mast' : 'Make patch kits at the workbench', at: () => shortKits() ? 'mast' : 'workbench', n: () => [inv().reach('patch'), openN()], done: () => inv().reach('patch') >= openN() },
      { id: 'patch', text: 'Patch the breaches', at: () => nearestOf(all(3, i => st().breaches[i]).map(i => 'breach_' + i)), n: () => [3 - openN(), 3], done: () => openN() === 0 },
    ], end: () => log('breaches'), settle: () => { st().breaches = [0, 0, 0]; st().pressure = Math.max(st().pressure, 24); inv().store.polymer = Math.max(1, (inv().store.polymer || 0) - 1); inv().made.patch = 1; inv().pack.patch = 1; } },

    { id: 'power', title: 'Dust and sunlight', sol: 212, steps: [
      { id: 'raise', text: 'Stand the fallen panels back up', at: () => nearestOf(all(8, i => !st().panels[i].up).map(i => 'panel_' + i)), n: () => [Math.min(5, upN()), 5], done: () => upN() >= 5, enter: () => say('field2') },
      { id: 'brush', text: 'Brush the dust off four panels', at: () => nearestOf(all(8, i => st().panels[i].up && st().panels[i].dust >= .3).map(i => 'panel_' + i)), n: () => [Math.min(4, cleanN()), 4], done: () => cleanN() >= 4 },
    ], end: () => { say('powerok'); log('power'); }, settle: () => { let n = 0; for (const p of st().panels) { if (!p.up && n < 2) { p.up = 1; n++; } if (p.up) p.dust = .05; } } },

    { id: 'oxygen', title: 'Making air', sol: 212, steps: [
      { id: 'gasket', text: () => inv().reach('polymer') ? 'Make a cell gasket at the workbench' : 'Cut polymer from the fallen mast for a gasket', at: () => inv().reach('polymer') ? 'workbench' : 'mast', done: () => inv().reach('gasket') > 0 || st().oxygenatorOk },
      { id: 'fit', text: 'Fit it and restart the oxygenator', at: () => 'oxygenator', done: () => st().oxygenatorOk },
      { id: 'look', text: 'Read the station console', at: () => 'console', done: () => !!F().console, enter: () => { F().console = 0; } },
      morningSleep('n212', 'Sleep. You have earned one', { enter: () => { F().awaitSleep = 'n212'; S().stationOnline = true; log('silence'); } }),
    ], settle: () => { st().oxygenatorOk = true; st().on.oxygenator = true; inv().made.gasket = 1; F().slept_n212 = 1; F().console = 1; S().stationOnline = true; st().o2 = Math.max(st().o2, 2.2); st().battery = Math.max(st().battery, 20); sv().s.rest = 95; } },

    { id: 'knock', title: 'Three in the morning', sol: 213, steps: [
      { id: 'gear', text: 'Something knocked. Take the listener out of the suit locker', at: () => 'locker', done: () => !!F().listener, enter: () => { page('knock'); knocks(.7); say('knock0', 3.4); } },
      { id: 'listen', text: 'Go outside and fire the listener', done: () => !!F().listened || !G.explore?.pulse, enter: () => say('listener', .5) },
      { id: 'walk', text: 'Something answered, out east. Find it', at: () => F().listened > 2 || !G.explore?.pulse ? SPLINTER : null, done: () => dist(SPLINTER) < 17, enter: () => { say('answered', 2.5); G.audio?.music?.('tension'); } },
      { id: 'look', text: 'Look closely at what is growing in the crack', at: () => 'life_thread', done: () => alive('thread') || !G.life?.nearest, enter: () => { flag('splinter'); page('splinter'); } },
    ], end: () => { G.audio?.music?.('wonder'); say('thread1', 9); }, settle: () => { F().listener = 1; F().listened = 3; F().splinter = 1; inv().tools.listener = 1; if (!alive('thread')) S().life.push('thread'); page('knock'); page('splinter'); } },

    { id: 'water', title: 'Ten percent water', sol: 213, steps: [
      { id: 'dig', text: 'Dig three bags of clay', at: () => 'clay_0', n: () => [Math.min(3, inv().total('clay')), 3], done: () => inv().total('clay') >= 3 || st().oven.bags >= 3 },
      { id: 'cook', text: 'Load the water oven', at: () => 'oven', n: () => [Math.min(3, st().oven.bags), 3], done: () => st().oven.bags >= 3 || !!F().cooked },
    ], end: () => { F().cooked = 1; log('water'); }, settle: () => { F().cooked = 1; st().water = Math.min(60, st().water + 5); } },

    { id: 'mustard', title: 'Mustard', sol: 213, steps: [
      { id: 'plant', text: 'Rinse and replant the greenhouse trays', at: () => nearestOf(all(6, i => !st().planters[i].g).map(i => 'planter_' + i)), n: () => [count(st().planters, p => p.g > 0), 6], done: () => count(st().planters, p => p.g > 0) >= 6 },
    ], end: () => { say('plant6'); log('greenhouse'); }, settle: () => { st().on.greenhouse = true; st().planters.forEach(p => { p.g = Math.max(p.g, .35); }); } },

    { id: 'airmail', title: 'Airmail', sol: 214, steps: [
      { id: 'mule', text: 'Take the Mule', at: () => 'rover', done: () => !G.rover || sv().seated || !!F().drove || count(S().pods, p => p) > 0 },
      { id: 'pods', text: 'Open the two nearest cargo pods', at: () => nearestOf([0, 1].filter(i => !S().pods[i]).map(i => 'pod_' + i)), n: () => [count(S().pods.slice(0, 2), p => p), 2], done: () => !!(S().pods[0] && S().pods[1]) },
    ], end: () => log('pods'), settle: () => { F().drove = 1; for (let i = 0; i < 2; i++) if (!S().pods[i]) openPod(i, true); } },

    { id: 'donor', title: 'Echo sounder', sol: 215, steps: [
      { id: 'ping', text: 'Find the ground sounder at Little Bowl and fire it once', at: () => 'sounder', done: () => !!F().pinged || inv().total('amp') > 0 || !!inv().made.relay },
      { id: 'amp', text: 'Take the power amplifier out of the sounder', at: () => 'sounder', done: () => inv().total('amp') > 0 || !!inv().made.relay },
    ], end: () => { say('ampq', 1.5); log('amp'); }, settle: () => { F().pinged = 1; F().holeOpen = 1; page('answer'); F().ampTaken = 1; if (!inv().total('amp') && !inv().made.relay) inv().store.amp = 1; } },

    { id: 'relay', title: 'A crab that went to university', sol: 216, steps: [
      { id: 'mast', text: 'Build the relay mast at the workbench', at: () => inv().reach('alloy') < 3 ? 'mast' : 'workbench', n: () => [Math.min(3, inv().reach('alloy')), 3], unit: 'offcuts', done: () => inv().total('mast') > 0 || !!inv().made.relay },
      { id: 'build', text: 'Assemble the relay', at: () => 'workbench', done: () => inv().total('relay') > 0 || !!inv().made.relay },
    ], end: () => { say('relay'); log('relay'); }, settle: () => { const v = inv(); for (const k of ['mast', 'dish', 'board', 'amp']) { delete v.pack[k]; delete v.store[k]; delete v.bed[k]; } v.made.mast = v.made.relay = 1; v.pack.relay = 1; v.store.cell = Math.max(1, (v.store.cell || 1) - 1); } },

    { id: 'storm', title: 'Weather', sol: 217, steps: [
      { id: 'home', text: 'Get yourself and the Mule home', at: () => inv().roverHome() || !G.rover ? 'door_outer' : 'rover', done: () => (inv().roverHome() || !G.rover?.pos) && sv().indoors, enter: () => { sv().setStorm(.95, 3); say('storm', 2); log('storm0'); G.audio?.music?.('storm'); } },
      { id: 'shed', text: 'Bring the station under one kilowatt', at: () => 'console', n: () => [+sv().loadKW().toFixed(1), 1], unit: 'kW', done: () => sv().loadKW() <= 1.0, enter: () => say('shedq', .5) },
      morningSleep('storm1', 'Sleep through what you can', { enter: () => { F().awaitSleep = 'storm1'; say('shed'); } }),
      { id: 'seam', text: 'Patch the greenhouse seam', at: () => 'breach_1', done: () => openN() === 0, enter: () => { st().breaches[1] = 1; st().pressure = Math.min(st().pressure, 21); sv().applyWorld(); sfx('alarm'); say('seam', 1); log('storm1'); if (inv().reach('patch') < 1 && inv().reach('polymer') < 1) inv().store.polymer = 1; } },
      { id: 'link', text: 'Run a cable to the Mule\'s battery', at: () => 'link', done: () => st().linked, enter: () => { st().battery = Math.min(st().battery, 3.5); say('stormout', 4); } },
      morningSleep('storm2', 'Wait it out', { skipTo: () => { const s = G.time.sol; return { sol: Math.max(s + 1, Math.min(s + 2, 221)), hour: 7 }; }, enter: () => { F().awaitSleep = 'storm2'; say('link'); log('storm2'); } }),
      { id: 'dig', text: 'Dig the panels out', at: () => nearestOf(all(8, i => st().panels[i].up && st().panels[i].dust >= .3).map(i => 'panel_' + i)), n: () => [Math.min(4, cleanN()), 4], done: () => cleanN() >= 4, enter: () => { sv().setStorm(.12, .8); if (G.env && !G.shot) G.env.dust = Math.min(G.env.dust, .4); st().linked = false; st().panels.forEach(p => { if (p.up) p.dust = Math.max(p.dust, .72); }); sv().applyWorld(); say('after', 1); log('storm3'); G.audio?.music?.('hope'); } },
    ], end: () => { st().linked = false; }, settle: () => { sv().setStorm(.05, .1); if (G.env) G.env.dust = .08; F().slept_storm1 = F().slept_storm2 = 1; st().breaches = [0, 0, 0]; st().linked = false; st().panels.forEach(p => { if (p.up) p.dust = .1; }); st().battery = Math.max(st().battery, 18); } },

    { id: 'climb', title: 'Line of sight', sol: 219, steps: [
      { id: 'foot', text: 'Carry the relay to the foot of the delta', at: () => site.route[0], done: () => routeIndex() >= 0 },
      { id: 'up', text: 'Follow the route up the cliff', at: () => site.route[Math.min(S().route + 1, site.route.length - 1)] ?? site.relaySite, done: () => dist(site.relaySite) < 30, enter: () => { say('cliff'); G.audio?.music?.('tension'); }, tick: () => { const i = routeIndex(); if (i > S().route) { S().route = i; if (i >= site.route.length / 2) say('half'); } } },
      { id: 'plant', text: 'Set the relay up at the edge', at: () => 'relay_site', done: () => !!F().relayUp, enter: () => say('top') },
    ], end: () => { say('planted', 1); log('climb'); }, settle: () => { delete inv().pack.relay; delete inv().store.relay; F().relayUp = 1; S().route = site.route.length - 1; } },

    { id: 'signal', title: 'One small ship', sol: 219, steps: [
      { id: 'align', text: 'Find Wayfarer with the dish', at: () => 'dish', done: () => !!F().aligned },
      { id: 'talk', text: 'Answer them', at: () => 'dish', done: () => !!F().contact },
      { id: 'home', text: 'Get home', at: () => 'door_outer', done: () => sv().indoors, enter: () => { log('contact'); G.audio?.music?.('hope'); } },
    ], settle: () => { F().aligned = F().contact = 1; } },

    { id: 'below', title: 'Downstairs', sol: 220, steps: [
      { id: 'hole', text: 'Go back to the hole in Little Bowl', at: () => HOLE, done: () => !!F().hollowSeen || dist(HOLE) < 16 || !G.hollow?.enter, enter: () => { flag('holeOpen'); say('below0', 1); G.audio?.music?.('tension'); } },
      { id: 'down', text: 'Climb down', at: () => 'hollow_in', done: () => !!F().hollowSeen || !G.hollow?.enter },
      { id: 'answer', text: 'Find whatever is knocking, and answer it', at: () => 'neighbour', done: () => !!F().answered || !G.hollow?.enter },
      { id: 'home', text: 'Go home. Somebody will have to be told', at: () => G.hollow?.active ? 'hollow_out' : 'door_outer', done: () => !G.hollow?.active && sv().indoors },
      { id: 'tell', text: 'Decide what to tell Wayfarer', at: () => 'console', done: () => !!(F().told || F().kept) || !F().answered || !!F().burn },
    ], settle: () => { F().holeOpen = F().hollowSeen = F().answered = F().told = 1; for (const k of ['drifter', 'glass', 'neighbour']) if (!alive(k)) S().life.push(k); page('below'); } },

    { id: 'pad', title: 'The list', sol: 221, steps: [
      { id: 'clear', text: 'Clear the debris off the landing pad', at: () => nearestOf(all(5, i => S().debris[i]).map(i => 'debris_' + i)), n: () => [3 - count(S().debris, d => d), 3], done: () => S().debris.every(d => !d) },
      { id: 'lamps', text: () => !S().pods[2] && inv().reach('lamp') < 2 ? 'Fetch the lamps from the third cargo pod' : 'Build six pad beacons', at: () => !S().pods[2] && inv().reach('lamp') < 2 ? 'pod_2' : inv().reach('alloy') < 1 ? 'mast' : 'workbench', n: () => [Math.min(6, beaconsHeld()), 6], done: () => beaconsHeld() >= 6 },
    ], end: () => log('pad'), settle: () => { S().debris = [0, 0, 0, 0, 0]; const need = 6 - beaconsHeld(); if (need > 0) inv().pack.beacon = (inv().pack.beacon || 0) + need; inv().made.beacon = 3; for (const k of ['lamp']) { delete inv().store[k]; delete inv().bed[k]; } } },

    { id: 'six', title: 'Room for six', sol: 221, steps: [
      { id: 'ready', text: 'Get the station ready for six. Any three will do', at: () => M.ready().find(k => !k.ok)?.at ?? 'bed', n: () => [Math.min(3, M.readyN()), 3], done: () => M.readyN() >= 3 || G.time.sol >= 224, enter: () => { say('six', 1); log('six'); G.audio?.music?.('work'); } },
    ], end: () => { if (M.readyN() >= 5) say('ready5'); }, settle: () => { Object.assign(st(), { o2: Math.max(st().o2, 5.2), water: Math.max(st().water, 38), bunks: true, batteryCap: Math.max(st().batteryCap, 54) }); sv().food = Math.max(sv().food, 12); st().panels.forEach(p => { p.up = 1; }); } },

    { id: 'burn', title: 'Go or no go', sol: 224, steps: [
      { id: 'wait', text: 'Sleep through to Sol 224', at: () => 'bed', done: () => G.time.sol >= 224, skipTo: { sol: 224, hour: 9 } },
      { id: 'answer', text: 'Answer Wayfarer at the console', at: () => 'console', done: () => !!F().burn, enter: () => G.audio?.music?.('tension') },
    ], end: () => log(F().burn === 'no' ? 'noburn' : 'burn'), settle: () => { F().burn ??= 'go'; } },

    { id: 'landing', title: 'Somewhere flat', sol: 226, steps: [
      { id: 'wait2', text: 'Rest until Wayfarer comes down on Sol 226', at: () => 'bed', done: () => G.time.sol >= 226 || F().burn === 'no', skipTo: { sol: 226, hour: 14.5 } },
      { id: 'place', text: 'Set the beacons round the pad, two at a time', at: () => nearestOf(all(6, i => !S().beacons[i]).map(i => 'beacon_' + i)), n: () => [count(S().beacons, b => b), 6], done: () => S().beacons.every(b => b) || F().burn === 'no', enter: () => { if (F().burn === 'no') return; sv().setStorm(.42, 3); log('landing'); G.audio?.music?.('finale'); } },
      { id: 'back', text: 'Get well back from the pad', at: () => HOME, done: () => dist(PAD) > 48 || F().burn === 'no', enter: () => { if (F().burn !== 'no') say('beacons'); } },
      { id: 'watch', text: 'Watch the sky', at: () => PAD, done: () => !!F().landed || F().burn === 'no', enter: () => { if (F().burn !== 'no') { S().landing = -14; say('incoming', .5); emit('cine', { id: 'landing', pos: PAD }); } } },
      { id: 'greet', text: 'Go and say hello', at: () => PAD, done: () => dist(PAD) < 13 || F().burn === 'no' },
    ], end: () => {}, settle: () => { S().beacons = [1, 1, 1, 1, 1, 1]; F().landed = 1; } },
  ];
  for (const v of PLACES) v.pos = at(v.at);
  M.list = MISSIONS;
  const beaconsHeld = () => inv().total('beacon') + count(S().beacons, b => b);
  const routeIndex = () => { let k = -1; site.route.forEach((p, i) => { if (dist(p) < (i ? 16 : 34)) k = i; }); return k; };

  // ------------------------------------------------------------------ getting ready for six, and what else is worth doing
  M.ready = () => { const s = st(), f = sv().food, ripe = s.planters.findIndex(p => p.g >= .9), down = s.panels.findIndex(p => !p.up); return [
    { id: 'air', text: 'Oxygen in the tank', have: s.o2, need: 5, unit: 'kg', ok: s.o2 >= 4.95, at: 'oxygenator' },
    { id: 'water', text: 'Water in the tank', have: s.water, need: 36, unit: 'litres', ok: s.water >= 35.5, at: clayAtHand() ? 'oven' : 'clay_0' },
    { id: 'food', text: 'Meals on the shelf', have: f, need: 10, unit: '', ok: f >= 10, at: ripe >= 0 ? 'planter_' + ripe : F().pantry === 1 ? 'pantry' : 'console' },
    { id: 'power', text: 'All eight panels up', have: upN(), need: 8, unit: '', ok: upN() >= 8, at: down >= 0 ? 'panel_' + down : 'console' },
    { id: 'beds', text: 'Five bunks', have: s.bunks ? 1 : 0, need: 1, unit: '', ok: !!s.bunks, at: 'workbench' },
  ]; };
  M.readyN = () => count(M.ready(), k => k.ok);
  M.callReady = () => !!F().contact && !F().burn && S().calls < 4 && G.time.sol > S().callSol && G.time.sol < 226 && !isStep('burn', 'answer');
  const D = id => { const p = M.posOf(id); return p ? dist(p) : null; };
  /** optional and upcoming jobs for the Tasks page and the morning card, most useful first */
  M.board = () => {
    if (!S().running || S().idx < 5 || S().ended && !S().endless) return []; const s = st(), out = [], add = (text, id, note) => out.push({ text, note, d: id ? D(id) : null });
    const dusty = count(s.panels, p => p.up && p.dust >= .3), down = 8 - upN(), ripe = count(s.planters, p => p.g >= .9), open = openN(), now = cur()?.id;
    if (open && now !== 'pressure') add('Find and patch the leak', 'breach_' + s.breaches.findIndex(b => b), 'The cabin loses pressure until you do.');
    if (F().tripped) add('Reset the oxygenator', 'oxygenator', 'It makes nothing until you do.');
    if (M.callReady()) add('Call Wayfarer from the console', 'console', 'One call a sol.');
    if (dusty > 1) add(`Brush ${dusty} dusty panels`, null, `The field is making ${Math.round(sv().solarPerSol(0) / Math.max(1, 8 * sv().panelPeak()) * 100)}% of what it could.`);
    if (down && now !== 'power') add(`Stand up ${down} fallen panel${down > 1 ? 's' : ''}`, null, 'About eight kilowatt hours a sol, each.');
    if (ripe) add(`Cut ${ripe} tray${ripe > 1 ? 's' : ''} of mustard`, null, 'One meal a tray. It grows back.');
    if (s.oven.left <= 0 && s.water < 22 && F().cooked) add('Dig and cook more clay', 'clay_0', 'Two litres a bag, six bags to a load.');
    if (step()?.id !== 'pods') for (let i = 0; i < 3; i++) if (!S().pods[i]) add(['Open the nearest cargo pod', 'Open the cargo pod in the south', 'Open the cargo pod in the far east'][i], 'pod_' + i);
    if (cur()?.id !== 'donor' && !F().ampTaken && !inv().total('amp') && !inv().made.relay) add('Find the sounder at Little Bowl', 'sounder', 'The first crew left it there. It has a power amplifier in it.');
    if (S().idx > 7 && !S().found.includes('oldrover')) add('See the old rover', 'oldrover', 'No reason. It is just a long time since it had a visitor.');
    if (F().pantry === 1) add('Dig up the winter pantry', 'pantry', 'Eight meals, if the note is right.');
    if (F().pantry && S().cores.length < 3) add(`Rock cores for Dr Haddad, ${S().cores.length} of 3`, null, 'Lake floor, cliff foot, river gravel.');
    if (!inv().tools.drill && !inv().blocked(inv().RECIPES.find(q => q.id === 'drill'))) add('Build the core drill', 'workbench', 'Twice the clay for each dig.');
    return out.slice(0, 4);
  };

  // things that go wrong, one at a time, on sols that would otherwise be quiet
  const devil = key => { const up = all(8, i => st().panels[i].up); if (up.length < 5) return false; for (const i of [up[1], up[up.length - 2]]) st().panels[i].up = 0; st().panels.forEach(p => { p.dust = p.up ? Math.min(p.dust, .06) : .4; }); sv().applyWorld(); sfx('mast_clank'); emit('warn', { id: 'devil', text: 'Two solar panels are down.', level: 1 }); say(key, .5); return true; };
  const swirl = scale => { try { const c = M.posOf('panel_2'), d = M.posOf('panel_5'), x = (c.x + d.x) / 2, z = (c.z + d.z) / 2; G.fx?.dustDevil?.(x - 34, z - 28, { scale, life: 34, vx: 2.6, vz: 2.2 }); sfx('notify'); } catch { /* optional */ } };
  const byDay = () => G.time.hour > 10.3 && G.time.hour < 15.5 && (G.env?.dust ?? 0) < .3 && Math.hypot(G.player.pos.x, G.player.pos.z) < 260;
  const INC = [
    { id: 'devil1', sol: 215, awake: 1, when: byDay, pre: () => swirl(1.1), go: () => devil('devil1') },
    { id: 'trip1', sol: 216, go: () => { if (!st().oxygenatorOk || !st().on.oxygenator) return false; st().on.oxygenator = false; F().tripped = 1; say('stacktrip', 1.5); return true; } },
    { id: 'leak1', sol: 220, when: () => F().contact, go: () => { if (openN()) return false; st().breaches[2] = .25; if (inv().reach('patch') < 1 && inv().reach('polymer') < 1) inv().store.polymer = 1; sfx('alarm_low'); say('leak1', 1.5); return true; } },
    { id: 'devil2', sol: 222, awake: 1, when: () => F().contact && byDay(), pre: () => swirl(1.4), go: () => devil('devil2') },
  ];
  let incT = null; const calm = () => S().idx >= 6 && !['storm', 'below', 'signal', 'landing'].includes(cur()?.id) && !isStep('burn', 'answer') && G.time.sol < 224;
  function incidents(waking, el = 0) {
    if (!calm() || S().ended) return; if (incT) { if ((incT.t -= el) <= 0) { const k = incT.k; incT = null; if (k.go()) sv().applyWorld(); } return; }
    for (const k of INC) { if (F()['inc_' + k.id] || G.time.sol < k.sol || !!k.awake === !!waking || (k.when && !k.when())) continue; F()['inc_' + k.id] = 1; if (k.pre) { k.pre(); incT = { k, t: 13 }; } else if (k.go()) sv().applyWorld(); return; }
  }

  const POD = [
    { ration: 5, polymer: 3, cable: 2, cell: 2, water: 10 },
    { dish: 1, board: 1, alloy: 4, cell: 3 },
    { lamp: 6, cell: 5, alloy: 3, cable: 2, bottle: 2 },
  ];
  function openPod(i, quiet) {
    S().pods[i] = 1; const v = inv();
    for (const [k, n] of Object.entries(POD[i])) {
      if (k === 'water') { st().water = Math.min(st().waterCap, st().water + n); continue; }
      if (k === 'ration') { v.store.ration = (v.store.ration || 0) + n; continue; }
      if (quiet) v.store[k] = (v.store[k] || 0) + n; else if (['dish', 'board', 'bottle'].includes(k) || !v.roverNear()) v.add(k, n, { force: true, quiet: true }); else v.bed[k] = (v.bed[k] || 0) + n;
    }
    if (!quiet) emit('haul', { title: `Pod ${i + 1}`, items: POD[i] });
  }

  // ------------------------------------------------------------------ interactables
  const own = new Map(), bound = new Map();
  const cur = () => MISSIONS[S().idx], step = () => cur()?.steps[S().step];
  const isStep = (m, s) => cur()?.id === m && (!s || step()?.id === s);
  const reachedMission = id => S().idx >= MISSIONS.findIndex(m => m.id === id);
  const tellable = () => !!F().answered && !!F().contact && !F().told && !F().kept && !F().burn && !isStep('burn', 'answer');
  const ACT = {
    self_patch: { label: () => isStep('airburst', 'seal') ? 'Seal the glove' : null, hold: 1.8, anim: 'glove', radius: 2.2, use() { if (inv().count('patch')) inv().remove('patch'); sv().s.integrity = 100; sfx('patch'); } },
    workbench: { label: () => 'Workbench', use: () => emit('ui', { open: 'bench' }) },
    console: { label: () => isStep('burn', 'answer') ? 'Answer Wayfarer' : tellable() ? 'Tell Wayfarer about downstairs' : M.callReady() ? 'Call Wayfarer' : 'Station console', use() { if (tellable()) return emit('ui', { open: 'radio', script: 'below' }); if (isStep('burn', 'answer')) emit('ui', { open: 'radio', script: 'burn' }); else if (M.callReady()) emit('ui', { open: 'radio', script: 'call_' + S().calls }); else { F().console = 1; emit('ui', { open: 'wrist', tab: 'station' }); } } },
    bed: { label: () => 'Bunk', use: () => emit('ui', { open: 'sleep' }) },
    locker: { label: () => reachedMission('knock') && !F().listener ? 'Take the listener' : 'Suit locker', use() { if (reachedMission('knock') && !F().listener) { inv().add('listener'); flag('listener'); sfx('zip'); return; } emit('ui', { open: 'wrist', tab: 'pack' }); } },
    water_tank: { label: () => `Water tank, ${st().water.toFixed(0)} litres`, use: () => emit('ui', { open: 'wrist', tab: 'station' }) },
    battery: { label: () => 'Power board', use() { F().console = 1; emit('ui', { open: 'wrist', tab: 'station' }); } },
    oxygenator: { label: () => !st().oxygenatorOk ? (inv().reach('gasket') ? 'Fit the gasket' : 'Oxygenator needs a cell gasket') : st().on.oxygenator ? 'Stop the oxygenator' : F().tripped ? 'Reset the breaker' : 'Start the oxygenator', hold: () => st().oxygenatorOk ? .5 : inv().reach('gasket') ? 3.2 : 0, anim: 'interact',
      use(it) { if (st().oxygenatorOk) { const on = sv().toggle('oxygenator'); F().tripped = 0; sfx(on ? 'power_up' : 'power_down', { pos: it.pos }); return; } if (!inv().reach('gasket')) return toast('A cell gasket. One polymer sheet at the workbench.'); inv().take('gasket'); st().oxygenatorOk = true; st().on.oxygenator = true; sfx('power_up', { pos: it.pos }); say('oxyok', 1.2); log('oxygen'); sv().applyWorld(); } },
    oven: { label: () => { const o = st().oven, bags = clayAtHand(); if (o.left > 0) return st().on.oven ? `Oven is cooking, ${o.left.toFixed(1)} h left` : 'Start the oven'; return bags ? `Load ${Math.min(6, bags)} bag${bags > 1 ? 's' : ''} of clay` : 'The oven wants clay'; }, hold: () => st().oven.left > 0 || !clayAtHand() ? 0 : 2.4, anim: () => st().oven.left > 0 || !clayAtHand() ? 'press' : 'load', touch: () => { const p = own.get('oven').pos; return { x: p.x, y: p.y + (st().oven.left > 0 || !clayAtHand() ? .2 : .65), z: p.z }; },
      use(it) { const o = st().oven, n = Math.min(6, clayAtHand()); if (o.left > 0) { if (!st().on.oven) { st().on.oven = true; sfx('power_up', { pos: it.pos }); } else toast('Leave it be. Water goes straight to the station tank.'); return; } if (!n) return toast('Hydrated clay, twenty kilos to the bag. The map marks the beds.'); takeClay(n); o.bags = n; o.left = 3; st().on.oven = true; sfx('drop', { pos: it.pos }); sfx('power_up', { pos: it.pos, delay: .6 }); say('oven', .8); F().cooked = 1; sv().stats.clay += n * 20; sv().applyWorld(); } },
    mast: { label: () => 'Cut salvage from the mast', hold: 3.4, anim: 'weld', touch: { x: -17.6, y: .9, z: -9.02 }, /* a strut a little way up the fallen truss */ use(it) { const v = inv(); if (v.mass() + 3 > v.capacity) return toast('Pack is full. Stow it indoors first.'); v.add('alloy', 1); v.add('polymer', 1); sfx('mast_clank', { pos: it.pos }); } },
    link: { label: () => isStep('storm', 'link') ? 'Run the cable to the station' : null, hold: 3.4, anim: 'draw', radius: 3.4, touch: muleSide, use(it) { const r = G.rover, pct = r?.battery ?? 60; const give = Math.max(9, pct / 100 * 20); st().battery = Math.min(st().batteryCap, st().battery + give); if (r) r.battery = Math.max(12, pct - 55); st().linked = true; st().blackout = false; sfx('breaker', { pos: it.pos }); toast(`The Mule gave ${give.toFixed(0)} kilowatt hours.`); sv().applyWorld(); } },
    sounder_cell: { at: { x: SOUNDER.x - 1.5, z: SOUNDER.z + .9 }, label: () => (F().ampTaken || inv().made.relay) && !F().cellsTaken && S().idx > 5 ? 'Take the last three cells' : null, hold: 3.2, anim: 'gather', grips: k => G.setpieces?.grips?.('sounder_cell', k), radius: 2.6, touch: () => ({ x: SOUNDER.x - .75, y: 0, z: SOUNDER.z + 1.33 }), use(it) { F().cellsTaken = 1; inv().add('cell', 3, { force: true }); sfx('power_down', { pos: it.pos }); say('ampcell', .5); } },
    sounder: { at: SOUNDER, label: () => F().ampTaken || inv().made.relay || inv().total('amp') ? null : F().pinged ? 'Take the power amplifier' : reachedMission('donor') ? 'Fire the sounder' : null, hold: () => F().pinged ? 4.2 : 1.2, anim: () => F().pinged ? 'operate' : 'press', radius: 3, use(it) {
      if (!F().pinged) { F().pinged = 1; ping(it.pos); return; }
      F().ampTaken = 1; inv().add('amp', 1, { force: true }); sfx('pickup'); } },
    pantry: { at: PANTRY, label: () => F().pantry === 1 ? 'Dig up the pantry' : null, hold: 3.6, anim: 'scoop', go: true, radius: 3, use(it) { F().pantry = 2; inv().store.ration = (inv().store.ration || 0) + 8; inv().add('cell', 1, { force: true }); fx('dust', it.pos); sfx('drop', { pos: it.pos }); say('pantry', .4); log('pantry'); emit('haul', { title: 'Winter pantry', items: { ration: 8, cell: 1 } }); } },
    oldrover: { label: () => S().found.includes('oldrover') ? null : 'Look at the old rover', hold: .6, anim: 'touch', radius: 3.4, use: () => find(PLACES.find(p => p.look)) },
    relay_site: { label: () => inv().count('relay') && !F().relayUp ? 'Set up the relay' : null, hold: 4, anim: 'kneel', stand: .85, radius: 3.4, previewAt: .14, preview: on => emit('preview', { id: 'relay_site', on }), use(it) { inv().remove('relay'); F().relayUp = 1; sfx('mast_clank', { pos: it.pos }); fx('dust', it.pos); } },
    dish: { label: () => F().relayUp ? (F().aligned && !F().contact ? 'Answer Wayfarer' : F().contact ? null : 'Aim the dish') : null, anim: 'press', stand: .8, radius: 3.2, use: () => emit('ui', F().aligned ? { open: 'radio', script: 'contact' } : { open: 'dish' }) },
  };
  const clayAtHand = () => inv().count('clay') + (inv().store.clay || 0) + (inv().roverHome() ? inv().bed.clay || 0 : 0);
  const takeClay = n => inv().take('clay', n);
  const lie = Array(8).fill(null), okAt = i => ({ x: -12 + (i % 4) * 8, z: i < 4 ? -28 : -36 }), fallen = i => { // how to lift this one: which edge, from where. Worked out once it has come to rest, kept while it is in the hands
    if (lie[i] && ((G.world?.state?.['panel_' + i] ?? '') !== 'scattered' || lie[i].n++ < 20)) return lie[i]; const p = own.get('panel_' + i).pos; let L = null; try { L = G.controller?.tasks?.panelPlan?.(i, okAt(i)) ?? null; } catch (e) { console.warn(e); } L ??= { x: p.x, y: p.y, z: p.z, r: 2.1, spot: null, at: p }; L.n = 0; return lie[i] = L; };
  for (let i = 0; i < 8; i++) ACT['panel_' + i] = {
    label: () => { const p = st().panels[i]; return !p.up ? 'Stand the panel up' : p.dust > .18 ? `Brush the panel, ${Math.round(p.dust * 100)}% covered` : null; }, hold: () => st().panels[i].up ? 1.9 : 2.6, anim: () => st().panels[i].up ? 'brush' : 'raise', radius: 3,
    // a fallen panel starts to move when it is gripped, and lies down again if it is let go
    spot: () => st().panels[i].up ? null : fallen(i).spot, around: () => st().panels[i].up ? null : fallen(i), grips: k => { if (k.rec.name === 'raise' && lie[i]?.e) G.controller.tasks.panelGrip(i, lie[i], k); }, touch: () => { if (!st().panels[i].up) return fallen(i).at; const p = own.get('panel_' + i).pos, q = G.player.pos, dz = Math.max(-.9, Math.min(.9, (q.z - p.z) * .45)); return { x: p.x, z: p.z, y: p.y - 1.05 + .97 - .53 * dz + .27 }; }, /* the glass slopes: low edge to the north */ previewAt: () => st().panels[i].up ? .55 : .37, preview: on => { if (!on) return sv().applyWorld(); const up = st().panels[i].up; G.world?.setState?.('panel_' + i, 'ok'); if (!up) G.controller?.tasks?.panelGhost?.(okAt(i)); },
    use(it) { const p = st().panels[i]; if (!p.up) { p.up = 1; p.dust = .12; sfx('mast_clank', { pos: it.pos }); fx('dust', it.pos); } else { p.dust = 0; } sv().stats.panels++; sv().applyWorld(); } };
  for (let i = 0; i < 3; i++) ACT['breach_' + i] = {
    label: () => !st().breaches[i] ? null : inv().reach('patch') ? 'Patch the breach' : 'Breach. Needs a patch kit', hold: () => inv().reach('patch') ? 2.6 : 0, anim: () => inv().reach('patch') ? 'patch' : 'press', radius: 2.4, previewAt: .22, preview: on => on ? G.world?.setState?.('breach_' + i, 'patched') : sv().applyWorld(),
    use(it) { if (!inv().reach('patch')) return toast('No patch kits left. One polymer sheet makes two at the workbench.'); inv().take('patch'); st().breaches[i] = 0; const n = 3 - openN(); if (S().idx <= 1) say('patched' + n, .4); sv().applyWorld(); } };
  for (let i = 0; i < 6; i++) ACT['planter_' + i] = {
    label: () => { const p = st().planters[i]; if (p.g >= .9) return 'Harvest mustard greens'; if (p.g > 0 || !reachedMission('mustard')) return null; return st().breaches[1] ? 'Too thin in here to plant' : st().water < .7 ? 'Not enough water to rinse the soil' : 'Rinse and replant'; },
    hold: 2.3, anim: 'tend', radius: 1.7, previewAt: .04, preview: on => { const p = st().planters[i]; if (on && p.g < .9 && !st().breaches[1] && st().water >= .7) sfx('water_pour', { pos: own.get('planter_' + i).pos, vol: .7 }); }, // rinse, dig, set
    use(it) { const p = st().planters[i], q0 = st().planters[i ^ 1]; if (p.g >= .9) { let n = 0; for (const q of [p, q0]) if (q.g >= .9) { q.g = .25; sv().food++; n++; } toast(n > 1 ? 'Two meals of greens. They grow back.' : 'One meal of greens. It grows back.'); sfx('pickup'); } else if (!st().breaches[1] && st().water >= .7) { for (const q of [p, q0]) if (!(q.g > 0) && st().water >= .7) { st().water -= .6; q.g = .35; q.health = 1; } if (st().planters.every(q => q.g > 0) && !isStep('storm')) st().on.greenhouse = true; sfx('place', { pos: it.pos, vol: .5 }); say('plant1'); } sv().applyWorld(); } };
  site.clay.forEach((c, i) => { ACT['clay_' + i] = { at: c, label: () => reachedMission('water') ? 'Dig clay' : null, hold: () => inv().tools.drill ? 2.4 : 3, anim: () => inv().tools.drill ? 'drill' : 'scoop', radius: 4.5,
    use(it) { const v = inv(); let got = 0; for (let k = 0; k < (v.tools.drill ? 6 : 3); k++) if (v.add('clay', 1)) got++; if (!got) return toast(G.rover ? 'Nowhere to put it. Park the Mule close and it goes in the bed.' : 'The pack is full.'); sfx('drop', { pos: it.pos }); say('clay1'); if (v.total('clay') >= 3) say('clay3', .6); } }; });
  const grip = i => { const d = G.props?.placed?.['pod_' + i]?.getObjectByName?.('pod_door'), p = own.get('pod_' + i).pos; return d ? d.localToWorld(V(-.95, 0, .16)) : { x: p.x + .01, y: p.y, z: p.z }; };
  site.pods.forEach((p, i) => { ACT['pod_' + i] = { at: p, label: () => S().pods[i] ? null : 'Open the cargo pod', hold: 2.6, anim: 'operate', radius: 2.7, door: i, around: { x: p.x, z: p.z, r: 1.95 }, touch: () => grip(i), spot: () => { const h = grip(i), d = own.get('pod_' + i).pos, c = Math.atan2(d.x - p.x, d.z - p.z), g = Math.atan2(h.x - p.x, h.z - p.z), a = c + Math.sign(Math.sin(g - c)) * .66; return { x: p.x + Math.sin(a) * 1.76, z: p.z + Math.cos(a) * 1.76 }; }, /* at the handle, out of the way of the door */ use(it) { openPod(i); sfx('airlock_clunk', { pos: it.pos }); fx('dust', it.pos); say('pod' + i, .6); } }; });
  const clearOf = M.clearOf = i => { const p = debrisPos[i], dx = p.x - PAD.x, dz = p.z - PAD.z, l = Math.hypot(dx, dz), r = 15.6 + i % 3 * .7; return { x: PAD.x + dx / l * r, z: PAD.z + dz / l * r }; }; // where it comes down, off the pad. A third of a g makes this possible
  debrisPos.forEach((p, i) => { ACT['debris_' + i] = { at: p, label: () => S().debris[i] && reachedMission('pad') ? 'Heave it clear' : null, hold: 2.4, anim: 'heave', grips: k => G.setpieces?.grips?.('debris_' + i, k), radius: 2.6, away: () => Math.atan2(clearOf(i).x - G.player.pos.x, clearOf(i).z - G.player.pos.z), use() { S().debris[i] = 0; sfx('gasp', { vol: .35 }); say('debris'); } }; });
  for (let i = 0; i < 6; i++) ACT['beacon_' + i] = { at: beaconPos(i), label: () => isStep('landing', 'place') && !S().beacons[i] ? (inv().total('beacon') ? 'Set two beacons' : 'No beacon in the pack') : null, hold: 2, anim: 'stake', grips: k => G.setpieces?.grips?.('beacon_' + i, k), radius: 2.4, previewAt: .2, preview: on => emit('preview', { id: 'beacon_' + i, on }), use(it) { const v = inv(); const other = [1, 5, 2, 4, 3].map(k => (i + k) % 6).find(k => !S().beacons[k]); for (const k of [i, other]) { if (k == null || !v.total('beacon')) continue; for (const b of [v.pack, v.bed, v.store]) if (b.beacon) { if (!--b.beacon) delete b.beacon; break; } S().beacons[k] = 1; } sfx('power_up', { pos: it.pos, delay: .3 }); } };
  CORES.forEach(c => { ACT[c.id] = { at: at(c.at), label: () => F().pantry && !S().cores.includes(c.id) ? 'Drill a core' : null, hold: 3.2, anim: 'drill', go: true, radius: 2.8, use(it) { S().cores.push(c.id); inv().add('core', 1, { force: true, quiet: true }); sfx('drop', { pos: it.pos, vol: .5 }); emit('found', c); if (S().cores.length === 1) log('cores'); } }; });
  FINDS.forEach(f => { ACT[f.id] = { at: at(f.at), label: () => S().found.includes(f.id) ? null : f.kind === 'tube' ? 'Pick up the tube' : 'Read the note', hold: .4, anim: 'pickup', radius: 2.4, use: () => find(f) }; });

  // hammer plate and radio pulse together; the ground answers about a second later, and only her boots hear it
  function ping(pos) { const thump = (k, d) => { sfx('land_hard', { vol: k, delay: d }); setTimeout(() => { if (!G.paused) { G.controller?.addTrauma?.(.45 * k, pos); fx('sift', pos); } }, d * 1000); }; say('ping'); thump(1, 0); thump(.35, 1.1); say('pinged', 1.6);
    after(7, () => { knocks(1, 1.1); for (const d of [0, 1.1, 2.2]) after(d + .01, () => G.controller?.addTrauma?.(.3, HOLE)); say('knockback', 3.6); G.audio?.music?.('tension'); });
    after(13, () => { flag('holeOpen'); try { G.hollow?.open?.(); } catch (e) { console.warn(e); } G.controller?.addTrauma?.(.7, HOLE); say('holed', 3.5); page('answer'); }); }

  function find(f) { if (S().found.includes(f.id)) return; S().found.push(f.id); sfx('log'); emit('found', f); }

  function ensure() {
    for (const [id, a] of Object.entries(ACT)) {
      let it = null; try { it = G.world?.get?.(id) ?? null; } catch { it = null; }
      it ??= G.interactables.find(k => k.id === id) ?? null;
      if (!it) {
        const p = a.at ?? ANCHOR[id] ?? (id === 'oldrover' ? site.oldRover : id === 'relay_site' || id === 'dish' ? site.relaySite : [0, -50, 0]);
        const x = p.x ?? p[0], z = p.z ?? (p.length > 2 ? p[2] : p[1]);
        it = { id, pos: V(x, (a.at || !ANCHOR[id] ? gy(x, z) : p[1]) + .9, z), radius: a.radius ?? 2, onUse() {}, mine: true };
        G.interactables.push(it);
      }
      own.set(id, it); bound.set(id, a);
      const get = (k, f) => Object.defineProperty(it, k, { configurable: true, enumerable: true, get: f, set() {} });
      const val = v => typeof v === 'function' ? v() : v;
      get('label', () => a.label() ?? '');
      get('hold', () => val(a.hold) ?? 0);
      if (a.anim) get('anim', () => val(a.anim)); for (const k of ['touch', 'spot', 'around', 'preview', 'away', 'stand', 'go', 'grips']) if (a[k] != null) it[k] = a[k]; if (a.previewAt) get('previewAt', () => val(a.previewAt));
      if (a.door != null) { const o = G.props?.placed?.['pod_' + a.door]; if (o) { const q = o.localToWorld(V(0, 1.2, 1.05)); it.pos.set(q.x, q.y, q.z); } } // the door of the pod, not its middle
      it.enabled = () => S().running && !sv().dead && a.label() != null;
    }
    const r = G.interactables.find(k => k.id === 'rover');
    if (r && !r.gamePatched) { const was = r.enabled; r.gamePatched = true; r.enabled = () => !isStep('storm', 'link') && !isStep('airburst') && was(); own.set('rover', r); }
  }
  M.reached = id => id in F() ? !!F()[id] : MISSIONS.some(m => m.id === id) ? S().running && reachedMission(id) : false;
  M.posOf = id => { if (id == null) return null; if (typeof id === 'object') return id; if (id === 'rover') return G.rover?.pos ?? null; const it = own.get(id) ?? G.interactables.find(k => k.id === id); if (it) return it.pos; const a = ANCHOR[id]; return a ? { x: a[0], y: a[1], z: a[2] } : null; };
  M.use = id => { const a = bound.get(id), it = own.get(id); if (!a || !S().running || sv().dead || a.label() == null) return false; a.use(it); check(); return true; };
  G.events.on('use', d => M.use(d?.id));

  // ------------------------------------------------------------------ flow
  M.current = () => cur() ?? null; M.step = () => S().running && !S().ended ? step() ?? null : null;
  M.objective = () => { const s = M.step(); if (!s) return null; const n = s.n?.(); const target = s.at?.() ?? null; return { id: `${cur().id}.${s.id}`, mission: cur().title, text: typeof s.text === 'function' ? s.text() : s.text, n, unit: s.unit, target, pos: M.posOf(target) }; };
  M.sleepBlock = () => { if (!S().running) return null; if (isStep('burn', 'answer')) return 'Wayfarer is waiting for an answer.'; if (isStep('landing') && G.time.sol >= 226) return 'They are nearly here.'; if (S().idx === 0) return 'Not yet.'; return null; };
  M.skipTo = () => { const k = M.step()?.skipTo; return (typeof k === 'function' ? k() : k) ?? null; };
  function enter() { const s = step(); if (!s) return; s.enter?.(); emit('objective', M.objective()); }
  function advance() {
    const m = cur(), s = S(); s.step++;
    if (s.step < m.steps.length) { sfx('objective'); enter(); return; }
    m.end?.(); s.done.push(m.id); sfx('objective'); emit('mission', { id: m.id, title: m.title, state: 'done' });
    s.idx++; s.step = 0;
    if (s.idx >= MISSIONS.length) return finish();
    emit('mission', { id: cur().id, title: cur().title, state: 'start' }); enter();
    if (sv().s.condition > 50) sv().save?.();
  }
  let guard = 0;
  function check() { if (guard || !S().running || S().ended || sv().dead) return; guard = 1; try { let k = 0; while (step() && step().done() && k++ < 12) advance(); } finally { guard = 0; } }
  function finish() {
    const kind = F().burn === 'no' ? 'alone' : 'landed';
    S().ended = kind; log(F().answered ? 'end2' : 'end'); const E = ENDINGS[kind], extra = [];
    if (kind === 'landed') { const n = M.readyN(); extra.push(COLOUR.ready[n >= 4 ? 2 : n >= 2 ? 1 : 0]); if (COLOUR[F().wish]) extra.push(COLOUR[F().wish]); if (S().cores.length) extra.push(COLOUR.core); }
    if (F().grandad && kind === 'landed') extra.push(COLOUR.grandad);
    if (F().pinged && !F().answered) extra.push(COLOUR.sounder);
    if (F().answered) extra.push(kind === 'alone' ? COLOUR.neighbour : F().told ? COLOUR.told : COLOUR.kept);
    emit('ending', { kind, title: E.title, lines: [...E.lines, ...extra], stats: M.stats() });
  }
  M.continueEndless = () => { S().endless = true; S().ended = S().ended ?? 'landed'; sv().setStorm(.08, 4); G.audio?.music?.('calm'); sv().save(); };
  M.stats = () => ({ ...sv().stats, sols: G.time.sol - 140, found: S().found.length + S().life.length, finds: FINDS.length + PLACES.length + LORE.SPECIES.length, life: S().life.length, cores: S().cores.length, ready: M.readyN(), difficulty: sv().diff.name, crafted: Object.values(inv().made).reduce((a, b) => a + b, 0) });
  M.signal = (name, v = 1) => { // from the UI
    if (name === 'aligned') { F().aligned = 1; say('lock'); emit('fxAligned'); }
    if (name === 'contact') { F().contact = 1; S().callSol = G.time.sol; }
    if (name === 'call') { S().calls++; S().callSol = G.time.sol; if (['stack', 'solar', 'lamps'].includes(v)) st().perk = { ...st().perk, [v]: 1 }; if (['orange', 'bread', 'hatch'].includes(v)) F().wish = v; if (S().calls === 2) F().pantry ??= 1; sv().applyWorld(); }
    if (name === 'below') { flag(v === 'tell' ? 'told' : 'kept'); page(v === 'tell' ? 'told' : 'kept'); }
    if (name === 'burn') F().burn = v;
    check();
  };
  /** km and light seconds to the ship, three kilometres a second of closing speed */
  M.range = () => { const sols = Math.max(.02, 226 - G.time.sol - (G.time.hour - 14.5) / 24); const km = sols * 88775 * 3.1 + 9000; return { km, delay: Math.max(.4, km / 299792) }; };
  M.fill = t => { const r = M.range(); return t.replace(/\{(\w+)\}/g, (_, k) => ({ dist: (r.km / 1e6).toFixed(1), delay: r.delay.toFixed(1), press: st().pressure.toFixed(0), water: st().water.toFixed(0), air: st().o2.toFixed(1) })[k] ?? ''); };

  G.events.on('slept', r => {
    if (r.to > r.from || r.hours >= 5) { const k = F().awaitSleep; if (k) { F()['slept_' + k] = 1; F().awaitSleep = null; } }
    if (r.to > r.from) { const m = LOG[cur()?.id]; emit('chapter', { sol: r.to, title: null, text: (F().answered ? POOL_AFTER : reachedMission('donor') ? POOL_KNOCK : POOL)[r.to % 5], sleep: r }); }
    if (r.to > r.from && r.hours < 26) incidents(true); check();
  });
  G.events.on('chapter', () => {});
  G.events.on('itemUsed', id => { if (id === 'chocolate') say('choc', .5); });
  G.events.on('wilt', () => say('wilt')); G.events.on('crafted', c => { if (c.id === 'bunks') say('bunks', .6); });
  G.events.on('roverEnter', () => { F().drove = 1; say('mule', .5); check(); });
  G.events.on('oven', d => { say('ovendone'); toast(`${d.litres} litres to the station tank.`); });

  M.newGame = (difficulty = 'survivor') => {
    M.state = blank(); S().running = true;
    G.time.sol = 212; if (!G.params?.has?.('hour')) G.time.hour = 13.4;
    sv().reset(difficulty); sv().tutorialFloor = difficulty === 'brutal' ? 5 : 14;
    if (G.rover?.place) try { G.rover.place(14, 16, 0); G.rover.battery = 82; } catch (e) { console.warn(e); }
    later.length = 0; ensure(); sv().applyWorld();
    const x = -11, z = 34; try { G.player?.teleport?.(x, gy(x, z), z, Math.atan2(-x, -z + 9)); } catch (e) { console.warn(e); }
    emit('newgame', { difficulty, spawn: { x, z } }); emit('missionsReset'); page('left'); log('wake'); enter(); sv().checkpoint?.('start');
  };

  // ------------------------------------------------------------------ the other story: what is under the floor, and what else is out there
  /** the current mystery, shown quietly under the objective: {text, pos?} or null */
  M.lead = () => {
    if (!S().running || S().ended && !S().endless || !reachedMission('water')) return null; const f = F(), c = cur()?.id, h = G.time.hour, dark = h > 17.6 || h < 5.6; if (['storm', 'signal', 'below', 'knock', 'burn', 'landing'].includes(c)) return null;
    if (G.hollow?.enter && f.holeOpen && !f.answered) return { id: 'hole', text: 'Something under Little Bowl knocked back', pos: HOLE };
    if (G.explore?.jet && !f.jet) return { id: 'heron', text: 'Ruiz left something for you at the Heron', pos: HERON };
    if (G.life?.nearest && !alive('lantern')) return dark ? { id: 'lantern', text: 'Lights by the ripples. Walk, lamp off', pos: { x: -48, z: -88 } } : { id: 'lantern', text: 'Something by the ripples wakes at dusk' };
    if (G.companion?.toggle && !f.grandad && inv().total('cell') >= 2) return { id: 'grandad', text: 'Two cells might wake the old rover', pos: site.oldRover };
    if (G.life?.nearest && !alive('skimmer')) return dark ? { id: 'skimmer', text: 'Something small is running about on the ripples', pos: { x: -70, z: -52 } } : { id: 'skimmer', text: 'Tracks on the ripples. Come back at night with a lamp' };
    return null;
  };
  G.events.on('listen', () => { if (!S().running) return; F().listened = (F().listened || 0) + 1; check(); });
  G.events.on('specimen', d => {
    const k = LORE.SPECIES.find(q => q.id === d?.id); if (!S().running || !k || alive(k.id)) return; S().life.push(k.id); emit('caption', { text: k.say, key: 'life_' + k.id, delay: .6 }); emit('recorded', { id: k.id });
    if (S().life.length === LORE.SPECIES.length) say('allsix', 9); check(); if (sv().s.condition > 50 && !G.hollow?.active) sv().save?.(); });
  G.events.on('site', d => {
    if (!S().running) return; const f = F();
    if (d.id === 'heron' && d.part === 'card' && !f.ruiz) { f.ruiz = 1; page('ruiz'); inv().add('chocolate', 1, { force: true }); emit('caption', { text: LORE.PAGES.ruiz[1], key: 'ruiz', dur: 15 }); }
    if (d.id === 'heron' && d.part === 'jet' && !f.jet) { inv().add('jet'); flag('jet'); say('jet', .6); }
    if (d.id === 'heron' && d.part === 'cell' && !f.heronCell) { flag('heronCell'); st().batteryCap += 12; st().battery += 12; say('heroncell', .5); toast('Twelve more kilowatt hours in the station bank.'); }
    if (d.id === 'splinter') { flag('splinter'); page('splinter'); } check(); });
  G.events.on('hollow', d => {
    if (d.phase === 'enter') G.player?.setLamps?.(true); // nobody climbs down a hole in the dark
    if (!S().running) return; if (d.phase === 'enter') { if (!F().hollowSeen) say('hollow', 2); flag('hollowSeen'); G.audio?.music?.(F().answered ? 'wonder' : 'hollow'); }
    if (d.phase === 'exit') { G.audio?.music?.(null); if (F().answered && !F().brine) { F().brine = 1; st().water = Math.min(st().waterCap, st().water + 16); emit('haul', { title: 'Clean brine from the Hollow', items: { water: 16 } }); } }
    if (d.phase === 'answered' && !F().answered) { flag('answered'); page('below'); say('hello', 4); } check(); });
  G.events.on('grandad', d => { if (d?.state !== 'awake' || F().grandad) return; flag('grandad'); page('grandad'); say('grandad', 2); if (!S().found.includes('oldrover')) S().found.push('oldrover'); check(); });

  // ------------------------------------------------------------------ frame
  let acc = 0, sayT = 0;
  M.update = dt => {
    if (!dt || !S().running || sv().dead) return;
    const p = G.player?.pos; if (!p) return;
    const self = own.get('self_patch'); if (self?.mine) self.pos.set(p.x, p.y + 1.15, p.z);
    const lk = own.get('link'); if (lk?.mine) { const r = G.rover?.pos ?? { x: 10, y: 0, z: 12 }; lk.pos.set(r.x, r.y + 1, r.z); }
    if (S().landing != null) { S().landing += dt; if (S().landing > 8 && !F().landed) { F().landed = 1; S().landing = 8.01; emit('touchdown'); } }
    for (let i = later.length - 1; i >= 0; i--) if ((later[i].t -= dt) <= 0) later.splice(i, 1)[0].f();
    if ((acc += dt) < .2) return; const el = acc; acc = 0; sayT += el;
    step()?.tick?.(); incidents(false, el); check(); if (S().ended && !S().endless) return;
    if (G.time.sol !== S().lastSol) { S().lastSol = G.time.sol; if (!sv().sleeping) emit('chapter', { sol: G.time.sol, text: null }); }
    if (F().pinged && !F().holeOpen && !later.length) flag('holeOpen'); // a save between the knock and the collapse
    if (reachedMission('water') && !S().pages.includes('heron') && dist(HERON) < 22) { page('heron'); say('heronsite'); }
    // ambient remarks
    const h = G.time.hour, out = !sv().indoors, dust = G.env?.dust ?? 0;
    if (S().idx > 0 && out && dust < .4) { if (h > 17.35 && h < 18.3) say('sunset'); if (h > 19.5) { say('night'); say('lamp', 6); } if (G.fx?.devils?.some?.(d => Math.hypot((d.pos?.x ?? 1e9) - p.x, (d.pos?.z ?? 0) - p.z) < 160)) say('devil'); }
    for (const v of PLACES) if (!v.look && !S().found.includes(v.id)) { const q = at(v.at); if (q && dist(q) < (v.id === 'view_3' ? 24 : 32) && !sv().seated) find(v); }
    // the deadline
    if (!F().contact && sv().difficulty !== 'story') {
      const left = (224 - G.time.sol) * 24 + 12 - h;
      if (left < 48 && !F().warn48) { F().warn48 = 1; emit('warn', { id: 'burn', text: 'Two sols until Wayfarer decides. The relay has to be up before noon on Sol 224.', level: 2 }); }
      if (left < 12 && !F().warn12) { F().warn12 = 1; emit('warn', { id: 'burn', text: 'Hours left until the burn decision.', level: 3 }); }
      if (left <= 0 && !S().missed) { S().missed = true; sv().dead = 'missed'; emit('death', { cause: 'missed' }); }
    }
    if (isStep('burn', 'answer') && h > 12 && !F().nagged) { F().nagged = 1; emit('warn', { id: 'burn2', text: 'Wayfarer is on the station radio, waiting.', level: 2 }); }
  };

  // ------------------------------------------------------------------ save, test hooks
  M.save = () => JSON.parse(JSON.stringify({ ...S(), at: cur()?.id ?? 'end' }));
  M.load = d => { M.state = { ...blank(), ...JSON.parse(JSON.stringify(d ?? {})), running: true, landing: null }; S().missed = false; later.length = 0;
    const was = S().at; if (was) S().idx = was === 'end' ? MISSIONS.length : Math.max(0, MISSIONS.findIndex(m => m.id === was)); else { if (S().idx >= 12) S().idx++; if (S().idx >= 4) { S().idx++; const k = MISSIONS.find(m => m.id === 'knock'); k.settle(); } } // saves from before the knock
    if (cur()) S().step = Math.min(S().step, cur().steps.length - 1); ensure(); const s = step(); if (s?.id === 'watch') s.enter(); emit('missionsReset'); emit('objective', M.objective()); };
  M.debug = {
    list: () => MISSIONS.flatMap(m => m.steps.map(s => `${m.id}.${s.id}`)),
    /** jump to a mission (or mission.step) with everything before it settled */
    goto(id) {
      const [mid, sid] = String(id).split('.'), i = MISSIONS.findIndex(m => m.id === mid); if (i < 0) throw new Error('no mission ' + id);
      const d = sv().difficulty; M.state = blank(); S().running = true; later.length = 0; sv().reset(d); ensure();
      for (let k = 0; k < i; k++) { S().idx = k; MISSIONS[k].settle?.(); S().done.push(MISSIONS[k].id); }
      S().idx = i; S().step = Math.max(0, MISSIONS[i].steps.findIndex(s => s.id === sid)); if (!sid) S().step = 0;
      const sol = MISSIONS[i].sol; G.time.sol = sol; S().lastSol = sol; G.time.hour = i ? 8 : 13.4;
      if (i > 0) { Object.assign(sv().s, { o2: 100, power: 100, warmth: 100, energy: 80, water: 90, rest: 95, integrity: 100, condition: 100 }); st().o2 = Math.max(st().o2, 3); }
      sv().applyWorld(); emit('missionsReset'); enter(); return M.objective();
    },
    complete() { const m = cur(); if (!m) return null; m.settle?.(); S().step = m.steps.length - 1; guard = 1; advance(); guard = 0; sv().applyWorld(); return M.objective(); },
    say, log, find, get state() { return S(); },
  };
  G.events.on('ready', ensure); // always: setpieces.js puts tubes, debris and beacons where these say, and it builds on this event
  return M;
}
