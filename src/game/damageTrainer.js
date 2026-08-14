/**
 * The "guess the damage" trainer: picks a random attacker/move/defender
 * from the curated pool, runs it through the real calc engine (stats +
 * types + damage), and lets the caller score a percent-of-HP guess
 * against the actual range.
 *
 * Some matchups now carry a hidden-info twist — a POSSIBLE-confidence
 * item finding (Life Orb on the attacker, or Assault Vest on the
 * defender when the move is special) that the player is shown as a clue
 * but not told the truth of. This is what modifiers.js's confidence
 * tiers and damage.js's alternate-range computation were actually built
 * for: `result.alternates` already contains the "if this is real"
 * range, so the trainer just has to pick a secret ground truth and score
 * against whichever range turns out correct — the same reasoning a real
 * ladder match demands.
 */

import { getSpecies, getMove, isSpreadMove } from "../data/dex.js";
import { TRAINER_POOL } from "../data/trainerPool.js";
import { calcStat, natureMultiplierFor } from "../calc/stats.js";
import { calcVGCDamageRange } from "../calc/damage.js";
import { CONFIDENCE } from "../calc/modifiers.js";

const LEVEL = 50;
const HIDDEN_INFO_CHANCE = 0.5; // how often a matchup carries a twist at all

function pickRandom(list) {
  return list[Math.floor(Math.random() * list.length)];
}

function statNamesFor(category) {
  return category === "Special" ? { off: "spa", def: "spd" } : { off: "atk", def: "def" };
}

// Picks at most one plausible hidden-info twist for this move, or null
// for a "clean read" matchup with full information. Assault Vest is only
// offered against special moves — it does nothing against physical ones,
// so proposing it there would be a clue with no actual stakes.
function pickHiddenInfoTwist(move) {
  if (Math.random() >= HIDDEN_INFO_CHANCE) return null;

  const eligible = [{ name: "Life Orb", side: "attacker" }];
  if (move.category === "Special") {
    eligible.push({ name: "Assault Vest", side: "defender" });
  }

  const choice = pickRandom(eligible);
  return { ...choice, isReal: Math.random() < 0.5 };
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

  const twist = pickHiddenInfoTwist(move);
  const attackerItemFindings = [];
  const defenderItemFindings = [];
  if (twist) {
    const finding = { name: twist.name, confidence: CONFIDENCE.POSSIBLE, turn: 1 };
    (twist.side === "attacker" ? attackerItemFindings : defenderItemFindings).push(finding);
  }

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
      itemFindings: attackerItemFindings,
    },
    defender: {
      baseStat: defenderStat,
      statName: defStat,
      types: defenderTypes,
      maxHp: defenderMaxHp,
      abilityFindings: [],
      itemFindings: defenderItemFindings,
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
    // isReal is the secret ground truth — UI code should only reveal it
    // after the player has guessed, not before.
    hiddenInfo: twist ? { name: twist.name, side: twist.side, isReal: twist.isReal } : null,
  };
}

// The range a guess should actually be scored against: the primary range
// if there's no twist (or the twist turned out false), or the matching
// alternate range if the twist turned out true. Falls back to the
// primary range if no matching alternate was computed — this isn't just
// defensive: it's the correct answer when the matchup is a type immunity
// (e.g. a secretly-Assault-Vest Dark-type defender against a Psychic
// move), where damage.js rightly omits a no-op alternate since the item
// can't turn 0 damage into anything else.
function correctRangeFor(matchup) {
  if (!matchup.hiddenInfo || !matchup.hiddenInfo.isReal) return matchup.result;
  const alt = matchup.result.alternates.find((a) => a.name === matchup.hiddenInfo.name);
  return alt ? alt.range : matchup.result;
}

// A guess is scored as a hit if it lands inside the real min/max percent
// range; otherwise it's off by however far outside that range it fell.
function scoreGuess(guessPercent, range) {
  const { minPercent, maxPercent } = range;
  if (guessPercent >= minPercent && guessPercent <= maxPercent) {
    return { hit: true, distance: 0 };
  }
  const distance = guessPercent < minPercent ? minPercent - guessPercent : guessPercent - maxPercent;
  return { hit: false, distance };
}

export { generateMatchup, scoreGuess, correctRangeFor, LEVEL };
