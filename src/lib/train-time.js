// How long the missing skills on a fit take to train (the pilot sheet's estimate).
//
// EVE's own numbers: a skill of rank R needs 250·R·2^(2.5·(L−1)) skill points for level L (rounded
// up: 250, 1,415, 8,000, 45,255, 256,000 at rank 1), and trains at primary + secondary/2 skill
// points a minute, the two attributes being the skill's own primaryAttribute/secondaryAttribute.
//
// Starts from the START of the level the pilot has, since the sheet stores levels, not partial
// skill points; and ignores Alpha's half speed and any boosters. Attributes come from ESI when the
// pilot is a synced character (which ESI reports without implants, so a pilot on +5s trains faster
// than this says), otherwise DEFAULT_ATTRIBUTES.
import { SKILL_CATALOG, TYPES } from '../calc.js';

const ATTR_NAMES = { 164: 'charisma', 165: 'intelligence', 166: 'memory', 167: 'perception', 168: 'willpower' };
export const DEFAULT_ATTRIBUTES = { charisma: 20, intelligence: 20, memory: 20, perception: 20, willpower: 20 };

export const spForLevel = (rank, level) => level <= 0 ? 0 : Math.ceil(250 * rank * 2 ** (2.5 * (level - 1)));

/** Seconds to train skill `typeID` from level `have` to `required` with `attrs`, or null if unknown. */
export function skillTrainSeconds(typeID, have, required, attrs = DEFAULT_ATTRIBUTES) {
  const a = (TYPES[typeID] ?? TYPES[String(typeID)])?.a;
  if (!a?.skillTimeConstant) return null;
  const pri = attrs[ATTR_NAMES[a.primaryAttribute]], sec = attrs[ATTR_NAMES[a.secondaryAttribute]];
  if (typeof pri !== 'number' || typeof sec !== 'number') return null;
  const sp = spForLevel(a.skillTimeConstant, required) - spForLevel(a.skillTimeConstant, have);
  return sp > 0 ? sp / (pri + sec / 2) * 60 : 0;
}

/** checkFitSkills' `missing` with `seconds` on each entry, plus the total (null if any is unknown). */
export function missingTrainTime(missing, attrs = DEFAULT_ATTRIBUTES) {
  let total = 0;
  const rows = missing.map(m => {
    const typeID = SKILL_CATALOG.find(e => e.key === m.key)?.typeID;
    const seconds = typeID ? skillTrainSeconds(typeID, m.have, m.required, attrs) : null;
    if (seconds == null) total = null; else if (total != null) total += seconds;
    return { ...m, seconds };
  });
  return { rows, total };
}

/** "3d 4h", "5h 12m", "14m": the two largest units, as the EVE client shows a training queue. */
export function fmtTrainTime(s) {
  if (s == null) return '—';
  const m = Math.ceil(s / 60), d = Math.floor(m / 1440), h = Math.floor(m % 1440 / 60), mm = m % 60;
  return d ? `${d}d ${h}h` : h ? `${h}h ${mm}m` : `${mm}m`;
}
