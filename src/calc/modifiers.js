/**
 * Modifier tracking for the damage calc.
 *
 * Weather and terrain are always CONFIRMED — they're shown on screen, no
 * inference needed. Abilities and items usually aren't announced, so most
 * of this module is about inferring them from behavior and tagging every
 * fact with a confidence tier so the calc never overstates certainty.
 */

const CONFIDENCE = {
  CONFIRMED: "confirmed", // seen directly: battle log text, on-screen icon
  LIKELY: "likely",       // one strong behavioral signal, little ambiguity
  POSSIBLE: "possible",   // a weak or ambiguous signal, multiple explanations fit
  UNKNOWN: "unknown",     // no evidence either way — assume no effect
};

// ---------- Weather / terrain: always confirmed, always visible ----------

const WEATHER_MODIFIERS = {
  none: {},
  sun: { fire: 1.5, water: 0.5 },
  rain: { water: 1.5, fire: 0.5 },
  sand: {}, // no direct damage mult; grants Rock types 1.5x Sp.Def (handled separately)
  snow: {}, // grants Ice types 1.5x Def (handled separately)
};

const TERRAIN_MODIFIERS = {
  none: {},
  electric: { electric: 1.3 },
  grassy: { grass: 1.3 },
  psychic: { psychic: 1.3 },
  misty: { dragon: 0.5 },
};

// ---------- Ability detection ----------
// "explicit" triggers fire when the game shows a message/animation — those
// are always confirmed. "behavioral" triggers are inferred from a stat or
// damage anomaly that doesn't have another explanation.

const ABILITY_SIGNATURES = [
  {
    name: "Intimidate",
    detect: (event) => event.type === "switch_in_message" && event.text === "intimidate_lowered_attack",
    confidence: CONFIDENCE.CONFIRMED,
  },
  {
    name: "Drizzle/Drought/Sand Stream/Snow Warning",
    detect: (event) => event.type === "weather_summoned_on_switch_in",
    confidence: CONFIDENCE.CONFIRMED,
  },
  {
    name: "Unaware (behavioral)",
    detect: (event) =>
      event.type === "damage_lower_than_expected" &&
      event.expectedRange &&
      event.actualPercent < event.expectedRange.min * 0.6 &&
      event.attackerHasStatBoosts, // took much less than expected despite your boosted stats
    confidence: CONFIDENCE.POSSIBLE, // could also be a bulk EV spread — genuinely ambiguous
  },
  {
    name: "Multiscale/Sturdy-like bulk (behavioral)",
    detect: (event) =>
      event.type === "damage_lower_than_expected" &&
      event.defenderAtFullHP === true &&
      event.actualPercent < event.expectedRange.min * 0.55,
    confidence: CONFIDENCE.LIKELY,
  },
];

// ---------- Item detection ----------

const ITEM_SIGNATURES = [
  {
    name: "Choice item (Scarf/Band/Specs)",
    detect: (event) =>
      event.type === "move_pattern" &&
      event.sameMoveRepeatedTurns >= 2 &&
      event.couldHaveUsedDifferentMove === true,
    confidence: CONFIDENCE.LIKELY,
    // which Choice item depends on which stat looks boosted — resolved separately
  },
  {
    name: "Choice Scarf (speed variant)",
    detect: (event) =>
      event.type === "move_pattern" &&
      event.sameMoveRepeatedTurns >= 2 &&
      event.speedHigherThanAnyValidNatureEVCombo === true, // exceeds the normal max — needs 1.5x
    confidence: CONFIDENCE.LIKELY,
  },
  {
    name: "Life Orb",
    detect: (event) =>
      event.type === "hp_loss_after_attacking" &&
      !event.moveHasRecoil &&
      event.hpLostPercent >= 8 &&
      event.hpLostPercent <= 12,
    confidence: CONFIDENCE.LIKELY,
  },
  {
    name: "Focus Sash (or Sturdy — needs species check)",
    detect: (event) =>
      event.type === "survived_lethal_hit" &&
      event.defenderHpBefore === event.defenderMaxHp && // was at full HP
      event.hpAfter === 1,
    confidence: CONFIDENCE.LIKELY, // ambiguous with Sturdy until you check if species is Sturdy-capable
  },
  {
    name: "Assault Vest",
    detect: (event) =>
      event.type === "no_status_move_used_all_game" &&
      event.tookLessSpecialDamageThanBaseStatsSuggest === true,
    confidence: CONFIDENCE.POSSIBLE,
  },
];

