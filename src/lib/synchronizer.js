// What a Synchronizer rig does, spelled out for its Info page (Fractured Skies). The rig's numbers
// are plain attributes (rigHybridTurretDamageBonus 5, hullHpBonus 5, ...), but on their own they read
// as a list of internal names: what each one bonuses lives in the rig's EFFECTS, and that every
// fitted faction module grows all of them lives in a set effect. This reads both out of the data, so
// a new Synchronizer, or CCP moving a bonus, shows up here without an edit.
//
// How the data is shaped (dogma-engine.js _applyRigSetMarkers has the mechanics):
//   - a self effect adds (op 2) or subtracts (op 3) rigSet<Faction>Bonus to each bonus attribute;
//     those are the bonuses that grow, and op 3 is how a negative one grows in magnitude;
//   - most bonuses then reach the ship through one modifier each (a group, a skill, or the hull);
//   - a turret or missile damage bonus goes through a hidden multiplier first: a modifier on the
//     rig's own group writes it, and a second modifier carries it to the weapons.
import { TYPES, EFFECTS_DATA, ATTR_META } from "../dogma-engine-init.js";
import { t } from "./i18n.js";

export const SYNCHRONIZER_GROUP = 5140;

// Which Synchronizer set each module marker feeds, read from the marker effects themselves: each one
// adds a module's marker (op 2) to a rig's rigSet<Set>Bonus. The marker's NAME is no guide. Fractured
// Skies named them rigSet<Faction>Module, and 24.02's Cryonic modules carry cryostormSetModule for
// rigSetCryostormBonus, which a name pattern silently missed.
// isSetMarkerEffect(eid): the effect only writes set counts. SET_MARKERS: marker name -> set ("Cryostorm").
const SET_BONUS_RE = /^rigSet(.+)Bonus$/;
export const isSetMarkerEffect = (eid) => {
  const ms = EFFECTS_DATA[eid]?.m ?? EFFECTS_DATA[String(eid)]?.m ?? [];
  return ms.length > 0 && ms.every(m => SET_BONUS_RE.test(ATTR_META[m.modifiedAttributeID]?.n ?? ""));
};
export const SET_MARKERS = new Map();
for (const eid of Object.keys(EFFECTS_DATA)) {
  if (!isSetMarkerEffect(eid)) continue;
  for (const m of EFFECTS_DATA[eid].m) {
    const marker = ATTR_META[m.modifyingAttributeID]?.n;
    if (marker) SET_MARKERS.set(marker, SET_BONUS_RE.exec(ATTR_META[m.modifiedAttributeID].n)[1]);
  }
}
// The set a Synchronizer rig counts toward, from its rigSet<Set>Bonus attribute.
export const setOfSyncAttr = (name) => SET_BONUS_RE.exec(name ?? "")?.[1] ?? null;

