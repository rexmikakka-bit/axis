// build-system-effects.mjs — CCP's own modifiers for the environment effects, from ESI.
//
//     node scripts/build-system-effects.mjs [--dry-run]
//
// Environment effects (wormhole class effects, metaliminal storms, event beacons: group 920 "Effect
// Beacon") arrive in eve.db with an EMPTY modifierInfo, so they would be inert. CCP does publish
// their modifiers, through ESI's public /dogma/effects/{id} endpoint (no login): the same
// {func, domain, operator, modified/modifying attribute, skill or group} shape as every other effect.
// This writes them to src/data/system-effects.json, and the engine runs them through its ordinary
// modifier path (dogma-engine.js _applyEnvironment), so stacking penalties come from CCP's attribute
// data like any other effect's.
//
// ESI drops one thing: the skill or group a filtered modifier applies to. Those are hand-written in
// scripts/system-effect-filters.mjs (FILTERS), keyed by CCP's effect name, as is the one effect ESI
// has no modifiers for at all (WHOLE: the incursion beacons).
//
// Two kinds of beacon need nothing from here:
//   - warfare-buff beacons (Pochven, insurgencies) carry warfareBuffNID/Value attributes, read
//     straight off the beacon like a command burst;
//   - an effect with neither ESI modifiers nor a WHOLE entry is listed under `inert`.
//
// Anything it cannot translate stops the write. An environment effect that quietly does nothing is
// this project's recurring failure mode.

import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { FILTERS, WHOLE } from './system-effect-filters.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const OUT = join(ROOT, 'src', 'data', 'system-effects.json');
const BEACON_GROUP = 920;
const FUNCS = new Set(['ItemModifier', 'LocationModifier', 'LocationGroupModifier', 'LocationRequiredSkillModifier', 'OwnerRequiredSkillModifier']);
const OPERATORS = new Set([-1, 0, 2, 3, 4, 5, 6, 7]);

const types = JSON.parse(readFileSync(join(ROOT, 'src', 'data', 'dogma-types.json'), 'utf8'));
const attrs = JSON.parse(readFileSync(join(ROOT, 'src', 'data', 'dogma-attrs.json'), 'utf8'));
const ids = [...new Set(Object.values(types).filter(t => Number(t?.g) === BEACON_GROUP).flatMap(t => t.e ?? []))].sort((a, b) => a - b);

// Name -> ID, for the hand-written filters. A name that does not resolve is a problem, not a skip.
const ATTR_ID = Object.fromEntries(Object.entries(attrs).map(([id, a]) => [a.n, Number(id)]));
const ATTR_NAME = Object.fromEntries(Object.entries(attrs).map(([id, a]) => [Number(id), a.n]));
const SKILL_ID = {}, GROUP_ID = {};
for (const [id, t] of Object.entries(types)) {
  if (Number(t?.c) === 16 && t.n) SKILL_ID[t.n] = Number(id);
  if (t?.gn && t.g != null) GROUP_ID[t.gn] ??= Number(t.g);
}

const cache = new Map();
async function esi(path) {
  if (cache.has(path)) return cache.get(path);
  const json = await esiFetch(path);
  cache.set(path, json);
  return json;
}
async function esiFetch(path) {
  for (let attempt = 1; ; attempt++) {
    const r = await fetch(`https://esi.evetech.net/latest${path}?datasource=tranquility`);
    if (r.ok || r.status === 404) return r.ok ? r.json() : null;
    if (attempt >= 4) throw new Error(`${path}: HTTP ${r.status}`);
    await new Promise(res => setTimeout(res, 1000 * attempt));
  }
}

// The skill or group a rule names, as one modifierInfo filter per skill (or the one group).
function filtersOf(rule, where) {
  if (rule.group) {
    if (GROUP_ID[rule.group] == null) { problems.push(`${where}: unknown group "${rule.group}"`); return []; }
    return [{ groupID: GROUP_ID[rule.group] }];
  }
  const skills = rule.skills ?? [];
  for (const s of skills) if (SKILL_ID[s] == null) problems.push(`${where}: unknown skill "${s}"`);
  const sids = skills.filter(s => SKILL_ID[s] != null).map(s => SKILL_ID[s]);
  // Several skills are ONE modifier carrying all of them (skillTypeIDs, an Axis extension the engine
  // reads as "requires any"), not one modifier per skill: a Capital Hull Repairer requires both Repair
  // Systems and Capital Repair Systems, and would otherwise be hit twice.
  if (!sids.length) return [];
  return [sids.length === 1 ? { skillTypeID: sids[0] } : { skillTypeIDs: sids }];
}
const SKILL_FUNCS = new Set(['LocationRequiredSkillModifier', 'OwnerRequiredSkillModifier', 'LocationGroupModifier']);

