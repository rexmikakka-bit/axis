// Comparing two saved fits: the stats that differ, and what is fitted differently.
//
// Same idea as compare.js does for modules: show the SUBTRACTION, not two tables. Two fits of one
// family usually differ in two or three modules and a handful of stats, and that short list is the
// answer. Two unrelated fits differ in nearly everything, so the list is also built to stay readable
// then: rows under half a percent apart are dropped, and statSections() marks only the headline
// section open when there is a lot to show (see HEADLINE_LIMIT).
//
// Each fit is calculated AS SAVED: its own pilot, implants, boosters, drones and fighters. Nothing
// the open session adds (projected fits, command bursts, the target profile) applies to either side,
// so the comparison reads the same whichever fit you happen to have open.
//
// React-free on purpose: `regression.test.mjs` runs under Node and cannot import .jsx.
import { calcFitStats, isT3Cruiser, t3cSlotLayout, tidByName } from '../calc.js';
import { lookupShip } from './core.js';

/** The hull record calcFitStats wants; a T3 cruiser's layout comes from its subsystems. */
function hullFor(ship, fit) {
  let sh = lookupShip(ship) ?? { name: ship, typeID: tidByName(ship) };
  if (isT3Cruiser(sh.name)) {
    const l = t3cSlotLayout((fit.slots?.subsystems ?? []).filter(x => x?.typeID));
    sh = { ...sh, turrets: l.turrets, launchers: l.launchers, hiSlots: l.hiSlots, medSlots: l.medSlots, lowSlots: l.lowSlots, rigSlots: l.rigSlots };
  }
  return sh;
}

/** A saved fit's stats, on its own pilot and loadout. null when the fit cannot be calculated. */
export function savedFitStats(ship, fit, skills, { factorInReload = false } = {}) {
  try {
    return calcFitStats(hullFor(ship, fit), fit.slots, fit.drones ?? [], skills, {
      implants: fit.implants, boosters: fit.boosters, factorInReload,
      pilotSec: fit.slots?.pilotSec, systemSecurity: fit.slots?.systemSecurity,
      fighters: (fit.fighters ?? []).map(f => ({ name: f.name, qty: f.qty ?? 1, active: f.active, abilities: f.abilities })),
    }) ?? null;
  } catch { return null; }
}

// One stat: where it lives in calcFitStats' result, which way is better, and how to print it.
// `hi`: higher is better. `fmt` names a formatter the sheet owns (number, km, pct, s, ms, gj).
const S = (key, label, get, hi, fmt = 'n') => ({ key, label, get, hi, fmt });
const res = (layer, dmg, name) => S(`${layer}.${dmg}`, `${name}`, cs => cs.resists?.[layer]?.[dmg], true, 'pct');

