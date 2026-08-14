/**
 * Stat-stage calc: turns a Pokemon's base stat into the number that
 * actually feeds the damage formula — applying stat stages, plus the
 * item/ability effects that modify the *stat itself* rather than the
 * final damage number (Choice Scarf, Assault Vest, Intimidate — see the
 * comment on DAMAGE_EFFECTS in modifiers.js for why those don't belong
 * there).
 *
 * Same honesty rule as modifiers.js: only CONFIRMED/LIKELY findings feed
 * the number this module produces. POSSIBLE findings are the caller's job
 * to show as an alternate branch, same as buildModifierStack does.
 */

import { CONFIDENCE } from "./modifiers.js";

// ---------- Base stat formula ----------

function calcStat({ base, iv = 31, ev = 0, level = 50, isHP = false, natureMultiplier = 1 }) {
  const core = Math.floor(((2 * base + iv + Math.floor(ev / 4)) * level) / 100);
  if (isHP) {
    if (base === 1) return 1; // Shedinja — HP is always 1, formula doesn't apply
    return core + level + 10;
  }
  return Math.floor((core + 5) * natureMultiplier);
}

// The widest a stat can possibly be at a given level: 0 IV/EV with a
// hindering nature at one end, 31 IV/252 EV with a boosting nature at the
// other. This is what the "exceeds any valid nature/EV combo" behavioral
// signatures in modifiers.js (e.g. Choice Scarf's speed tell) need in
// order to actually be computable instead of just an aspirational field
// on an event object — an observed stat outside this range can only be
// explained by an item/ability multiplier, not a spread choice.
function statRange({ base, level = 50, isHP = false }) {
  if (isHP) {
    return {
      min: calcStat({ base, iv: 0, ev: 0, level, isHP: true }),
      max: calcStat({ base, iv: 31, ev: 252, level, isHP: true }),
    };
  }
  return {
    min: calcStat({ base, iv: 0, ev: 0, level, natureMultiplier: 0.9 }),
    max: calcStat({ base, iv: 31, ev: 252, level, natureMultiplier: 1.1 }),
  };
}

function exceedsValidRange(observedStat, { base, level = 50, isHP = false }) {
  return observedStat > statRange({ base, level, isHP }).max;
}

// ---------- Natures ----------
// Each nature boosts one stat 10% and lowers another; neutral natures
// affect neither. Look up a nature name to get the right multiplier for
// whichever stat is currently being computed.

const NATURES = {
  Hardy: {}, Lonely: { boosts: "atk", lowers: "def" }, Brave: { boosts: "atk", lowers: "spe" },
  Adamant: { boosts: "atk", lowers: "spa" }, Naughty: { boosts: "atk", lowers: "spd" },
  Bold: { boosts: "def", lowers: "atk" }, Docile: {}, Relaxed: { boosts: "def", lowers: "spe" },
  Impish: { boosts: "def", lowers: "spa" }, Lax: { boosts: "def", lowers: "spd" },
  Timid: { boosts: "spe", lowers: "atk" }, Hasty: { boosts: "spe", lowers: "def" },
  Serious: {}, Jolly: { boosts: "spe", lowers: "spa" }, Naive: { boosts: "spe", lowers: "spd" },
  Modest: { boosts: "spa", lowers: "atk" }, Mild: { boosts: "spa", lowers: "def" },
  Quiet: { boosts: "spa", lowers: "spe" }, Bashful: {}, Rash: { boosts: "spa", lowers: "spd" },
  Calm: { boosts: "spd", lowers: "atk" }, Gentle: { boosts: "spd", lowers: "def" },
  Sassy: { boosts: "spd", lowers: "spe" }, Careful: { boosts: "spd", lowers: "spa" }, Quirky: {},
};

function natureMultiplierFor(natureName, statName) {
  const nature = NATURES[natureName];
  if (!nature) return 1;
  if (nature.boosts === statName) return 1.1;
  if (nature.lowers === statName) return 0.9;
  return 1;
}

// ---------- Stat stages (-6 to +6) ----------