// What a modified attribute is called on the page. Anything missing falls back to its own name.
const TARGET_LABEL = {
  damageMultiplier: () => t("Damage"), missileDamageMultiplier: () => t("Missile damage"),
  hp: () => t("Structure HP"), armorHP: () => t("Armor HP"), shieldCapacity: () => t("Shield HP"),
  capacitorCapacity: () => t("Capacitor capacity"), armorDamageAmount: () => t("Repair amount"),
  trackingSpeed: () => t("Tracking"), capacitorNeed: () => t("Activation cost"), maxVelocity: () => t("Velocity"),
  duration: () => t("Cycle time"), maxTargetRange: () => t("Lock range"), powerTransferAmount: () => t("Drain amount"),
  energyNeutralizerAmount: () => t("Neutralization amount"), overloadSelfDurationBonus: () => t("Overheat bonus"),
  overloadSpeedFactorBonus: () => t("Overheat bonus"), maxRange: () => t("Optimal range"),
  falloff: () => t("Falloff"), falloffEffectiveness: () => t("Falloff"), speedFactor: () => t("Speed boost"),
  stasisWebifierResistance: () => t("Incoming web strength"), signatureRadius: () => t("Signature radius"),
  warpSpeedMultiplier: () => t("Warp speed"), cpuOutput: () => t("CPU output"),
  rechargeRate: () => t("Capacitor recharge time"), droneControlDistance: () => t("Drone control range"),
  scanGravimetricStrengthBonus: () => t("Jam strength"), scanLadarStrengthBonus: () => t("Jam strength"),
  scanMagnetometricStrengthBonus: () => t("Jam strength"), scanRadarStrengthBonus: () => t("Jam strength"),
  shieldEmDamageResonance: () => t("Shield EM resistance"), shieldThermalDamageResonance: () => t("Shield thermal resistance"),
  shieldKineticDamageResonance: () => t("Shield kinetic resistance"), shieldExplosiveDamageResonance: () => t("Shield explosive resistance"),
  armorEmDamageResonance: () => t("Armor EM resistance"), armorThermalDamageResonance: () => t("Armor thermal resistance"),
  armorKineticDamageResonance: () => t("Armor kinetic resistance"), armorExplosiveDamageResonance: () => t("Armor explosive resistance"),
  // The rest are reached by ordinary rigs (lib/rig-bonuses.js), not by any Synchronizer.
  power: () => t("Powergrid need"), cpu: () => t("CPU need"), agility: () => t("Inertia modifier"),
  shieldRechargeRate: () => t("Shield recharge time"), scanResolution: () => t("Scan resolution"),
  maxLockedTargets: () => t("Max locked targets"), aoeCloudSize: () => t("Explosion radius"),
  aoeVelocity: () => t("Explosion velocity"), explosionDelay: () => t("Missile flight time"),
  speed: () => t("Weapon cycle time"), capacity: () => t("Cargo capacity"), powerOutput: () => t("Powergrid output"),
  shieldBonus: () => t("Shield boost amount"), structureDamageAmount: () => t("Hull repair amount"),
  miningAmount: () => t("Mining yield"), baseSensorStrength: () => t("Probe strength"), mass: () => t("Mass"),
  warpCapacitorNeed: () => t("Warp capacitor need"), accessDifficultyBonus: () => t("Access chance"),
  virusCoherence: () => t("Virus coherence"), cloakingTargetingDelay: () => t("Targeting delay after decloaking"),
  maxGroupActive: () => t("Command bursts"), maxGroupOnline: () => t("Command bursts"),
  // A Drone Damage Amplifier's fighter half: three ability multipliers, one Damage row with the drones.
  fighterAbilityAttackMissileDamageMultiplier: () => t("Damage"), fighterAbilityAttackTurretDamageMultiplier: () => t("Damage"),
  fighterAbilityMissilesDamageMultiplier: () => t("Damage"),
  // A missile implant bonuses all four damage types: one Damage row.
  emDamage: () => t("Damage"), thermalDamage: () => t("Damage"), kineticDamage: () => t("Damage"), explosiveDamage: () => t("Damage"),
  // A mindlink: the four buff values are one strength, beside the duration.
  warfareBuff1Value: () => t("Command burst strength"), warfareBuff2Value: () => t("Command burst strength"),
  warfareBuff3Value: () => t("Command burst strength"), warfareBuff4Value: () => t("Command burst strength"),
  buffDuration: () => t("Command burst duration"), cpuPenaltyPercent: () => t("CPU penalty"),
  baseMaxScanDeviation: () => t("Scan deviation"),
  // Mimesis: a Precursor weapon's spool-up ceiling and its step per cycle.
  damageMultiplierBonusMax: () => t("Max spool-up damage"), damageMultiplierBonusPerCycle: () => t("Spool-up per cycle"),
};
// What a bonus applies to, by the group or skill its modifier names. Anything missing falls back to
// the group's or skill's own name; the hull itself needs none.
const GROUP_SCOPE = { 53: () => t("energy turrets"), 55: () => t("projectile turrets"), 74: () => t("hybrid turrets"),
  68: () => t("energy nosferatu"), 71: () => t("energy neutralizers"), 201: () => t("ECM") };
const SKILL_SCOPE = { 3393: () => t("armor repairers"), 3416: () => t("shield boosters"), 21802: () => t("capital shield boosters"),
  3319: () => t("missiles"), 3450: () => t("afterburners"), 3436: () => t("drones"), 3427: () => t("ECM"),
  23069: () => t("fighters") };

const attrName = (id) => ATTR_META[id]?.n ?? ATTR_META[String(id)]?.n ?? null;
const camel = (n) => String(n).replace(/([a-z\d])([A-Z])/g, "$1 $2").replace(/^./, c => c.toUpperCase());
let groupNames = null;
const groupName = (g) => {
  if (!groupNames) { groupNames = new Map(); for (const ty of Object.values(TYPES)) if (ty?.g != null && ty.gn && !groupNames.has(ty.g)) groupNames.set(ty.g, ty.gn); }
  return groupNames.get(Number(g)) ?? null;
};
// What a modified attribute is called on the page, for lib/rig-bonuses.js too.
export const targetLabel = (name) => TARGET_LABEL[name]?.() ?? camel(name);
export function scopeOf(m) {
  if (m.groupID != null) return GROUP_SCOPE[m.groupID]?.() ?? groupName(m.groupID);
  if (m.skillTypeID != null) return SKILL_SCOPE[m.skillTypeID]?.() ?? TYPES[m.skillTypeID]?.n ?? null;
  return null;
}
const isResonance = (n) => /DamageResonance$/.test(n ?? "");
const mods = (typeID) => (TYPES[typeID]?.e ?? []).flatMap(eid => EFFECTS_DATA[eid]?.m ?? EFFECTS_DATA[String(eid)]?.m ?? []);

