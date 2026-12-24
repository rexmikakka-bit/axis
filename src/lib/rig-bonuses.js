// What an ordinary ship rig does, spelled out for its Info page: "+20% Optimal range (hybrid
// turrets)" and "+10% Powergrid need (hybrid turrets)" instead of the bare maxRangeBonus 20 and
// drawback 10 the attribute list shows. Read from the rig's own effects, so every rig is covered
// without a table of them. Synchronizers have their own section (lib/synchronizer.js).
import { TYPES, EFFECTS_DATA, ATTR_META } from "../dogma-engine-init.js";
import { SYNCHRONIZER_GROUP, targetLabel, scopeOf } from "./synchronizer.js";
import { correctedHighIsGood } from "./compare.js";

const RIG_SLOT_EFFECT = 2663, SHIP_MODULE_CATEGORY = 7;
const attrName = (id) => ATTR_META[id]?.n ?? ATTR_META[String(id)]?.n ?? null;
const isResonance = (n) => /DamageResonance$/.test(n ?? "");
// Most rigs name their penalty: every rig's `drawback`, plus a pirate rig's *Penalty attribute
// (rigShieldArmorHullHitpointsPenalty, rigDroneControlRangePenalty). Not all of them do: a Processor
// Overclocking Unit's shield recharge penalty is a plain shieldRechargeRateMultiplier, and a Higgs
// So on a rig with no named penalty, a change that makes the ship worse is the drawback. Only there:
// an Engine Thermal Shielding's +20% propulsion cycle time is its bonus (less cap per second), though
// a longer cycle reads as worse anywhere else.
const isNamedDrawback = (attr) => attr === "drawback" || /Penalty$/.test(attr);
function isDrawback(attr, m, value, named) {
  if (named) return isNamedDrawback(attr);
  const up = m.operation === 6 || m.operation === 2 ? value > 0
           : m.operation === 3 ? value < 0
           : m.operation === 0 || m.operation === 4 ? value > 1 : null;
  if (up === null || value === 0 || ((m.operation === 0 || m.operation === 4) && value === 1)) return false;
  return up !== correctedHighIsGood(m.modifiedAttributeID);
}

/**
 * A ship rig's bonuses and drawbacks, or null for anything else:
 * {bonuses: [row], drawbacks: [row]}, row = {attr, op, target, label}. `attr` is the rig's own
 * attribute holding the number, so the page can read its current (skilled) value; `op` and `target`
 * say how to print it (rigLine below). Rows that print the same label for the same attribute are one
 * row, their scopes joined: an armor rig's drawback on all three HP layers, say.
 */
export function rigBonuses(typeID) {
  const td = TYPES[typeID] ?? TYPES[String(typeID)];
  if (!td || td.c !== SHIP_MODULE_CATEGORY || Number(td.g) === SYNCHRONIZER_GROUP || !(td.e ?? []).includes(RIG_SLOT_EFFECT)) return null;
  const attrs = td.attrs ?? {};
  const bonuses = [], drawbacks = [];
  const named = Object.keys(attrs).some(isNamedDrawback);
  for (const eid of td.e) {
    for (const m of EFFECTS_DATA[eid]?.m ?? EFFECTS_DATA[String(eid)]?.m ?? []) {
      // itemID is the rig changing itself; an assignment (a Higgs Anchor's warpBubbleImmune) is not a
      // number anyone reads as a bonus.
      if (m.domain === "itemID" || m.operation === 7 || m.operation === -1) continue;
      const attr = attrName(m.modifyingAttributeID), target = attrName(m.modifiedAttributeID);
      // A resistance effect names all four resonances; the rig carries only the one it bonuses.
      if (!attr || !target || typeof attrs[attr] !== "number") continue;
      const list = isDrawback(attr, m, attrs[attr], named) ? drawbacks : bonuses;
      const label = targetLabel(target), scope = scopeOf(m);
      const same = list.find(r => r.attr === attr && r.label === label && r.op === m.operation);
      if (same) { if (scope && !same.scopes.includes(scope)) same.scopes.push(scope); continue; }
      list.push({ attr, op: m.operation, target, label, scopes: scope ? [scope] : [] });
    }
  }
  if (!bonuses.length && !drawbacks.length) return null;
  const done = (r) => ({ attr: r.attr, op: r.op, target: r.target, label: r.scopes.length ? `${r.label} (${r.scopes.join(", ")})` : r.label });
  return { bonuses: bonuses.map(done), drawbacks: drawbacks.map(done) };
}

// The number a row prints, from the attribute's value: a percentage for the multiplying operations
// (op 6 holds the percentage, ops 0 and 4 a factor), a plain amount for an add. A resonance going
// down is a resistance going up, so its sign flips, as the attribute list already shows it.
export function rigLine(row, value) {
  const sign = (v) => v >= 0 ? "+" : "−";
  const num = (v) => String(Math.round(Math.abs(v) * 100) / 100);
  if (row.op === 2 || row.op === 3) {
    const v = row.op === 3 ? -value : value;
    const metres = /Distance$|Range$/.test(row.target) && Math.abs(v) >= 1000;
    return metres ? `${sign(v)}${num(v / 1000)} km` : `${sign(v)}${num(v)}`;
  }
  let pct = row.op === 6 ? value : (value - 1) * 100;
  if (isResonance(row.target)) pct = -pct;
  return `${sign(pct)}${num(pct)}%`;
}
