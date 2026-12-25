// The rules for editing a fitted module, as pure functions over a fit's `slots`.
//
// These lived inside the phone's FitTab, closed over its state, which meant the only thing in the
// app that could change a module's state, swap it for a variant or remove it was the Fitting tab
// itself. The desktop opens a module in windows of its own (Info, Variations, Mutaplasmid) that have
// to keep working with the Fitting window closed or popped out, so the rules moved here and both
// apps call the same code. React-free, so the regression suite pins them.
//
// `limits` is calcFitStats' `groupLimits`: the engine's maxGroupActive / maxGroupOnline /
// maxGroupFitted per market group, with the Command Ship and Command Processor bonuses folded in.

import { TYPES, tidByName, t3cSlotLayout, isT3Cruiser, usesTurretHardpoint, usesLauncherHardpoint } from '../calc.js';
import { isGroupableModule, canLoadCharge, shipTraits, moduleByName, moduleTakesCharges, defaultChargeFor, isMicroJumpDrive, isAssaultDamageControl, cargoUnitVolume } from './core.js';
import { fittedAbyssalIds, variationRoll } from './variation-items.js';
import { t } from './i18n.js';

// Named attr keys for canFitShipGroup/canFitShipType (TYPES[].a uses names, not numeric IDs)
const CAN_FIT_GROUP_KEYS = ['canFitShipGroup01','canFitShipGroup02','canFitShipGroup03','canFitShipGroup04','canFitShipGroup05','canFitShipGroup06','canFitShipGroup07','canFitShipGroup08','canFitShipGroup09','canFitShipGroup10','canFitShipGroup11','canFitShipGroup12','canFitShipGroup13','canFitShipGroup14','canFitShipGroup15','canFitShipGroup16','canFitShipGroup17','canFitShipGroup18','canFitShipGroup19','canFitShipGroup20'];
const CAN_FIT_TYPE_KEYS  = ['canFitShipType1','canFitShipType2','canFitShipType3','canFitShipType4','canFitShipType5','canFitShipType6','canFitShipType7','canFitShipType8','canFitShipType9','canFitShipType10','canFitShipType11','canFitShipType12'];
// Hardpoint consumption, off CCP's turretFitted/launcherFitted markers — same predicates the
// resource strip's dots use, so the gate and the readout can't disagree.
export const isTurretWeapon    = tid => usesTurretHardpoint(TYPES[String(tid)]?.e);
export const isMissileLauncher = tid => usesLauncherHardpoint(TYPES[String(tid)]?.e);

