// Saved fits and settings live ONLY in localStorage (see backup-io.js). Today they carry no schema
// stamp, so the day the fit shape changes, an old saved fit deserializes into the new code and
// crashes on render — and the user sees a blank page and assumes the app ate their fits.
//
// This puts a version stamp on the storage and runs ordered migrations on boot, BEFORE React reads
// any state. It does nothing today (v1 is the current shape); the point is that the FRAMEWORK exists
// so the next shape change ships with a migration instead of a crash.
//
// Pure core (`runMigrations`) is React- and DOM-free so the regression suite can exercise it in Node.

export const SCHEMA_VERSION = 5;
export const SCHEMA_KEY = "pyfa-schema-version";
// Saved fits are `pyfa-*`; app preferences, ESI tokens and graph state were `visviva_*` before the
// rename to Axis and are `axis_*` after it. All three prefixes must be snapshotted, or migration v1
// cannot see the keys it exists to rename.
const DATA_KEY_RE = /^(pyfa|visviva|axis)[-_]/i;
// The shape installs were on before this file existed. An unstamped store holding data is here.
const PRE_VERSIONING_SCHEMA = 1;

// MIGRATIONS[v] upgrades a store from schema version v to v+1. The store is a plain
// { key: rawJSONstring } map; a migration mutates it (edit values, add/delete keys).
//
// RULES:
//   • Append only. Never reorder, renumber, or delete an existing migration — a user can be sitting
//     on ANY past version, and the chain must run cleanly from there to current.
//   • Keep each migration total and defensive: bad/absent data must not throw (a throw here is the
//     exact blank-page failure this file exists to prevent). Wrap JSON.parse in try/catch.
//   • When you change the saved-fit shape, bump SCHEMA_VERSION and push the migration that rewrites
//     old fits into the new shape.
//
// Index 0 (v0 -> v1) is intentionally empty: installs that predate versioning already hold v1-shaped
// data, so migrateLocalStorage() stamps them as v1 without running anything (see below).
export const MIGRATIONS = [
  // (v0 -> v1) baseline — no-op.
  () => {},

  // (v1 -> v2) Visviva -> Axis rename. Preferences, ESI character tokens, open tabs, graph prefs
  // and price caches were all keyed `visviva_*`. Without this an updating user silently loses every
  // preference and gets logged out of ESI, which reads as "the update wiped my settings".
  // An existing `axis_*` key wins: it was written by the new code and is therefore newer.
  (store) => {
    for (const k of Object.keys(store)) {
      if (!/^visviva[-_]/i.test(k)) continue;
      const renamed = "axis" + k.slice("visviva".length);
      if (!(renamed in store)) store[renamed] = store[k];
      delete store[k];
    }
  },

  // (v2 -> v3) Fit tags. Every saved fit gains a `tags` array. `tagsOf` is defensive about a missing
  // or malformed one anyway, so this is not load-bearing for rendering — the point is that exactly
  // one shape exists in storage, so nothing downstream has to keep guessing which era a fit is from.
  (store) => {
    const raw = store["pyfa-fitsdb"];
    if (typeof raw !== "string") return;
    let db;
    try { db = JSON.parse(raw); } catch { return; }
    if (!db || typeof db !== "object") return;
    for (const fits of Object.values(db)) {
      if (!Array.isArray(fits)) continue;
      for (const f of fits) if (f && typeof f === "object" && !Array.isArray(f.tags)) f.tags = [];
    }
    store["pyfa-fitsdb"] = JSON.stringify(db);
  },

  // (v3 -> v4) Fractured Skies' pre-release items move to their real typeIDs (data/sisi-patch.js).
  // Until 2026-11-09 the navy attack battlecruisers, Synchronizer rigs, their skill and the Aberrant
  // modules were hand-built under placeholder typeIDs (990001+, 990901+, 990940, 991201+), and the
  // Aberrant ones under a placeholder name. A saved slot holding a placeholder ID would load as an
  // unknown module. Any `typeID` (number or string) in the table is rewritten, and an old Aberrant
  // name renamed, in every data key that mentions one — the library, open tabs and recent fits alike.
  // The table is history and never changes.
  (store) => {
    const ID = {990001:95629,990002:95631,990003:95630,990004:95632,990901:96541,990902:96559,990903:96564,
      990904:96723,990905:96725,990906:96726,990907:96696,990908:96719,990909:96720,990910:96625,990911:96640,
      990912:96641,990913:96587,990914:96594,990915:96595,990916:96136,990917:96137,990918:96138,990919:95809,
      990920:96128,990921:96129,990922:96139,990923:96144,990924:96145,990925:96130,990926:96131,990927:96132,
      990940:96100,991201:97974,991202:97975,991203:97976,991204:97982};
    const NAME = {
      "Vigilant 'Vital' Overdrive Injector System": "'Vigilant' Vital Overdrive Injector System",
      "Vigilant 'Vital' Shield Boost Amplifier": "'Vigilant' Vital Shield Boost Amplifier",
      "Vigilant 'Vital' Drone Navigation Computer": "'Vigilant' Vital Drone Navigation Computer",
      "Vigilant 'Vital' Cap Recharger": "'Vigilant' Vital Cap Recharger",
    };
    const hit = /99(0\d{3}|1201|1202|1203|1204)|Vigilant 'Vital'/;
    const walk = (v) => {
      if (Array.isArray(v)) { for (let i = 0; i < v.length; i++) v[i] = walk(v[i]); return v; }
      if (typeof v === "string") return NAME[v] ?? v;
      if (!v || typeof v !== "object") return v;
      for (const k of Object.keys(v)) {
        if (k === "typeID" && ID[v[k]] != null) v[k] = typeof v[k] === "string" ? String(ID[v[k]]) : ID[v[k]];
        else v[k] = walk(v[k]);
      }
      return v;
    };
    for (const k of Object.keys(store)) {
      const raw = store[k];
      if (k === SCHEMA_KEY || typeof raw !== "string" || !hit.test(raw)) continue;
      try { store[k] = JSON.stringify(walk(JSON.parse(raw))); } catch {}
    }
  },

  // (v4 -> v5) 24.02 renames (client build 3798390). CCP renamed typeID 97955 "Imperial Navy Stasis
  // Webifier" to "Compact Imperial Navy Stasis Webifier" and reused the old name for a NEW web, 98845.
  // Every saved one is the Compact: 98845 did not exist before this build. Left alone, the slot would
  // keep the Compact's stats under the new web's name, and an EFT export would hand the game the wrong
  // module. 98168 "Conquest Salvager" became "Sver's Modified Salvager". Only a `name` is rewritten, and
  // only beside the renamed item's own typeID (every saved slot and cargo row carries one), so a fit
  // titled after the module is never touched. The table is history and never changes.
  (store) => {
    const RENAMED = {
      "Imperial Navy Stasis Webifier": [97955, "Compact Imperial Navy Stasis Webifier"],
      "Conquest Salvager": [98168, "Sver's Modified Salvager"],
    };
    const hit = /Imperial Navy Stasis Webifier|Conquest Salvager/;
    const walk = (v) => {
      if (Array.isArray(v)) { v.forEach(walk); return; }
      if (!v || typeof v !== "object") return;
      const r = typeof v.name === "string" && RENAMED[v.name];
      if (r && Number(v.typeID) === r[0]) v.name = r[1];
      for (const k of Object.keys(v)) walk(v[k]);
    };
    for (const k of Object.keys(store)) {
      const raw = store[k];
      if (k === SCHEMA_KEY || typeof raw !== "string" || !hit.test(raw)) continue;
      try { const v = JSON.parse(raw); walk(v); store[k] = JSON.stringify(v); } catch {}
    }
  },
];