export const STAT_SECTIONS = [
  { key: 'headline', label: 'Headline', stats: [
    S('dps', 'DPS', cs => cs.totalDps?.total, true),
    S('volley', 'Volley', cs => cs.totalVolley?.total, true),
    S('ehp', 'EHP', cs => cs.totalEHP, true),
    // Stability is its own row type: "Stable 34%" vs "Lasts 2m 14s" is not a subtraction.
    S('cap', 'Capacitor', cs => capScore(cs), true, 'cap'),
    S('speed', 'Max speed', cs => cs.maxVelocityAB, true, 'ms'),
    S('align', 'Align time', cs => cs.exact?.alignTime ?? cs.alignTime, false, 's'),
    S('sig', 'Signature radius', cs => cs.sigRadius, false, 'm'),
    S('lock', 'Lock range', cs => cs.targetRange, true, 'km'),
  ] },
  { key: 'offense', label: 'Offense', stats: [
    S('wdps', 'Weapon DPS', cs => cs.weaponDps?.total, true),
    S('ddps', 'Drone DPS', cs => cs.droneDps?.total, true),
    S('fdps', 'Fighter DPS', cs => cs.fighterDps?.total, true),
    S('wvol', 'Weapon volley', cs => cs.weaponVolley?.total, true),
  ] },
  { key: 'defense', label: 'Defense', stats: [
    S('shieldEHP', 'Shield EHP', cs => cs.shieldEHP, true),
    S('armorEHP', 'Armor EHP', cs => cs.armorEHP, true),
    S('hullEHP', 'Hull EHP', cs => cs.hullEHP, true),
    res('shield', 'em', 'Shield EM'), res('shield', 'th', 'Shield thermal'), res('shield', 'kin', 'Shield kinetic'), res('shield', 'exp', 'Shield explosive'),
    res('armor', 'em', 'Armor EM'), res('armor', 'th', 'Armor thermal'), res('armor', 'kin', 'Armor kinetic'), res('armor', 'exp', 'Armor explosive'),
    res('hull', 'em', 'Hull EM'), res('hull', 'th', 'Hull thermal'), res('hull', 'kin', 'Hull kinetic'), res('hull', 'exp', 'Hull explosive'),
    S('shieldRep', 'Shield repair', cs => cs.shieldRepEhpS, true, 'eps'),
    S('armorRep', 'Armor repair', cs => cs.armorRepEhpS, true, 'eps'),
    S('passive', 'Passive shield regen', cs => cs.passiveShieldRegen, true, 'hps'),
  ] },
  { key: 'capacitor', label: 'Capacitor', stats: [
    S('capCapacity', 'Capacity', cs => cs.capCapacity, true, 'gj'),
    S('capRecharge', 'Recharge time', cs => (cs.capRechargeMs ?? 0) / 1000, false, 's'),
  ] },
  { key: 'navigation', label: 'Navigation', stats: [
    S('baseSpeed', 'Speed (no prop)', cs => cs.maxVelocity, true, 'ms'),
    S('warp', 'Warp speed', cs => cs.warpSpeed, true, 'aus'),
    S('mass', 'Mass', cs => cs.mass, false, 'kg'),
  ] },
  { key: 'targeting', label: 'Targeting', stats: [
    S('scanRes', 'Scan resolution', cs => cs.scanRes, true, 'mm'),
    S('targets', 'Max targets', cs => cs.maxTargets, true),
    S('sensor', 'Sensor strength', cs => cs.sensorStrength, true),
  ] },
  { key: 'fitting', label: 'Fitting', stats: [
    S('cpuFree', 'CPU left', cs => (cs.cpuTotal ?? 0) - (cs.cpuUsed ?? 0), true, 'tf'),
    S('pgFree', 'Powergrid left', cs => (cs.pgTotal ?? 0) - (cs.pgUsed ?? 0), true, 'mw'),
    S('calFree', 'Calibration left', cs => (cs.calTotal ?? 0) - (cs.calUsed ?? 0), true),
    S('cargo', 'Cargo capacity', cs => cs.cargoCapacity, true, 'm3'),
  ] },
];

/**
 * One number that orders capacitor outcomes: a stable fit by the level it holds (1..2), an unstable
 * one by how long it lasts (0..1, longer is closer to stable). Only the ORDER is used, to colour the
 * row; the sheet prints the two real outcomes, never this.
 */
export function capScore(cs) {
  if (!cs) return null;
  if (cs.capStable) return 1 + (cs.capLevel ?? 1);
  const t = cs.capTime ?? 0;
  return t / (t + 600);
}

// Under this, two numbers are the same number: rounding noise, or a difference nobody fits for.
const SAME = 0.005;

function differs(a, b) {
  if (a == null && b == null) return false;
  if (a == null || b == null) return true;
  if (a === b) return false;
  const scale = Math.max(Math.abs(a), Math.abs(b));
  return scale > 1e-9 && Math.abs(a - b) / scale >= SAME;
}

// The headline section alone is open by default once more than this many rows differ in total.
export const HEADLINE_LIMIT = 12;

/**
 * The stats that differ between `a` and `b` (calcFitStats results), by section:
 * [{key, label, open, rows: [{key, label, fmt, a, b, better}]}]. `better` is 'a', 'b' or null, from
 * each stat's direction. Empty sections are dropped. `unchanged` counts the rows left out.
 */
export function statSections(a, b) {
  let unchanged = 0, total = 0;
  const sections = [];
  for (const sec of STAT_SECTIONS) {
    const rows = [];
    for (const st of sec.stats) {
      const va = a ? st.get(a) : null, vb = b ? st.get(b) : null;
      if (!differs(va, vb)) { unchanged++; continue; }
      const better = va == null || vb == null ? null : (vb > va) === st.hi ? 'b' : 'a';
      rows.push({ key: st.key, label: st.label, fmt: st.fmt, a: va, b: vb, better,
        // The cap row prints the real outcomes, which the score cannot give back.
        ...(st.fmt === 'cap' ? { capA: capOutcome(a), capB: capOutcome(b) } : {}) });
    }
    total += rows.length;
    if (rows.length) sections.push({ key: sec.key, label: sec.label, rows });
  }
  const busy = total > HEADLINE_LIMIT;
  for (const s of sections) s.open = !busy || s.key === 'headline';
  return { sections, unchanged, changed: total };
}