// Returns null if module can fit the ship, or an error string if not.
// `subsystems` is the fit's current T3C subsystem array (sub0=Core, sub1=Defensive, sub2=Offensive,
// sub3=Propulsion) — irrelevant for any other hull, so callers not dealing with T3Cs can omit it.
export function checkFitRestriction(modTypeID, ship, subsystems) {
  if (!ship?.typeID || !modTypeID) return null;
  const attrs = TYPES[String(modTypeID)]?.a ?? {};

  // Rig size check: rig's rigSize must match the ship's rigSize
  const modRigSize = attrs.rigSize;
  if (modRigSize != null) {
    const shipRigSize = TYPES[String(ship.typeID)]?.a?.rigSize ?? null;
    if (shipRigSize != null && modRigSize !== shipRigSize) {
      // CCP rig sizes, so they stay English like every other game term. When either side is a size
      // we have no name for, one generic sentence replaces the four fallback permutations — the old
      // template produced "Wrong-size rig cannot be fit to a this ship".
      const SIZE_NAME = {1:'Small',2:'Medium',3:'Large',4:'Capital'};
      const modSize = SIZE_NAME[modRigSize], shipSize = SIZE_NAME[shipRigSize];
      return modSize && shipSize
        ? t('{size} rig cannot be fit to a {shipSize} ship', {size: modSize, shipSize})
        : t('Wrong-size rig for this ship');
    }
  }

  // Structure modules must go on structures and ship modules on ships. eos enforces this as a
  // separate rule from canFitShipType (Fit.canFit: `isinstance(self.ship, Citadel) is not
  // item.isStandup`), because the two catch different mistakes — this one catches a whole wrong
  // class of module, which an EFT/ESI import can introduce even though the module browser can't.
  const shipIsStructure = (TYPES[String(ship.typeID)]?.c ?? TYPES[String(ship.typeID)]?.category) === 65;
  const modIsStandup    = (TYPES[String(modTypeID)]?.c ?? TYPES[String(modTypeID)]?.category) === 66;
  if (shipIsStructure !== modIsStandup) {
    return shipIsStructure
      // "Standup" is CCP's own prefix on every structure module name, so it stays as it is.
      ? t('Only Standup (structure) modules can be fit to a structure')
      : t('Standup (structure) modules cannot be fit to a ship');
  }

  // canFitShipGroupN / canFitShipTypeN / fitsToShipType — an explicit CCP whitelist of hulls.
  // This applies to structures exactly as it does to ships (eos runs the same check for both).
  // Do NOT be tempted to skip it for structures because a list "looks incomplete": Standup Market
  // Hub I legitimately omits Astrahus/Raitaru/Athanor because a market genuinely requires a
  // medium-or-larger structure, and Standup Metenox Moon Drill lists exactly one hull (81826, the
  // Metenox itself). Skipping the check let both fit anywhere.
  const allowedGroups = CAN_FIT_GROUP_KEYS.map(k => attrs[k]).filter(v => v != null);
  const allowedTypes  = CAN_FIT_TYPE_KEYS.map(k => attrs[k]).filter(v => v != null);
  if (attrs.fitsToShipType != null) allowedTypes.push(attrs.fitsToShipType); // T3 subsystems

  // T3 Strategic Cruisers only: a Covert Ops Cloaking Device or Covert Cynosural Field Generator
  // additionally needs the ship's Defensive subsystem to be its "Covert Reconfiguration" variant.
  // CCP's canFitShipGroup on these modules whitelists the whole Strategic Cruiser GROUP (963)
  // unconditionally — any T3C passes the check below regardless of subsystem — but the real client
  // gates it further, and there is no dogma attribute encoding that; the only place it shows up in
  // CCP's data is the subsystem's own role-bonus text. Confirmed present on exactly the four
  // "<Hull> Defensive - Covert Reconfiguration" subsystems (Legion/Tengu/Proteus/Loki) and no other
  // Defensive variant, so matched by TEXT rather than a hand-listed subsystem table — a future T3C
  // hull's Covert Reconfiguration subsystem is covered automatically.
  if (isT3Cruiser(ship?.name) && allowedGroups.includes(963)) {
    const modGN = TYPES[String(modTypeID)]?.gn ?? TYPES[String(modTypeID)]?.groupName;
    if (modGN === 'Cloaking Device' || modGN === 'Cynosural Field Generator') {
      const defSub = subsystems?.[1];
      const grantsCovert = defSub?.typeID != null &&
        (shipTraits[String(defSub.typeID)]?.role?.bonuses ?? []).some(b => /Covert Ops Cloaking Device/i.test(b.text ?? ''));
      if (!grantsCovert) return t('Needs the Covert Reconfiguration Defensive subsystem');
    }
  }

  if (!allowedGroups.length && !allowedTypes.length) return null;
  const shipGroupID = TYPES[String(ship.typeID)]?.g ?? null;
  if (allowedGroups.includes(shipGroupID) || allowedTypes.includes(ship.typeID)) return null;
  // `hullClass` and `name` are CCP names and stay English; only the frame around them is translated.
  return ship.hullClass || ship.name
    ? t('Cannot be fit to {ship}', {ship: ship.hullClass || ship.name})
    : t('Cannot be fit to this ship');
}

// "[Empty <rack> Slot]" is a STORED sentinel, not display text: lib/core.js builds the same string
// and calc.js, esi-fits.js and the regression suite compare against it. It stays English.
const EMPTY_LABELS = { high: 'High', mid: 'Mid', low: 'Low', rigs: 'Rig', services: 'Service' };
export const emptySlotName = (secKey) => `[Empty ${EMPTY_LABELS[secKey]} Slot]`;