const STAT_STAGE_MULTIPLIERS = {
  "-6": 2 / 8, "-5": 2 / 7, "-4": 2 / 6, "-3": 2 / 5, "-2": 2 / 4, "-1": 2 / 3,
  "0": 1,
  "1": 3 / 2, "2": 4 / 2, "3": 5 / 2, "4": 6 / 2, "5": 7 / 2, "6": 8 / 2,
};

function applyStatStage(stat, stage) {
  const clamped = Math.max(-6, Math.min(6, stage));
  return Math.floor(stat * STAT_STAGE_MULTIPLIERS[String(clamped)]);
}

// ---------- Ability effects on stage ----------
// Intimidate is visible (a battle-log message), so it's CONFIRMED the same
// way weather is — no inference needed. It's the only stage-changing
// ability modifiers.js currently detects; other stage changers (Swords
// Dance, Calm Mind, Sticky Web, ...) are just as visible and belong in a
// general "observed stage change" event once a battle-state tracker
// exists, rather than as one-off entries added here per move.

const ABILITY_STAGE_DELTAS = {
  Intimidate: { stat: "atk", delta: -1 },
};

function applyAbilityStageDeltas(baseStage, statName, abilityFindings = []) {
  let stage = baseStage;
  for (const finding of abilityFindings) {
    const effect = ABILITY_STAGE_DELTAS[finding.name];
    const isConfident =
      finding.confidence === CONFIDENCE.CONFIRMED || finding.confidence === CONFIDENCE.LIKELY;
    if (effect && effect.stat === statName && isConfident) {
      stage += effect.delta;
    }
  }
  return Math.max(-6, Math.min(6, stage));
}

// ---------- Item effects on the stat itself ----------
// Only entries that are unambiguous once detected. The generic "Choice
// item (Scarf/Band/Specs)" finding is deliberately absent — it doesn't
// tell us which of the three it is, and Band/Specs/Scarf boost different
// stats, so applying any one multiplier here would be a guess dressed up
// as fact. "Choice Band"/"Choice Specs" below are different: they name a
// specific, already-resolved item (e.g. once a caller has independently
// established which one it is, or is constructing a known scenario
// rather than inferring from ambiguous behavior), so they're honest to
// apply directly.

const ITEM_STAT_MULTIPLIERS = {
  "Choice Scarf (speed variant)": { stat: "spe", multiplier: 1.5 },
  "Choice Band": { stat: "atk", multiplier: 1.5 },
  "Choice Specs": { stat: "spa", multiplier: 1.5 },
  "Assault Vest": { stat: "spd", multiplier: 1.5 },
};

function applyItemStatMultiplier(stat, statName, itemFindings = []) {
  let result = stat;
  for (const finding of itemFindings) {
    const effect = ITEM_STAT_MULTIPLIERS[finding.name];
    const isConfident =
      finding.confidence === CONFIDENCE.CONFIRMED || finding.confidence === CONFIDENCE.LIKELY;
    if (effect && effect.stat === statName && isConfident) {
      result = Math.floor(result * effect.multiplier);
    }
  }
  return result;
}

// ---------- Put it together ----------
// baseStage is whatever the caller is already tracking as this Pokemon's
// current stat stage from visible boosts/drops, BEFORE the ability
// findings passed in here are folded in.
//
// ignoreStage models Unaware: stat stage changes (including Intimidate's)
// are read as if they never happened, but a held item is real equipment,
// not a stat change, so its multiplier still applies.

function resolveEffectiveStat({
  baseStat,
  statName,
  baseStage = 0,
  ignoreStage = false,
  abilityFindings = [],
  itemFindings = [],
}) {
  const stage = applyAbilityStageDeltas(baseStage, statName, abilityFindings);
  let stat = ignoreStage ? Math.floor(baseStat) : applyStatStage(baseStat, stage);
  stat = applyItemStatMultiplier(stat, statName, itemFindings);
  return stat;
}

export {
  NATURES,
  STAT_STAGE_MULTIPLIERS,
  ABILITY_STAGE_DELTAS,
  ITEM_STAT_MULTIPLIERS,
  statRange,
  exceedsValidRange,
  calcStat,
  natureMultiplierFor,
  applyStatStage,
  applyAbilityStageDeltas,
  applyItemStatMultiplier,
  resolveEffectiveStat,
};
