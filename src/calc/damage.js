/**
 * The damage formula itself, plus the top-level composition that ties
 * stats.js (raw stat -> effective stat), modifiers.js (weather/terrain/
 * item/ability findings -> final multiplier), and types.js (type chart)
 * together into an actual damage range.
 *
 * This uses the standard single-floor approximation of the damage
 * formula (floor once at the end) rather than cartridge-perfect
 * per-stage truncation. It's the same simplification most fan damage
 * calculators use and is accurate to within a point or two — good enough
 * for ladder practice, not claimed to be bit-perfect.
 */

const { CONFIDENCE, buildModifierStack, DAMAGE_EFFECTS } = require("./modifiers");
const { resolveEffectiveStat, ITEM_STAT_MULTIPLIERS, ABILITY_STAGE_DELTAS } = require("./stats");
const { typeEffectiveness } = require("./types");

// ---------- Core formula ----------

const RANDOM_FACTORS = [100, 99, 98, 97, 96, 95, 94, 93, 92, 91, 90, 89, 88, 87, 86, 85].map(
  (n) => n / 100
);

function calcBaseDamage({ level, power, attackStat, defenseStat }) {
  return Math.floor((Math.floor((2 * level) / 5 + 2) * power * attackStat) / defenseStat / 50) + 2;
}

function calcDamageRoll({
  level,
  power,
  attackStat,
  defenseStat,
  targetMultiplier = 1,
  isCrit = false,
  randomFactor = 1,
  stabMultiplier = 1,
  typeMultiplier = 1,
  otherMultiplier = 1,
}) {
  if (typeMultiplier === 0 || power === 0) return 0; // immunity / status move: no damage, no minimum-1 floor
  const base = calcBaseDamage({ level, power, attackStat, defenseStat });
  const critMultiplier = isCrit ? 1.5 : 1;
  const total = Math.floor(
    base * targetMultiplier * critMultiplier * randomFactor * stabMultiplier * typeMultiplier * otherMultiplier
  );
  return Math.max(1, total); // games guarantee at least 1 HP of damage when the move connects and isn't immune
}

function calcDamageRange(params) {
  const rolls = RANDOM_FACTORS.map((randomFactor) => calcDamageRoll({ ...params, randomFactor }));
  return { min: Math.min(...rolls), max: Math.max(...rolls), rolls };
}

function percentOfMaxHp(damage, maxHp) {
  return (damage / maxHp) * 100;
}

// ---------- Top-level composition ----------
// `attacker`/`defender` describe one Pokemon each:
//   { baseStat, statName ('atk'|'spa' for attacker, 'def'|'spd' for
//     defender), baseStage, abilityFindings, itemFindings, types,
//     maxHp (defender only), isSTAB, stabMultiplier, ignoreStage }
// baseStat is expected to already be run through stats.js's calcStat —
// this module only handles stage/item/final-multiplier composition, not
// the base-stat formula itself.

function promoteFinding(findings, name) {
  return findings.map((f) => (f.name === name ? { ...f, confidence: CONFIDENCE.LIKELY } : f));
}

function resolveDamageRange({ level, power, moveType, isSpreadMove, weather, terrain, isCrit, attacker, defender }) {
  const moveCategory = attacker.statName === "spa" ? "special" : "physical";

  const attackStat = resolveEffectiveStat({
    baseStat: attacker.baseStat,
    statName: attacker.statName,
    baseStage: attacker.baseStage || 0,
    ignoreStage: attacker.ignoreStage || false,
    abilityFindings: attacker.abilityFindings || [],
    itemFindings: attacker.itemFindings || [],
  });

  const defenseStat = resolveEffectiveStat({
    baseStat: defender.baseStat,
    statName: defender.statName,
    baseStage: defender.baseStage || 0,
    ignoreStage: defender.ignoreStage || false,
    abilityFindings: defender.abilityFindings || [],
    itemFindings: defender.itemFindings || [],
  });

  // Weather/terrain are field-wide, so only apply them once (on the
  // attacker-side call) — the defender-side call passes "none" for both
  // so Life Orb/Multiscale-style item findings still resolve per-side
  // without double-counting the field effects.
  const attackerStack = buildModifierStack({
    weather,
    terrain,
    moveType,
    moveCategory,
    side: "attacker",
    abilityFindings: attacker.abilityFindings || [],
    itemFindings: attacker.itemFindings || [],
  });
  const defenderStack = buildModifierStack({
    weather: "none",
    terrain: "none",
    moveType,
    moveCategory,
    side: "defender",
    abilityFindings: defender.abilityFindings || [],
    itemFindings: defender.itemFindings || [],
  });
  const otherMultiplier = attackerStack.value * defenderStack.value;

  const typeMultiplier = typeEffectiveness(moveType, defender.types || []);
  const stabMultiplier = attacker.isSTAB ? attacker.stabMultiplier || 1.5 : 1;
  const targetMultiplier = isSpreadMove ? 0.75 : 1;

  const range = calcDamageRange({
    level,
    power,
    attackStat,
    defenseStat,
    targetMultiplier,
    isCrit,
    stabMultiplier,
    typeMultiplier,
    otherMultiplier,
  });

  return {
    ...range,
    attackStat,
    defenseStat,
    typeMultiplier,
    minPercent: defender.maxHp ? percentOfMaxHp(range.min, defender.maxHp) : null,
    maxPercent: defender.maxHp ? percentOfMaxHp(range.max, defender.maxHp) : null,
  };
}