// A module stranded by a subsystem swap sits past the end of its rack flagged `orphan`. Freeing a real
// slot in that rack pulls the first one back in, so making room by deleting something else is enough
// to recover it — previously the only way was to delete the stranded module and re-add it by hand.
export const reabsorbOrphans = (arr) => {
  if (!arr.some(m => m.orphan)) return arr;
  const out = [...arr];
  for (;;) {
    const free = out.findIndex(m => !m.orphan && m.type === 'empty');
    const orph = out.findIndex(m => m.orphan);
    if (free < 0 || orph < 0) return out;
    out[free] = { ...out[orph], id: out[free].id, orphan: false };
    out.splice(orph, 1);
  }
};

// "How many of this group may run at once" — activating a second MWD shuts the first one off, and a
// Bifrost may only online ONE Skirmish Command Burst until Command Processor rigs raise the ceiling.
// Both are the SAME CCP mechanic (maxGroupActive / maxGroupOnline), so neither is special-cased here.
// Enforced in the UI rather than the engine so the fit the user sees is the fit that gets calculated.
//
// Every path that can put a module into a constrained state has to come through here: changing a
// module's state and fitting one into an empty slot are separate code paths, and only the first one
// used to check — which is how a second MWD could arrive already active.
const ACTIVE_STATES = new Set(['active', 'overheated']);
const ONLINE_STATES = new Set(['online', 'active', 'overheated']);

export const enforceGroupLimit = (slots, limits, changedId) => {
  const gnOf = m => TYPES[m?.typeID]?.gn;
  const racks = ['high', 'mid', 'low'];
  const changed = racks.flatMap(k => slots[k] ?? []).find(m => m.id === changedId);
  const gn = gnOf(changed);
  const lim = gn ? limits?.[gn] : null;
  if (!lim) return slots;
  const out = { ...slots };
  // Two independent ceilings, applied strongest-first: anything over the ONLINE cap goes offline, and
  // anything still over the ACTIVE cap drops back to online. The module the user just touched always
  // survives — it is the one they expressed intent about — so the demotions come out of the others,
  // oldest slot first.
  for (const [cap, states, demoteTo] of [[lim.online, ONLINE_STATES, 'offline'], [lim.active, ACTIVE_STATES, 'online']]) {
    if (!cap) continue;
    // The changed module only occupies a place if it is actually in the constrained state — setting
    // one burst OFFLINE must free its place rather than reserve it.
    let room = cap - (states.has(changed?.state) ? 1 : 0);
    for (const k of racks) {
      out[k] = (out[k] ?? []).map(m => {
        if (m.id === changedId || gnOf(m) !== gn || !states.has(m.state)) return m;
        if (room > 0) { room--; return m; }
        return { ...m, state: demoteTo };
      });
    }
  }
  return out;
};

// "How many of this group may be FITTED" (maxGroupFitted) is the third sibling of the two above, and
// the one that isn't a state ceiling: a hull takes one Damage Control however you set it, so there is
// nothing to demote and the add has to be refused outright. Rigs and service slots count too — Higgs
// Anchors and ~90 structure rig groups are capped this way.
//
// The cap comes from `limits`, which only knows a group once one of its modules is fitted — and that
// is sufficient, because with none fitted the count is zero and nothing can be over the cap.
const FITTED_RACKS = ['high', 'mid', 'low', 'rigs', 'services'];
export const groupFittedRoom = (slots, limits, typeID, exceptId) => {
  const gn = TYPES[typeID]?.gn;
  const cap = gn ? limits?.[gn]?.fitted : 0;
  if (!cap) return Infinity;
  let n = 0;
  for (const k of FITTED_RACKS) for (const m of slots[k] ?? []) {
    if (m.id !== exceptId && m.typeID && TYPES[m.typeID]?.gn === gn) n++;
  }
  return Math.max(0, cap - n);
};

// `gn` is a CCP market group name and stays English. Its absence gets its own key pair rather than
// substituting the word "module" into the group slot, which read as "one module module".
export const groupFittedError = typeID => {
  const gn = TYPES[typeID]?.gn, cap = TYPES[typeID]?.a?.maxGroupFitted || 1;
  return gn
    ? t({one:"Only one {group} module can be fitted",other:"Only {n} {group} modules can be fitted"},{n:cap,group:gn})
    : t({one:"Only one module of this group can be fitted",other:"Only {n} modules of this group can be fitted"},{n:cap});
};

