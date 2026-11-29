// One booster per slot: the rule the game and pyfa enforce (eos HandledBoosterList). A booster holds
// its slot whether or not it is toggled on. Shared by the phone and desktop add/swap/import paths.
//
// React-free on purpose, like core.js: the regression suite imports it.

import { TYPES, tidByName } from "../calc.js";

// A booster's slot is CCP's `boosterness` (attr 1087), read from the type rather than the saved
// record, which may predate the field. Null for a booster CCP has deleted: it does nothing and
// conflicts with nothing.
export function boosterSlot(b) {
  const rec = TYPES[tidByName(b?.name)];
  const a = rec?.attrs ?? rec?.a ?? {};
  const n = Number(a.boosterness ?? a["1087"]);
  return Number.isFinite(n) ? n : null;
}

// Adding takes the slot from whatever holds it, as pyfa's makeRoom does. Adding the drug that is
// already there changes nothing, so its side-effect choices survive.
export function withBooster(list, booster) {
  const cur = list ?? [];
  if (cur.some(b => b?.name === booster.name)) return cur;
  const slot = boosterSlot(booster);
  if (slot == null) return [...cur, booster];
  const at = cur.findIndex(b => boosterSlot(b) === slot);
  if (at < 0) return [...cur, booster];
  return cur.flatMap((b, i) => i === at ? [booster] : boosterSlot(b) === slot ? [] : [b]);
}

// Swapping one entry for a variation, keeping its id and on/off. A variation can sit in a different
// slot, so it also takes that slot from any other entry.
export function swapBooster(list, id, booster) {
  const cur = list ?? [];
  if (!cur.some(b => b.id === id)) return cur;
  const slot = boosterSlot(booster);
  return cur.flatMap(b => b.id === id ? [{ ...booster, id: b.id, active: b.active }]
    : (b.name === booster.name || (slot != null && boosterSlot(b) === slot)) ? [] : [b]);
}

// For a list that was not built through the above: an import, or a fit saved before the rule. The
// first in a slot wins, as in eos, except that one toggled on beats one toggled off. Returns the same
// array when nothing conflicts, because fits-store diffs by reference.
export function onePerSlot(list) {
  if (!Array.isArray(list) || list.length < 2) return list;
  const winner = new Map();
  for (const b of list) {
    const slot = boosterSlot(b);
    if (slot == null) continue;
    const held = winner.get(slot);
    if (!held || (held.active === false && b.active !== false)) winner.set(slot, b);
  }
  const out = list.filter(b => { const s = boosterSlot(b); return s == null || winner.get(s) === b; });
  return out.length === list.length ? list : out;
}

// The whole library, so a fit only ever used as a projected, command or graph source is covered too.
// Untouched hulls (and an untouched library) keep their identity.
export function libraryOnePerSlot(db) {
  if (!db || typeof db !== "object") return db;
  let out = db;
  for (const [ship, fits] of Object.entries(db)) {
    if (!Array.isArray(fits)) continue;
    let changed = false;
    const next = fits.map(f => {
      const boosters = onePerSlot(f?.boosters);
      if (boosters === f?.boosters) return f;
      changed = true;
      return { ...f, boosters };
    });
    if (!changed) continue;
    if (out === db) out = { ...db };
    out[ship] = next;
  }
  return out;
}