const effects = {}, inert = {}, problems = [];
for (const id of ids) {
  const e = await esi(`/dogma/effects/${id}/`);
  const whole = e?.name && WHOLE[e.name];
  if (!e?.modifiers?.length && !whole) { inert[id] = e?.name ?? 'not a CCP effect'; continue; }
  if (whole) {
    // No modifiers on ESI at all: written out whole in system-effect-filters.mjs.
    effects[id] = whole.flatMap((r, i) => {
      const where = `effect ${id} (${e.name}) rule ${i}`;
      for (const n of [r.attr, r.from]) if (ATTR_ID[n] == null) problems.push(`${where}: unknown attribute "${n}"`);
      const base = { func: r.func, domain: r.domain, operation: r.operation, modifiedAttributeID: ATTR_ID[r.attr], modifyingAttributeID: ATTR_ID[r.from] };
      return r.func === 'ItemModifier' ? [base] : filtersOf(r, where).map(f => ({ ...base, ...f }));
    });
    continue;
  }
  const rules = FILTERS[e.name] ?? [], used = new Set(), seen = new Set();
  effects[id] = e.modifiers.flatMap(m => {
    if (!FUNCS.has(m.func)) problems.push(`effect ${id} (${e.name}): func ${m.func}`);
    if (!OPERATORS.has(m.operator)) problems.push(`effect ${id} (${e.name}): operator ${m.operator}`);
    // The bundle's modifierInfo shape, so the engine reads these exactly as it reads any effect.
    const base = { func: m.func, domain: m.domain, operation: m.operator, modifiedAttributeID: m.modified_attribute_id, modifyingAttributeID: m.modifying_attribute_id };
    if (!SKILL_FUNCS.has(m.func)) return [base];
    // ESI drops the filter. Identical modifiers (one per skill, as CCP writes a two-skill filter)
    // arrive indistinguishable, so they collapse to one and the rule's skill list rebuilds them.
    const key = JSON.stringify(base);
    if (seen.has(key)) return [];
    seen.add(key);
    const attr = ATTR_NAME[m.modified_attribute_id], from = ATTR_NAME[m.modifying_attribute_id];
    const hits = rules.map((r, i) => [r, i]).filter(([r]) => r.attr === attr && (!r.func || r.func === m.func) && (!r.from || r.from === from));
    if (hits.length !== 1) { problems.push(`effect ${id} (${e.name}): ${m.func} ${attr} <- ${from}: ${hits.length} filter rules match (want 1)`); return []; }
    const [rule, i] = hits[0];
    used.add(i);
    if ((m.func === 'LocationGroupModifier') !== !!rule.group) problems.push(`effect ${id} (${e.name}): ${m.func} ${attr} needs a ${m.func === 'LocationGroupModifier' ? 'group' : 'skill'} rule`);
    return filtersOf(rule, `effect ${id} (${e.name}) ${attr}`).map(f => ({ ...base, ...f }));
  });
  rules.forEach((r, i) => { if (!used.has(i)) problems.push(`effect ${id} (${e.name}): filter rule for ${r.attr} matched no modifier`); });
}
// A rule for an effect name no beacon carries is stale, or misspelt.
const names = new Set();
for (const id of ids) names.add((await esi(`/dogma/effects/${id}/`))?.name);
for (const n of [...Object.keys(FILTERS), ...Object.keys(WHOLE)]) if (!names.has(n)) problems.push(`filter rules for "${n}": no beacon effect has that name`);

console.log(`${ids.length} beacon effects: ${Object.keys(effects).length} with CCP modifiers, ${Object.keys(inert).length} without`);
for (const [id, name] of Object.entries(inert)) console.log(`  inert ${id}: ${name}`);
if (problems.length) { console.error(problems.join('\n')); console.error('\nrefusing to write with unresolved problems above.'); process.exit(1); }
if (process.argv.includes('--dry-run')) process.exit(0);

writeFileSync(OUT, JSON.stringify({
  _README: [
    'Generated by scripts/build-system-effects.mjs from ESI /dogma/effects (CCP).',
    'Environment effects (Effect Beacon, group 920): eve.db ships them with no modifierInfo; ESI has them.',
    'effects: effect ID -> modifierInfo, the bundle shape. inert: beacon effects ESI has no modifiers for.',
  ],
  effects, inert,
}, null, 1) + '\n');
console.log(`wrote ${OUT}`);
