/**
 * The "guess the damage" trainer: picks a random attacker/move/defender
 * from the curated pool, runs it through the real calc engine (stats +
 * types + damage), and lets the caller score a percent-of-HP guess
 * against the actual range.
 *
 * Two different kinds of "extra info" show up in a matchup, and they're
 * deliberately modeled differently:
 *
 * - Hidden-info twists: a POSSIBLE-confidence item finding (Life Orb,
 *   Choice Band/Specs, Assault Vest) or ability finding (Multiscale) that
 *   the player is shown as a clue but not told the truth of. This is
 *   what modifiers.js's confidence tiers and damage.js's alternate-range
 *   computation were built for — `result.alternates` already has the "if
 *   this is real" range, so the trainer just picks a secret ground truth
 *   and scores against whichever range turns out correct.
 * - Confirmed conditions: Intimidate is NOT modeled as a guessable twist,
 *   because it isn't hidden information in a real game — the moment an
 *   Intimidate user switches in, you see the message. Making it a coin
 *   flip the player has to guess about would contradict the app's own
 *   CONFIRMED/POSSIBLE distinction. Instead, when it applies, it's
 *   disclosed plainly up front and folded straight into the primary
 *   calc — the skill being trained is remembering to account for a known
 *   fact, not detecting an unknown one.
 *
 * Both are gated by which abilities a species can actually have
 * (dex.js's speciesCanHaveAbility) — Multiscale is essentially only
 * Dragonite, and Intimidate here is Landorus-Therian/Incineroar; offering
 * either on an arbitrary species would be a fabricated possibility, not
 * a training scenario.
 */

import { getSpecies, getMove, isSpreadMove, speciesCanHaveAbility } from "../data/dex.js";
import { TRAINER_POOL } from "../data/trainerPool.js";
import { calcStat, natureMultiplierFor } from "../calc/stats.js";
import { calcVGCDamageRange } from "../calc/damage.js";
import { CONFIDENCE } from "../calc/modifiers.js";

const LEVEL = 50;
const HIDDEN_INFO_CHANCE = 0.5; // how often a matchup carries a twist at all
const INTIMIDATE_CHANCE = 0.5; // how often an eligible defender's Intimidate is in play

function pickRandom(list) {
  return list[Math.floor(Math.random() * list.length)];
}

function statNamesFor(category) {
  return category === "Special" ? { off: "spa", def: "spd" } : { off: "atk", def: "def" };
}

// Item twists: any Pokemon can plausibly hold any item, so these are
// gated only by move category, not species. Choice Band only matters for
// physical attackers, Choice Specs/Assault Vest only for special ones —
// offering the wrong one would be a clue with no actual stakes, same
// reasoning as the original Assault Vest-only-on-special-moves rule.
function itemTwistCandidates(move) {
  const candidates = [{ name: "Life Orb", side: "attacker", kind: "item" }];
  if (move.category === "Physical") {
    candidates.push({ name: "Choice Band", side: "attacker", kind: "item" });
  } else {
    candidates.push({ name: "Choice Specs", side: "attacker", kind: "item" });
    candidates.push({ name: "Assault Vest", side: "defender", kind: "item" });
  }
  return candidates;
}

// Ability twists: gated by whether the defender species can actually
// have the ability in question.
function abilityTwistCandidates(defenderSpecies) {
  const candidates = [];
  if (speciesCanHaveAbility(defenderSpecies, "Multiscale")) {
    candidates.push({ name: "Multiscale/Sturdy-like bulk (behavioral)", side: "defender", kind: "ability" });
  }
  return candidates;
}

// Picks at most one plausible hidden-info twist for this matchup, or
// null for a "clean read" with full information.
function pickHiddenInfoTwist(move, defenderSpecies) {
  if (Math.random() >= HIDDEN_INFO_CHANCE) return null;
  const eligible = [...itemTwistCandidates(move), ...abilityTwistCandidates(defenderSpecies)];
  const choice = pickRandom(eligible);
  return { ...choice, isReal: Math.random() < 0.5 };
}

// Intimidate only matters here when the move is physical (it drops
// Attack, not Sp.Atk) and the defender is a species that can actually
// have it. When both hold, it's a coin flip whether this particular
// scenario includes an earlier Intimidate switch-in from the defender's
// side — but once decided, it's disclosed as fact, never guessed.
function rollConfirmedIntimidate(move, defenderSpecies) {
  if (move.category !== "Physical") return false;
  if (!speciesCanHaveAbility(defenderSpecies, "Intimidate")) return false;
  return Math.random() < INTIMIDATE_CHANCE;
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

  const attackerAbilityFindings = [];
  const attackerItemFindings = [];
  const defenderAbilityFindings = [];
  const defenderItemFindings = [];

  const confirmedIntimidate = rollConfirmedIntimidate(move, defenderSpecies);
  if (confirmedIntimidate) {
    attackerAbilityFindings.push({ name: "Intimidate", confidence: CONFIDENCE.CONFIRMED, turn: 1 });
  }

  const twist = pickHiddenInfoTwist(move, defenderSpecies);
  if (twist) {
    const finding = { name: twist.name, confidence: CONFIDENCE.POSSIBLE, turn: 1 };
    const targetArray =
      twist.side === "attacker"
        ? twist.kind === "ability"
          ? attackerAbilityFindings
          : attackerItemFindings
        : twist.kind === "ability"
          ? defenderAbilityFindings
          : defenderItemFindings;
    targetArray.push(finding);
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
      abilityFindings: attackerAbilityFindings,
      itemFindings: attackerItemFindings,
    },
    defender: {
      baseStat: defenderStat,
      statName: defStat,
      types: defenderTypes,
      maxHp: defenderMaxHp,
      abilityFindings: defenderAbilityFindings,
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
    // Disclosed up front, not guessed — see the module comment.
    confirmedIntimidate,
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
