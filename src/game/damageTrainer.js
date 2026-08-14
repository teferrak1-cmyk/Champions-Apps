/**
 * The "guess the damage" trainer: picks a random attacker/move/defender
 * from the curated pool, runs it through the real calc engine (stats +
 * types + damage), and lets the caller score a percent-of-HP guess
 * against the actual range.
 *
 * v1 assumes full information (no hidden items/abilities) — it's here to
 * exercise the calc engine end-to-end with real Pokemon data. Layering in
 * modifiers.js's confidence-tagged inference (so the trainer can hide an
 * opponent's item/ability and make you reason under uncertainty, the way
 * a real ladder match would) is the natural next step once there's a
 * reason to plug it in here.
 */

import { getSpecies, getMove, isSpreadMove } from "../data/dex.js";
import { TRAINER_POOL } from "../data/trainerPool.js";
import { calcStat, natureMultiplierFor } from "../calc/stats.js";
import { calcVGCDamageRange } from "../calc/damage.js";

const LEVEL = 50;

function pickRandom(list) {
  return list[Math.floor(Math.random() * list.length)];
}

function statNamesFor(category) {
  return category === "Special" ? { off: "spa", def: "spd" } : { off: "atk", def: "def" };
}

function generateMatchup() {
  const attackerEntry = pickRandom(TRAINER_POOL);
  let defenderEntry = pickRandom(TRAINER_POOL);
  while (defenderEntry === attackerEntry) {
    defenderEntry = pickRandom(TRAINER_POOL);
  }

  const attackerSpecies = getSpecies(attackerEntry.species);
  const defenderSpecies = getSpecies(defenderEntry.species);
  const move = getMove(pickRandom(attackerEntry.moves));
  const { off: offStat, def: defStat } = statNamesFor(move.category);

  // Standard "invested" assumption: max EVs + a boosting nature in the
  // stat that's actually in play. Not every real set runs this, but it's
  // a reasonable default until the trainer can show/hide known spreads.
  const offensiveNature = move.category === "Special" ? "Modest" : "Adamant";
  const defensiveNature = move.category === "Special" ? "Calm" : "Bold";

  const attackerStat = calcStat({
    base: attackerSpecies.baseStats[offStat],
    iv: 31,
    ev: 252,
    level: LEVEL,
    natureMultiplier: natureMultiplierFor(offensiveNature, offStat),
  });

  const defenderStat = calcStat({
    base: defenderSpecies.baseStats[defStat],
    iv: 31,
    ev: 252,
    level: LEVEL,
    natureMultiplier: natureMultiplierFor(defensiveNature, defStat),
  });

  const defenderMaxHp = calcStat({
    base: defenderSpecies.baseStats.hp,
    iv: 31,
    ev: 252,
    level: LEVEL,
    isHP: true,
  });

  const moveType = move.type.toLowerCase();
  const attackerTypes = attackerSpecies.types.map((t) => t.toLowerCase());
  const defenderTypes = defenderSpecies.types.map((t) => t.toLowerCase());

  const result = calcVGCDamageRange({
    level: LEVEL,
    power: move.basePower,
    moveType,
    isSpreadMove: isSpreadMove(move),
    attacker: {
      baseStat: attackerStat,
      statName: offStat,
      isSTAB: attackerTypes.includes(moveType),
      abilityFindings: [],
      itemFindings: [],
    },
    defender: {
      baseStat: defenderStat,
      statName: defStat,
      types: defenderTypes,
      maxHp: defenderMaxHp,
      abilityFindings: [],
      itemFindings: [],
    },
  });

  return {
    attacker: { species: attackerSpecies.name, types: attackerSpecies.types },
    defender: { species: defenderSpecies.name, types: defenderSpecies.types, maxHp: defenderMaxHp },
    move: {
      name: move.name,
      type: move.type,
      category: move.category,
      basePower: move.basePower,
      isSpreadMove: isSpreadMove(move),
    },
    result,
  };
}

// A guess is scored as a hit if it lands inside the real min/max percent
// range; otherwise it's off by however far outside that range it fell.
function scoreGuess(guessPercent, result) {
  const { minPercent, maxPercent } = result;
  if (guessPercent >= minPercent && guessPercent <= maxPercent) {
    return { hit: true, distance: 0 };
  }
  const distance = guessPercent < minPercent ? minPercent - guessPercent : guessPercent - maxPercent;
  return { hit: false, distance };
}

export { generateMatchup, scoreGuess, LEVEL };