// Run migrations on a plain store map, in place, from `from` up to `to`. Returns the store.
export function runMigrations(store, { from, to = SCHEMA_VERSION } = {}) {
  let v = Math.max(0, from | 0);
  for (; v < to; v++) {
    const m = MIGRATIONS[v];
    if (typeof m === "function") {
      try { m(store); }
      catch (e) { console.error(`storage migration v${v}->v${v + 1} failed (skipped):`, e); }
    }
  }
  store[SCHEMA_KEY] = String(to);
  return store;
}

function hasDataKey(ls, external) {
  if (external && Object.keys(external).length) return true;
  for (let i = 0; i < ls.length; i++) {
    const k = ls.key(i);
    if (k !== SCHEMA_KEY && DATA_KEY_RE.test(k)) return true;
  }
  return false;
}

// Boot-time entry point. Safe to call before React renders; safe if localStorage is unavailable.
//
// `external` is store data that no longer lives in localStorage — today that is `pyfa-fitsdb`, which
// moved to IndexedDB (see fits-store.js). It is merged into the snapshot so a migration still sees
// the WHOLE store and can keep being written the same way, and is handed back migrated for the
// caller to persist rather than being written to localStorage. Without this, the next fit-shape
// migration would run against a store with no fits in it and silently do nothing.
export function migrateLocalStorage(ls = (typeof localStorage !== "undefined" ? localStorage : null), { external = null } = {}) {
  const ext = external ?? {};
  if (!ls) return { external: { ...ext } };
  let from;
  try {
    const raw = ls.getItem(SCHEMA_KEY);
    if (raw != null) {
      from = Number(raw) || 0;
    } else {
      // Unstamped install. If it holds data it predates versioning, which means it is sitting on the
      // v1 shape and must run the chain from there — NOT be stamped current, which would skip every
      // migration it actually needs. (Both branches used to read SCHEMA_VERSION, which was harmless
      // only while SCHEMA_VERSION was 1.) A truly fresh install has nothing to migrate.
      from = hasDataKey(ls, ext) ? PRE_VERSIONING_SCHEMA : SCHEMA_VERSION;
    }
  } catch { return { external: { ...ext } }; } // storage blocked (private mode / disabled)

  if (from >= SCHEMA_VERSION) {
    try { ls.setItem(SCHEMA_KEY, String(SCHEMA_VERSION)); } catch {}
    return { external: { ...ext } };
  }

  // Snapshot the data keys, migrate the map, write it back (honouring deletions).
  const before = {};
  for (let i = 0; i < ls.length; i++) {
    const k = ls.key(i);
    if (DATA_KEY_RE.test(k)) before[k] = ls.getItem(k);
  }
  const after = runMigrations({ ...before, ...ext }, { from });
  const migratedExternal = {};
  for (const k of Object.keys(ext)) migratedExternal[k] = k in after ? after[k] : null;  // null = deleted
  try {
    for (const k of Object.keys(before)) {
      if (!(k in after)) ls.removeItem(k);
    }
    for (const [k, v] of Object.entries(after)) if (!(k in ext)) ls.setItem(k, v);
  } catch (e) {
    console.error("storage migration write-back failed:", e);
  }
  return { external: migratedExternal };
}
