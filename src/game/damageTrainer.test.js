import test from "node:test";
import assert from "node:assert/strict";
import { generateMatchup, scoreGuess } from "./damageTrainer.js";

test("generateMatchup produces a real, internally-consistent matchup", () => {
  for (let i = 0; i < 25; i++) {
    const matchup = generateMatchup();
    assert.notEqual(matchup.attacker.species, matchup.defender.species);
    assert.ok(matchup.move.basePower > 0);
    assert.ok(matchup.result.min <= matchup.result.max);
    assert.ok(matchup.result.minPercent <= matchup.result.maxPercent);
    // The pool has real type immunities (e.g. Earthquake vs. the Flying-
    // types in the pool, Psychic-type moves vs. the Dark-types) — those
    // should honestly deal 0, not be floored up to 1 like a connecting hit.
    if (matchup.result.typeMultiplier === 0) {
      assert.equal(matchup.result.min, 0);
      assert.equal(matchup.result.max, 0);
    } else {
      assert.ok(matchup.result.min >= 1);
    }
  }
});

test("a Ground-type move against a Flying-type defender in the pool is a confirmed immunity", () => {
  // Deterministic regression for the immunity path itself, rather than
  // relying on the randomized matchup generator to happen to hit it.
  let sawImmunity = false;
  for (let i = 0; i < 200 && !sawImmunity; i++) {
    const matchup = generateMatchup();
    if (matchup.move.type === "Ground" && matchup.defender.types.includes("Flying")) {
      sawImmunity = true;
      assert.equal(matchup.result.typeMultiplier, 0);
      assert.equal(matchup.result.max, 0);
      assert.equal(matchup.result.maxPercent, 0);
    }
  }
  assert.ok(sawImmunity, "expected at least one Ground-vs-Flying matchup in 200 tries");
});

test("scoreGuess reports a hit when the guess lands inside the real range", () => {
  const result = { minPercent: 40, maxPercent: 55 };
  assert.equal(scoreGuess(45, result).hit, true);
  assert.equal(scoreGuess(40, result).hit, true);
  assert.equal(scoreGuess(55, result).hit, true);
});

test("scoreGuess reports distance when the guess misses", () => {
  const result = { minPercent: 40, maxPercent: 55 };
  const low = scoreGuess(30, result);
  assert.equal(low.hit, false);
  assert.equal(low.distance, 10);

  const high = scoreGuess(70, result);
  assert.equal(high.hit, false);
  assert.equal(high.distance, 15);
});