/**
 * A Synchronizer's bonuses, or null for any other item:
 * {faction, setAttr, perModule, bonuses: [{attr, label, sign}], drawbacks: [{attr, label}]}.
 * `attr` is the rig's own attribute holding the number; `sign` turns it into what the row prints
 * (-1 for a resonance, which the page shows as a resistance gained). Bonuses that print the same
 * label for the same attribute are one row, their scopes joined.
 */
export function synchronizerBonuses(typeID) {
  const td = TYPES[typeID] ?? TYPES[String(typeID)];
  if (!td || Number(td.g) !== SYNCHRONIZER_GROUP) return null;
  const all = mods(typeID);
  const setAttr = Object.keys(td.attrs ?? {}).find(n => /^rigSet.+Bonus$/.test(n));
  const setID = all.find(m => attrName(m.modifyingAttributeID) === setAttr)?.modifyingAttributeID;
  const growing = [...new Set(all.filter(m => setID != null && m.modifyingAttributeID === setID).map(m => m.modifiedAttributeID))];
  const rows = [];
  const add = (bonusID, m) => {
    const target = attrName(m.modifiedAttributeID);
    const label = TARGET_LABEL[target]?.() ?? camel(target);
    const scope = scopeOf(m), attr = attrName(bonusID), sign = isResonance(target) ? -1 : 1;
    const same = rows.find(r => r.attr === attr && r.label === label);
    if (same) { if (scope && !same.scopes.includes(scope)) same.scopes.push(scope); return; }
    rows.push({ attr, label, scopes: scope ? [scope] : [], sign });
  };
  for (const bonusID of growing) {
    for (const m of all.filter(x => x.modifyingAttributeID === bonusID && x.domain !== "itemID")) {
      // The hidden-multiplier hop: the rig writes it on itself (its own group), then carries it on.
      if (m.func === "LocationGroupModifier" && Number(m.groupID) === SYNCHRONIZER_GROUP) {
        for (const m2 of all.filter(x => x.modifyingAttributeID === m.modifiedAttributeID)) add(bonusID, m2);
      } else add(bonusID, m);
    }
  }
  // Drawbacks: whatever else reaches the ship and does not grow. Every rig's CPU cost (`drawback`),
  // plus a pirate rig's own penalty (rigShieldArmorHullHitpointsPenalty on all three HP layers,
  // rigDroneControlRangePenalty, ...). One row per attribute, its targets and scopes joined.
  const hidden = new Set(all.filter(m => m.func === "LocationGroupModifier" && Number(m.groupID) === SYNCHRONIZER_GROUP).map(m => m.modifiedAttributeID));
  const drawbacks = [];
  for (const m of all) {
    if (m.domain === "itemID" || m.modifyingAttributeID === setID || growing.includes(m.modifyingAttributeID) || hidden.has(m.modifyingAttributeID)) continue;
    const attr = attrName(m.modifyingAttributeID), target = attrName(m.modifiedAttributeID);
    const label = TARGET_LABEL[target]?.() ?? camel(target), scope = scopeOf(m);
    const row = drawbacks.find(r => r.attr === attr) ?? (drawbacks.push({ attr, labels: [], scopes: [] }), drawbacks[drawbacks.length - 1]);
    if (!row.labels.includes(label)) row.labels.push(label);
    if (scope && !row.scopes.includes(scope)) row.scopes.push(scope);
  }
  // What one fitted faction module adds: its set marker (1 for every one today).
  const markerName = [...SET_MARKERS].find(([, set]) => set === setOfSyncAttr(setAttr))?.[0];
  const marker = markerName ? Object.values(TYPES).find(ty => ty?.attrs?.[markerName] != null) : null;
  return {
    faction: String(td.n ?? "").replace(/^(Small|Medium|Large|Capital|X-Large)\s+/, "").replace(/\s+Synchronizer$/, ""),
    setAttr, perModule: marker?.attrs?.[markerName] ?? 1,
    drawbacks: drawbacks.map(r => ({ attr: r.attr, label: r.labels.join(", ") + (r.scopes.length ? ` (${r.scopes.join(", ")})` : "") })),
    bonuses: rows.map(r => ({ attr: r.attr, label: r.scopes.length ? `${r.label} (${r.scopes.join(", ")})` : r.label, sign: r.sign })),
    // Everything above, so the page's attribute list can leave them out instead of repeating them.
    attrs: [setAttr, ...growing.map(attrName), ...all.filter(m => m.func === "LocationGroupModifier" && Number(m.groupID) === SYNCHRONIZER_GROUP).map(m => attrName(m.modifiedAttributeID)), ...drawbacks.map(r => r.attr)].filter(Boolean),
  };
}