/**
 * Why `typeID` cannot go into slot `slotId` of `secKey` on this fit, or null if it can: the hull's
 * restrictions, the group's fitted ceiling and the hardpoints. The module browser and fitting out
 * of cargo both ask this, so the two can never disagree about what fits.
 */
export function fitPlacementError(slots, ship, limits, secKey, typeID, slotId) {
  if (!ship || !typeID) return null;
  const restricted = checkFitRestriction(typeID, ship, slots.subsystems);
  if (restricted) return restricted;
  if (groupFittedRoom(slots, limits, typeID, slotId) < 1) return groupFittedError(typeID);
  if (secKey === 'high' && isTurretWeapon(typeID)) {
    const used = (slots.high ?? []).filter(s => s.typeID && isTurretWeapon(s.typeID)).length;
    if (used >= (ship.turrets ?? 0)) return t('No turret hardpoints available');
  }
  if (secKey === 'high' && isMissileLauncher(typeID)) {
    const used = (slots.high ?? []).filter(s => s.typeID && isMissileLauncher(s.typeID)).length;
    if (used >= (ship.launchers ?? 0)) return t('No launcher hardpoints available');
  }
  return null;
}

/**
 * What a slot holds once `modData` ({name, typeID, mutaplasmid?, mutations?, abyssalItemId?}) is
 * fitted to it: its row type, its starting state and any charge it arrives with. Merged over the
 * empty slot, so the slot keeps its id.
 */
export function fittedModulePatch(modData, secKey) {
  const modInfo=moduleByName(modData.name);
  const takesCharges=moduleTakesCharges(modData.typeID,modData.name);
  const hasIntrinsicDmg=!!(modInfo?.emDmg||modInfo?.thDmg||modInfo?.kinDmg||modInfo?.expDmg);
  const isWeaponMod=(modInfo?.dmgMult!=null&&modInfo?.rof!=null)||hasIntrinsicDmg||
    (takesCharges&&/Launcher|Turret|Weapon/i.test(TYPES[modData.typeID]?.gn??TYPES[modData.typeID]?.groupName??''));
  const isCapBooster=modInfo?.groupName==="Capacitor Booster";
  const isRigMod=secKey==="rigs";
  const modType=isCapBooster?"capbooster":isWeaponMod?"weapon":isRigMod?"rig":"passive";
  // Modules that cycle (weapons, active hardeners, repairers, prop mods, etc.) default to active
  const hasCycle=!!(modInfo?.duration&&modInfo.duration>0)||(modInfo?.capUse!=null&&modInfo.capUse>0);
  const defaultState=isRigMod?"online":(isMicroJumpDrive(modData.typeID)||isAssaultDamageControl(modData.typeID))?"online":(isWeaponMod||isCapBooster||hasCycle)?"active":"online";
  // Ancillary boosters/repairers arrive pre-loaded — see defaultChargeFor. Anything else
  // starts empty, as before. duplicateMod sets preserveCharge to carry the SOURCE module's own
  // state/charge forward instead — matching Fill Hardpoints, which clones the slot wholesale — so
  // a duplicated overheated, loaded cap booster arrives identical to the one it was copied from.
  const preload=modData.preserveCharge?null:defaultChargeFor(modData.typeID);
  const state=modData.preserveCharge?modData.state:defaultState;
  const ammo=modData.preserveCharge?modData.ammo:preload?.name;
  const charges=modData.preserveCharge?modData.charges:preload?.qty;
  const maxCharges=modData.preserveCharge?modData.maxCharges:preload?.qty;
  return {name:modData.name,icon:null,typeID:modData.typeID,type:modType,state,ammo,charges,maxCharges,optimal:modInfo?.optimal??undefined,falloff:modInfo?.falloff??undefined,tracking:modInfo?.tracking??undefined,mutaplasmid:modData.mutaplasmid??undefined,mutations:modData.mutations??undefined,abyssalItemId:modData.abyssalItemId??undefined};
}