// Findings with no resolvable numeric effect anywhere (e.g. the ambiguous
// generic "Choice item (Scarf/Band/Specs)") can't honestly be shown as a
// quantified alternate — this only checks the tables that actually exist.
function hasResolvableEffect(name) {
  return Boolean(DAMAGE_EFFECTS[name] || ITEM_STAT_MULTIPLIERS[name] || ABILITY_STAGE_DELTAS[name]);
}

// Builds the primary (CONFIRMED/LIKELY-only) damage range, plus an
// "if this is X instead" alternate range for every POSSIBLE finding that
// has a quantifiable effect — the promise modifiers.js's own comments
// made but never implemented. Findings with no resolvable effect are
// still surfaced (so the UI can say "possible Choice item"), just
// without a fabricated number attached.
function calcVGCDamageRange({
  level,
  power,
  moveType,
  isSpreadMove = false,
  weather = "none",
  terrain = "none",
  isCrit = false,
  attacker,
  defender,
}) {
  const primary = resolveDamageRange({ level, power, moveType, isSpreadMove, weather, terrain, isCrit, attacker, defender });

  const possibleFindings = [
    ...(attacker.abilityFindings || []).map((f) => ({ ...f, side: "attacker" })),
    ...(attacker.itemFindings || []).map((f) => ({ ...f, side: "attacker" })),
    ...(defender.abilityFindings || []).map((f) => ({ ...f, side: "defender" })),
    ...(defender.itemFindings || []).map((f) => ({ ...f, side: "defender" })),
  ].filter((f) => f.confidence === CONFIDENCE.POSSIBLE);

  const alternates = [];
  for (const finding of possibleFindings) {
    const altAttacker = { ...attacker };
    const altDefender = { ...defender };

    if (finding.name === "Unaware (behavioral)") {
      // Unaware ignores stat stage changes on both sides of the
      // exchange it's involved in, not just its own side.
      altAttacker.ignoreStage = true;
      altDefender.ignoreStage = true;
    } else if (hasResolvableEffect(finding.name)) {
      if (finding.side === "attacker") {
        altAttacker.abilityFindings = promoteFinding(attacker.abilityFindings || [], finding.name);
        altAttacker.itemFindings = promoteFinding(attacker.itemFindings || [], finding.name);
      } else {
        altDefender.abilityFindings = promoteFinding(defender.abilityFindings || [], finding.name);
        altDefender.itemFindings = promoteFinding(defender.itemFindings || [], finding.name);
      }
    } else {
      alternates.push({ name: finding.name, confidence: finding.confidence, side: finding.side, range: null });
      continue;
    }

    const altRange = resolveDamageRange({ level, power, moveType, isSpreadMove, weather, terrain, isCrit, attacker: altAttacker, defender: altDefender });
    if (altRange.min !== primary.min || altRange.max !== primary.max) {
      alternates.push({ name: finding.name, confidence: finding.confidence, side: finding.side, range: altRange });
    }
  }

  return { ...primary, alternates };
}

module.exports = {
  RANDOM_FACTORS,
  calcBaseDamage,
  calcDamageRoll,
  calcDamageRange,
  percentOfMaxHp,
  calcVGCDamageRange,
};