// ---------- Resolve all signatures against a stream of battle events ----------

function detectModifiers(events, signatures) {
  const findings = [];
  for (const event of events) {
    for (const sig of signatures) {
      if (sig.detect(event)) {
        findings.push({ name: sig.name, confidence: sig.confidence, turn: event.turn });
      }
    }
  }
  return findings;
}

// ---------- Damage effect for each ability/item finding ----------
// Only findings whose effect is a genuine *final-stage* multiplier — same
// stage as weather/terrain/Life Orb/Multiscale — belong here. Choice Band/
// Specs/Scarf and Intimidate instead scale the raw Attack/Sp.Atk stat
// *before* the damage formula runs; faking that as a post-hoc multiplier
// on the final number is a different (and slightly wrong) calculation, so
// those are deliberately left out — apply them wherever the attacking/
// defending stat itself gets computed, upstream of this module.
//
// Each entry is a function of context so effects that depend on the move
// (e.g. Assault Vest only helps against special moves) can return null —
// "no multiplier to apply" — instead of guessing.

const DAMAGE_EFFECTS = {
  "Life Orb": () => 1.3, // 1.3x damage dealt by the holder, regardless of move

  "Multiscale/Sturdy-like bulk (behavioral)": (ctx) => (ctx.side === "defender" ? 0.5 : null),

  // Deliberately absent (no final-stage multiplier — see comment above):
  //   "Choice item (Scarf/Band/Specs)"      -> ambiguous, and even when
  //                                             resolved, Band/Specs scale
  //                                             the attack stat, not this.
  //   "Choice Scarf (speed variant)"        -> speed only, no damage effect.
  //   "Assault Vest"                        -> +50% Sp.Def is a stat
  //                                             multiplier, same category
  //                                             as Choice Band/Specs — see
  //                                             stats.js, not here.
  //   "Intimidate"                          -> scales the Attack stat.
  //   "Unaware (behavioral)"                -> ignores stat stages, isn't
  //                                             itself a stat/damage mult.
};

// ---------- Build the final modifier stack for the damage calc ----------
// Only CONFIRMED and LIKELY findings feed the primary calc number.
// POSSIBLE findings get shown as an alternate "if this is X instead" branch,
// rather than silently folded in — same honesty principle as the EV ranges.
//
// `side` is which Pokemon in this matchup the finding is attached to
// ("attacker" or "defender"); `moveCategory` is "physical" or "special".
// Both are only needed to resolve conditional effects like Assault Vest.

function buildModifierStack({
  weather,
  terrain,
  moveType,
  moveCategory,
  side = "defender",
  abilityFindings,
  itemFindings,
}) {
  const stack = { value: 1, sources: [] };

  const weatherMult = WEATHER_MODIFIERS[weather]?.[moveType];
  if (weatherMult) {
    stack.value *= weatherMult;
    stack.sources.push({ name: weather, confidence: CONFIDENCE.CONFIRMED, multiplier: weatherMult });
  }

  const terrainMult = TERRAIN_MODIFIERS[terrain]?.[moveType];
  if (terrainMult) {
    stack.value *= terrainMult;
    stack.sources.push({ name: terrain, confidence: CONFIDENCE.CONFIRMED, multiplier: terrainMult });
  }

  const primaryFindings = [...abilityFindings, ...itemFindings].filter(
    (f) => f.confidence === CONFIDENCE.CONFIRMED || f.confidence === CONFIDENCE.LIKELY
  );
  const alternates = [...abilityFindings, ...itemFindings].filter(
    (f) => f.confidence === CONFIDENCE.POSSIBLE
  );

  const ctx = { side, moveCategory };
  for (const finding of primaryFindings) {
    const resolveEffect = DAMAGE_EFFECTS[finding.name];
    const multiplier = resolveEffect ? resolveEffect(ctx) : null;
    if (multiplier != null) {
      stack.value *= multiplier;
      stack.sources.push({ name: finding.name, confidence: finding.confidence, multiplier });
    }
  }

  return { ...stack, primaryFindings, alternates };
}

module.exports = {
  CONFIDENCE,
  WEATHER_MODIFIERS,
  TERRAIN_MODIFIERS,
  ABILITY_SIGNATURES,
  ITEM_SIGNATURES,
  DAMAGE_EFFECTS,
  detectModifiers,
  buildModifierStack,
};