// ── Moving modules between the fit and the cargo hold ───────────────────────────────────────────
// A cargo entry is {id, name, qty, vol, typeID}, the shape both cargo screens write. A module moved
// into cargo keeps its roll ({mutaplasmid, mutations, abyssalItemId}) on the entry, so an abyssal
// module comes back out as the same item it went in as. An abyssal entry is always its own stack of
// one: two rolls are two different items, and merging them would lose one.

/** The rack a module type fits in, from its dogma slot effects; null for anything not fittable from cargo. */
export function rackForType(typeID) {
  const td = TYPES[String(typeID)];
  if (!td || (td.c ?? td.category) === 32) return null;   // a T3 subsystem swaps, it never empties
  const e = td.e ?? [];
  if (e.includes(2663)) return 'rigs';
  if (e.includes(6306)) return 'services';
  if (e.includes(12)) return 'high';
  if (e.includes(13)) return 'mid';
  if (e.includes(11)) return 'low';
  return null;
}

const isAbyssalEntry = (e) => e?.mutaplasmid != null;

// Cargo ids were Date.now() at the moment of the add, which two entries made in one move would share.
const nextCargoId = (list) => Math.max(Date.now(), ...list.map(e => (typeof e.id === 'number' ? e.id + 1 : 0)));

/** `cargo` with `entry` added: merged into a plain stack of the same type, or a stack of its own. */
export function addToCargo(cargo, entry) {
  const list = cargo ?? [];
  const tid = entry.typeID ?? tidByName(entry.name);
  if (!isAbyssalEntry(entry)) {
    const same = list.find(e => !isAbyssalEntry(e) && (e.typeID != null && tid != null ? Number(e.typeID) === Number(tid) : e.name === entry.name));
    if (same) return list.map(e => e === same ? { ...e, qty: (e.qty ?? 0) + (entry.qty ?? 1) } : e);
  }
  const vol = cargoUnitVolume({ name: entry.name, typeID: tid, vol: entry.vol });
  return [...list, { ...entry, id: nextCargoId(list), qty: isAbyssalEntry(entry) ? 1 : (entry.qty ?? 1), vol, typeID: tid ?? undefined }];
}

/**
 * The fit and the hold after the modules `ids` of `secKey` move into cargo, or null if none can.
 * Their loaded charges go with them, as unfitting a module does in game. Subsystems never move.
 */
export function applyMoveToCargo(slots, cargo, secKey, ids) {
  if (secKey === 'subsystems') return null;
  const want = new Set(ids);
  const moving = (slots[secKey] ?? []).filter(m => want.has(m.id) && m.typeID && m.type !== 'empty');
  if (!moving.length) return null;
  let next = cargo ?? [];
  for (const m of moving) {
    const roll = m.mutaplasmid != null ? { mutaplasmid: m.mutaplasmid, mutations: { ...(m.mutations ?? {}) }, abyssalItemId: m.abyssalItemId } : {};
    next = addToCargo(next, { name: m.name, typeID: m.typeID, qty: 1, ...roll });
    const ammo = (m.ammo ?? '').replace(/\s*\(\d+\)$/, '');
    if (ammo && m.charges > 0) next = addToCargo(next, { name: ammo, typeID: tidByName(ammo) ?? undefined, qty: m.charges });
  }
  return { slots: applyRemove(slots, secKey, moving[0].id, moving.map(m => m.id)), cargo: next };
}

/**
 * The fit and the hold after one module from cargo entry `cargoId` is fitted into the first empty
 * slot of its rack, or {error} saying why it can't be: no free slot, or a rule the module browser
 * would refuse it on (fitPlacementError).
 */