/** {stable, level, time} for printing: stable at level (0..1), or runs dry after `time` seconds. */
export function capOutcome(cs) {
  if (!cs) return null;
  return { stable: !!cs.capStable, level: cs.capLevel ?? null, time: cs.capTime ?? null };
}

// ── What is fitted differently ──────────────────────────────────────────────────────────────────

export const COMPARE_RACKS = [
  ['high', 'High slots'], ['mid', 'Mid slots'], ['low', 'Low slots'],
  ['rigs', 'Rigs'], ['subsystems', 'Subsystems'], ['services', 'Services'],
];

// An abyssal module's identity is its roll, not its name: two "Abyssal Stasis Webifier"s with
// different rolls are different modules.
const rollSig = (x) => (x?.mutations && Object.keys(x.mutations).length ? JSON.stringify(x.mutations) : '');

function count(list) {
  const m = new Map();
  for (const x of list) {
    const k = JSON.stringify([x.name, x.variant]);
    const e = m.get(k) ?? { name: x.name, variant: x.variant, label: x.label, n: 0 };
    e.n += x.n ?? 1;
    m.set(k, e);
  }
  return m;
}

/**
 * The difference between two lists of things, each {name, variant, label, n}: `variant` is what can
 * change while the item stays the same item (a loaded charge, a roll). Returns lines of
 * {kind: '+'|'-'|'~', name, n, from, to}; a '~' is the same item whose variant changed, which is how
 * a module that only swapped ammo reads as one line rather than a removal and an addition.
 */
export function listDiff(aList, bList) {
  const A = count(aList), B = count(bList);
  const minus = [], plus = [];
  for (const [k, e] of A) { const d = e.n - (B.get(k)?.n ?? 0); if (d > 0) minus.push({ ...e, n: d }); }
  for (const [k, e] of B) { const d = e.n - (A.get(k)?.n ?? 0); if (d > 0) plus.push({ ...e, n: d }); }
  const lines = [];
  for (const m of minus) {
    for (const p of plus) {
      if (!m.n) break;
      if (p.n && p.name === m.name) {
        const n = Math.min(m.n, p.n);
        lines.push({ kind: '~', name: m.name, n, from: m.label, to: p.label });
        m.n -= n; p.n -= n;
      }
    }
  }
  for (const m of minus) if (m.n) lines.push({ kind: '-', name: m.name, n: m.n, label: m.label });
  for (const p of plus) if (p.n) lines.push({ kind: '+', name: p.name, n: p.n, label: p.label });
  return lines;
}

const rackItems = (fit, sec) => (fit?.slots?.[sec] ?? []).filter(s => s?.typeID && s.type !== 'empty').map(s => {
  const roll = rollSig(s);
  return { name: s.name, variant: `${s.ammo ?? ''}|${roll}|${s.state === 'offline' ? 'off' : ''}`,
    label: { ammo: s.ammo ?? null, rolled: !!roll, offline: s.state === 'offline' } };
});

/**
 * Everything fitted differently between fits `a` and `b`: [{key, label, lines}] for each rack, then
 * drones, fighters, implants and boosters. A group with no difference has no lines; `same` lists
 * those groups' labels, so the sheet can say "Rigs, implants: same" in one line.
 */
export function loadoutDiff(a, b) {
  const groups = [];
  for (const [sec, label] of COMPARE_RACKS) {
    groups.push({ key: sec, label, lines: listDiff(rackItems(a, sec), rackItems(b, sec)), present: !!(a?.slots?.[sec]?.length || b?.slots?.[sec]?.length) });
  }
  const drones = f => (f?.drones ?? []).filter(d => d?.name && d.qty > 0).map(d => ({ name: d.name, variant: rollSig(d), label: { rolled: !!rollSig(d) }, n: d.qty }));
  const fighters = f => (f?.fighters ?? []).filter(x => x?.name).map(x => ({ name: x.name, variant: '', label: {}, n: x.qty ?? 1 }));
  const implants = f => (f?.implants ?? []).filter(i => i?.name && i.name !== '[Empty]').map(i => ({ name: i.name, variant: '', label: {} }));
  const boosters = f => (f?.boosters ?? []).filter(x => x?.name).map(x => ({ name: x.name, variant: '', label: {} }));
  for (const [key, label, of] of [['drones', 'Drones', drones], ['fighters', 'Fighters', fighters], ['implants', 'Implants', implants], ['boosters', 'Boosters', boosters]]) {
    const la = of(a), lb = of(b);
    groups.push({ key, label, lines: listDiff(la, lb), present: !!(la.length || lb.length) });
  }
  return {
    groups: groups.filter(g => g.lines.length),
    same: groups.filter(g => g.present && !g.lines.length).map(g => g.label),
  };
}
