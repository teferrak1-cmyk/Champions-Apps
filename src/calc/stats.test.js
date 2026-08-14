import test from "node:test";
import assert from "node:assert/strict";
import { CONFIDENCE } from "./modifiers.js";
import {
  calcStat,
  natureMultiplierFor,
  applyStatStage,
  applyAbilityStageDeltas,
  applyItemStatMultiplier,
  resolveEffectiveStat,
  statRange,
  exceedsValidRange,
} from "./stats.js";

test("calcStat matches the known formula for HP and other stats", () => {
  // base 100, 31 IV, 252 EV, level 50, Adamant (+atk)
  assert.equal(calcStat({ base: 100, iv: 31, ev: 252, level: 50, isHP: true }), 207);
  assert.equal(
    calcStat({ base: 100, iv: 31, ev: 252, level: 50, natureMultiplier: natureMultiplierFor("Adamant", "atk") }),
    167
  );
});

test("calcStat handles Shedinja's fixed 1 HP", () => {
  assert.equal(calcStat({ base: 1, iv: 31, ev: 0, level: 50, isHP: true }), 1);
});

test("applyStatStage applies the standard fraction table and clamps out-of-range stages", () => {
  assert.equal(applyStatStage(100, 1), 150);
  assert.equal(applyStatStage(100, -1), 66);
  assert.equal(applyStatStage(100, 6), 400);
  assert.equal(applyStatStage(100, 99), 400); // clamps to +6
  assert.equal(applyStatStage(100, -99), 25); // clamps to -6
});

test("Intimidate drops Attack stage by 1 when confirmed", () => {
  const stage = applyAbilityStageDeltas(0, "atk", [
    { name: "Intimidate", confidence: CONFIDENCE.CONFIRMED, turn: 1 },
  ]);
  assert.equal(stage, -1);
});

test("Intimidate is ignored for stats it doesn't touch", () => {
  const stage = applyAbilityStageDeltas(2, "spe", [
    { name: "Intimidate", confidence: CONFIDENCE.CONFIRMED, turn: 1 },
  ]);
  assert.equal(stage, 2);
});

test("Choice Scarf and Assault Vest apply their stat multiplier once confident", () => {
  assert.equal(
    applyItemStatMultiplier(100, "spe", [
      { name: "Choice Scarf (speed variant)", confidence: CONFIDENCE.LIKELY, turn: 2 },
    ]),
    150
  );
  assert.equal(
    applyItemStatMultiplier(100, "spd", [
      { name: "Assault Vest", confidence: CONFIDENCE.LIKELY, turn: 2 },
    ]),
    150
  );
});

test("Choice Band and Choice Specs each apply their own stat, not the other one", () => {
  assert.equal(
    applyItemStatMultiplier(100, "atk", [{ name: "Choice Band", confidence: CONFIDENCE.LIKELY, turn: 2 }]),
    150
  );
  assert.equal(
    applyItemStatMultiplier(100, "spa", [{ name: "Choice Specs", confidence: CONFIDENCE.LIKELY, turn: 2 }]),
    150
  );
  // Band doesn't touch Sp.Atk, Specs doesn't touch Attack
  assert.equal(
    applyItemStatMultiplier(100, "spa", [{ name: "Choice Band", confidence: CONFIDENCE.LIKELY, turn: 2 }]),
    100
  );
  assert.equal(
    applyItemStatMultiplier(100, "atk", [{ name: "Choice Specs", confidence: CONFIDENCE.LIKELY, turn: 2 }]),
    100
  );
});

test("ambiguous generic Choice item finding never guesses a stat multiplier", () => {
  assert.equal(
    applyItemStatMultiplier(100, "atk", [
      { name: "Choice item (Scarf/Band/Specs)", confidence: CONFIDENCE.LIKELY, turn: 2 },
    ]),
    100
  );
});

test("POSSIBLE-confidence findings never apply, regardless of table", () => {
  assert.equal(
    applyItemStatMultiplier(100, "spd", [
      { name: "Assault Vest", confidence: CONFIDENCE.POSSIBLE, turn: 2 },
    ]),
    100
  );
  const stage = applyAbilityStageDeltas(0, "atk", [
    { name: "Intimidate", confidence: CONFIDENCE.POSSIBLE, turn: 1 },
  ]);
  assert.equal(stage, 0);
});

test("resolveEffectiveStat composes stage, ability deltas, and item multiplier", () => {
  const stat = resolveEffectiveStat({
    baseStat: 100,
    statName: "spe",
    baseStage: 1, // e.g. one Speed boost already observed
    itemFindings: [{ name: "Choice Scarf (speed variant)", confidence: CONFIDENCE.LIKELY, turn: 3 }],
  });
  // 100 -> stage +1 -> 150 -> Scarf 1.5x -> 225
  assert.equal(stat, 225);
});

test("ignoreStage models Unaware: stage (including Intimidate) is skipped, item multiplier still applies", () => {
  const stat = resolveEffectiveStat({
    baseStat: 100,
    statName: "atk",
    baseStage: 0,
    ignoreStage: true,
    abilityFindings: [{ name: "Intimidate", confidence: CONFIDENCE.CONFIRMED, turn: 1 }],
    itemFindings: [],
  });
  assert.equal(stat, 100); // Intimidate's drop is ignored entirely
});

test("statRange spans the widest possible spread at a given level", () => {
  // base 100, level 50: worst case 0/0/hindering, best case 31/252/boosting
  assert.deepEqual(statRange({ base: 100, level: 50 }), { min: 94, max: 167 });
  // HP has no nature multiplier
  assert.deepEqual(statRange({ base: 100, level: 50, isHP: true }), { min: 160, max: 207 });
});

test("exceedsValidRange flags an observed stat no legal spread could produce", () => {
  assert.equal(exceedsValidRange(167, { base: 100, level: 50 }), false); // exactly the max is still legal
  assert.equal(exceedsValidRange(200, { base: 100, level: 50 }), true); // needs Choice Scarf or similar
  assert.equal(exceedsValidRange(150, { base: 100, level: 50 }), false);
});