export function applyFitFromCargo(slots, cargo, cargoId, { ship, limits } = {}) {
  const entry = (cargo ?? []).find(e => e.id === cargoId);
  const typeID = entry ? (entry.typeID ?? tidByName(entry.name)) : null;
  const secKey = typeID != null ? rackForType(typeID) : null;
  if (!secKey) return { error: t('That item is not a module') };
  const empty = (slots[secKey] ?? []).find(s => s.type === 'empty');
  if (!empty) return { error: t('No available slots') };
  const why = fitPlacementError(slots, ship, limits, secKey, typeID, empty.id);
  if (why) return { error: why };
  const patch = fittedModulePatch({ name: entry.name, typeID, mutaplasmid: entry.mutaplasmid, mutations: entry.mutations, abyssalItemId: entry.abyssalItemId }, secKey);
  const placed = { ...slots, [secKey]: slots[secKey].map(m => m.id === empty.id ? { ...m, ...patch } : m) };
  const left = (entry.qty ?? 1) - 1;
  return {
    slots: enforceGroupLimit(placed, limits, empty.id),
    cargo: left > 0 ? cargo.map(e => e.id === cargoId ? { ...e, qty: left } : e) : cargo.filter(e => e.id !== cargoId),
    secKey, slotId: empty.id,
  };
}

/**
 * `slots` with the module `modId` in `secKey` merged with `updated`.
 *
 * - `replace` (a variant swap) from a grouped row swaps the whole rack, as its Remove button and
 *   state toggle do — replacing one member of a 5x row would silently split it into 4x + 1x. A
 *   specific abyssal roll is the exception: one physical item fills one slot.
 * - Loading a charge in a grouped high rack fans out to exactly the modules SHARING THAT DISPLAY
 *   ROW, matched on the key computeDisplayRows groups by: name, current ammo and state. Matching on
 *   name alone rewrote three deliberately different Javelin loads at once.
 * - A state change goes through enforceGroupLimit.
 * - An abyssal item already fitted elsewhere in this fit is refused (same slots back).
 */
export function applyModUpdate(prev, secKey, modId, updated, { replace = false, groupIds = null, grouped = true, limits } = {}) {
  const sec = [...(prev[secKey] ?? [])], idx = sec.findIndex(m => m.id === modId);
  if (idx < 0) return prev;
  if (updated.abyssalItemId && fittedAbyssalIds(prev, modId).has(updated.abyssalItemId)) return prev;
  if (replace && !updated.abyssalItemId && !updated.mutaplasmid && groupIds && groupIds.length > 1) {
    const ids = new Set(groupIds);
    return { ...prev, [secKey]: sec.map(m => ids.has(m.id) ? { ...m, ...updated, id: m.id } : m) };
  }
  if (grouped && secKey === 'high' && updated.ammo !== undefined && !replace && isGroupableModule(sec[idx])) {
    const origName = sec[idx].name, origAmmo = sec[idx].ammo, origState = sec[idx].state;
    return { ...prev, [secKey]: sec.map(m => m.name === origName && m.ammo === origAmmo && m.state === origState && isGroupableModule(m) ? { ...m, ...updated, id: m.id } : m) };
  }
  sec[idx] = { ...sec[idx], ...updated };
  if (updated.state !== undefined) return enforceGroupLimit({ ...prev, [secKey]: sec }, limits, modId);
  return { ...prev, [secKey]: sec };
}

/**
 * `slots` with every id in `groupIds` (or just `modId`) emptied. An ORPHAN leaves nothing behind —
 * the ship has no such slot — and a freed slot pulls the first orphan back in.
 */
export function applyRemove(prev, secKey, modId, groupIds) {
  const ids = new Set(groupIds && groupIds.length > 1 ? groupIds : [modId]);
  const arr = [];
  for (const m of prev[secKey] ?? []) {
    if (ids.has(m.id) && m.orphan) continue;
    arr.push(ids.has(m.id) ? { id: m.id, name: emptySlotName(secKey), icon: null, type: 'empty' } : m);
  }
  return { ...prev, [secKey]: reabsorbOrphans(arr) };
}

/** Every member of a display row set to `state`, through the group ceilings. */
export function applyRowState(prev, secKey, ids, state, limits, changedId = ids[0]) {
  const set = new Set(ids);
  const next = { ...prev, [secKey]: (prev[secKey] ?? []).map(m => set.has(m.id) ? { ...m, state } : m) };
  return enforceGroupLimit(next, limits, changedId);
}

