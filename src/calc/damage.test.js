const test = require("node:test");
const assert = require("node:assert/strict");
const { CONFIDENCE } = require("./modifiers");
const { calcBaseDamage, calcDamageRoll, calcDamageRange, percentOfMaxHp, calcVGCDamageRange } = require("./damage");

test("calcBaseDamage matches hand-checked formula output", () => {
  // level 50, power 80, 150 attack vs 100 defense
  assert.equal(calcBaseDamage({ level: 50, power: 80, attackStat: 150, defenseStat: 100 }), 54);
});

test("calcDamageRoll applies crit/random/STAB/type/other multipliers on top of base", () => {
  const base = { level: 50, power: 80, attackStat: 150, defenseStat: 100 };
  assert.equal(calcDamageRoll({ ...base, randomFactor: 1 }), 54);
  assert.equal(calcDamageRoll({ ...base, randomFactor: 1, stabMultiplier: 1.5 }), 81);
  assert.equal(calcDamageRoll({ ...base, randomFactor: 1, typeMultiplier: 2 }), 108);
  assert.equal(calcDamageRoll({ ...base, randomFactor: 0.85 }), 45);
});

test("typeMultiplier of 0 always deals 0 damage, bypassing the minimum-1 floor", () => {
  assert.equal(calcDamageRoll({ level: 50, power: 80, attackStat: 150, defenseStat: 100, typeMultiplier: 0 }), 0);
});

test("power of 0 (status move) deals 0 damage", () => {
  assert.equal(calcDamageRoll({ level: 50, power: 0, attackStat: 150, defenseStat: 100 }), 0);
});

test("damage is never floored below 1 when the move actually connects", () => {
  const tiny = calcDamageRoll({
    level: 1,
    power: 1,
    attackStat: 1,
    defenseStat: 1000,
    typeMultiplier: 0.5,
    randomFactor: 0.85,
  });
  assert.equal(tiny, 1);
});

test("calcDamageRange spans all 16 random rolls, min at 0.85 and max at 1.00", () => {
  const range = calcDamageRange({ level: 50, power: 80, attackStat: 150, defenseStat: 100, typeMultiplier: 2 });
  assert.equal(range.rolls.length, 16);
  assert.equal(range.min, 91);
  assert.equal(range.max, 108);
});

test("percentOfMaxHp is a plain percentage", () => {
  assert.equal(percentOfMaxHp(50, 200), 25);
});

test("calcVGCDamageRange composes stats + modifiers + type chart into a range", () => {
  const result = calcVGCDamageRange({
    level: 50,
    power: 80,
    moveType: "water",
    attacker: { baseStat: 150, statName: "atk", abilityFindings: [], itemFindings: [] },
    defender: { baseStat: 100, statName: "def", types: ["fire"], maxHp: 200, abilityFindings: [], itemFindings: [] },
  });
  assert.equal(result.min, 91);
  assert.equal(result.max, 108);
  assert.equal(result.minPercent, 45.5);
  assert.equal(result.maxPercent, 54);
  assert.deepEqual(result.alternates, []);
});

test("a POSSIBLE Assault Vest produces a quantified alternate range, not a silent change to the primary one", () => {
  const params = {
    level: 50,
    power: 80,
    moveType: "water",
    attacker: { baseStat: 150, statName: "spa", abilityFindings: [], itemFindings: [] },
    defender: {
      baseStat: 100,
      statName: "spd",
      types: ["fire"],
      maxHp: 200,
      abilityFindings: [],
      itemFindings: [{ name: "Assault Vest", confidence: CONFIDENCE.POSSIBLE, turn: 4 }],
    },
  };
  const result = calcVGCDamageRange(params);

  // Primary ignores the POSSIBLE finding entirely.
  assert.equal(result.min, 91);
  assert.equal(result.max, 108);

  assert.equal(result.alternates.length, 1);
  const alt = result.alternates[0];
  assert.equal(alt.name, "Assault Vest");
  assert.equal(alt.range.min, 62);
  assert.equal(alt.range.max, 74);
});

test("an ambiguous finding with no resolvable effect is surfaced without a fabricated number", () => {
  const result = calcVGCDamageRange({
    level: 50,
    power: 80,
    moveType: "normal",
    attacker: {
      baseStat: 150,
      statName: "atk",
      abilityFindings: [],
      itemFindings: [{ name: "Choice item (Scarf/Band/Specs)", confidence: CONFIDENCE.POSSIBLE, turn: 2 }],
    },
    defender: { baseStat: 100, statName: "def", types: ["normal"], maxHp: 200, abilityFindings: [], itemFindings: [] },
  });
  assert.equal(result.alternates.length, 1);
  assert.equal(result.alternates[0].range, null);
});

test("Unaware alternate ignores stat stages on both sides of the exchange", () => {
  const result = calcVGCDamageRange({
    level: 50,
    power: 80,
    moveType: "normal",
    attacker: {
      baseStat: 100,
      statName: "atk",
      baseStage: 2, // +2 Attack the defender would normally have to respect
      abilityFindings: [],
      itemFindings: [],
    },
    defender: {
      baseStat: 100,
      statName: "def",
      types: ["normal"],
      maxHp: 200,
      abilityFindings: [{ name: "Unaware (behavioral)", confidence: CONFIDENCE.POSSIBLE, turn: 3 }],
      itemFindings: [],
    },
  });
  assert.equal(result.alternates.length, 1);
  // +2 stage roughly doubles the attack stat, so the Unaware alternate
  // (stage ignored) should deal noticeably less than the primary range.
  assert.ok(result.alternates[0].range.max < result.min);
});