/**
 * Where subsystem `typeID` goes on a fit of `shipName` with `subsystems` fitted: { slotId } of the
 * subsystem it replaces, { same: true } when it is already there, or { error } — a subsystem for a
 * different hull, or a fit with no subsystem slots. Its slot is its subSystemSlot attribute (125 core …
 * 128 propulsion), which also orders the fit's subsystems, so an empty slot is found by that index.
 */
export function subsystemSwapTarget(subsystems, typeID, shipName) {
  const a = TYPES[typeID]?.attrs ?? TYPES[typeID]?.a ?? {};
  const hull = shipName ? tidByName(shipName) : null;
  if (a.fitsToShipType != null && hull != null && Number(a.fitsToShipType) !== Number(hull)) return { error: 'hull' };
  const subs = subsystems ?? [];
  const slotOf = (x) => (TYPES[x?.typeID]?.attrs ?? TYPES[x?.typeID]?.a ?? {}).subSystemSlot;
  const target = subs.find(x => x?.typeID && slotOf(x) === a.subSystemSlot) ?? subs[Math.round(a.subSystemSlot ?? 0) - 125];
  if (!target) return { error: 'slot' };
  if (Number(target.typeID) === Number(typeID)) return { same: true };
  return { slotId: target.id };
}

/**
 * A T3 cruiser's subsystem `slotId` swapped for `sub`, and every rack re-laid out for the new
 * subsystem set: slots that still exist keep their modules, new ones arrive empty, and a module whose
 * slot went away is kept past the end flagged `orphan` (see reabsorbOrphans) rather than deleted.
 */
export function applySubsystemSwap(prev, slotId, sub) {
  const subs = [...(prev.subsystems ?? [])];
  const idx = subs.findIndex(s => s.id === slotId);
  if (idx >= 0) subs[idx] = { ...subs[idx], name: sub.name, typeID: sub.typeID, type: 'subsystem' };
  const layout = t3cSlotLayout(subs.filter(s => s.typeID));
  const isReal = m => m && m.typeID && m.type !== 'empty';
  const fit = (key, count) => {
    const cur = prev[key] ?? [];
    const out = [];
    for (let i = 0; i < count; i++)
      out.push(cur[i] ? { ...cur[i], orphan: false } : { id: `${key[0]}${i}`, name: emptySlotName(key), icon: null, type: 'empty' });
    for (let i = count; i < cur.length; i++) if (isReal(cur[i])) out.push({ ...cur[i], orphan: true });
    return out;
  };
  return { ...prev, subsystems: subs, high: fit('high', layout.hiSlots), mid: fit('mid', layout.medSlots), low: fit('low', layout.lowSlots), rigs: fit('rigs', layout.rigSlots) };
}

/**
 * The update that swaps fitted module `mod` for variant `v` (a stock variant or an abyssal roll):
 * - a variant that cannot load the current charge unloads it, as pyfa's module replace does
 *   (localReplace.py) — Hail is legal in a 425mm AutoCannon II and not in a 425mm AutoCannon I;
 * - the charge count is recomputed, since variants can have different bays (cap boosters);
 * - the roll and its ownership travel with `v`, and are explicitly CLEARED for a stock variant,
 *   including the unmutated row of the fitted type.
 */
export function variantSwapPatch(mod, v) {
  const ammo = mod.ammo && v.typeID && !canLoadCharge(v.typeID, mod.ammo) ? undefined : mod.ammo;
  let nc = ammo ? mod.charges : undefined;
  if (ammo && v.typeID) {
    const newTd = TYPES[v.typeID] ?? TYPES[String(v.typeID)];
    const cap = newTd?.attrs?.capacity ?? 0;
    const cTid = tidByName((mod.ammo || '').replace(/\s*\(\d+\)$/, ''));
    const vol = cTid ? (TYPES[cTid]?.attrs?.volume ?? 1) : 1;
    nc = cap > 0 && vol > 0 ? Math.floor(cap / vol) : undefined;
  }
  return { name: v.name, typeID: v.typeID, state: mod.state, ammo, charges: nc, maxCharges: nc, ...variationRoll(v) };
}
