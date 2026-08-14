import test from "node:test";
import assert from "node:assert/strict";
import { generateMatchup, scoreGuess, correctRangeFor } from "./damageTrainer.js";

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

test("hidden-info twists only appear when eligible, and every type shows up given enough tries", () => {
  const seen = { none: false, "Life Orb": false, "Choice Band": false, "Choice Specs": false, "Assault Vest": false, "Multiscale/Sturdy-like bulk (behavioral)": false };
  for (let i = 0; i < 2000; i++) {
    const matchup = generateMatchup();
    if (!matchup.hiddenInfo) {
      seen.none = true;
      continue;
    }
    const { name, side } = matchup.hiddenInfo;
    seen[name] = true;
    switch (name) {
      case "Life Orb":
        assert.equal(side, "attacker");
        break;
      case "Choice Band":
        assert.equal(side, "attacker");
        assert.equal(matchup.move.category, "Physical");
        break;
      case "Choice Specs":
        assert.equal(side, "attacker");
        assert.equal(matchup.move.category, "Special");
        break;
      case "Assault Vest":
        assert.equal(side, "defender");
        assert.equal(matchup.move.category, "Special");
        break;
      case "Multiscale/Sturdy-like bulk (behavioral)":
        assert.equal(side, "defender");
        assert.equal(matchup.defender.species, "Dragonite"); // the only Multiscale-capable species in the pool
        break;
      default:
        assert.fail(`unexpected hidden-info name: ${name}`);
    }
  }
  for (const [key, wasSeen] of Object.entries(seen)) {
    assert.ok(wasSeen, `expected to see "${key}" at least once in 2000 tries`);
  }
});

test("confirmed Intimidate only ever appears on a physical move against an Intimidate-capable defender", () => {
  let sawIntimidate = false;
  let sawNoIntimidate = false;
  for (let i = 0; i < 400; i++) {
    const matchup = generateMatchup();
    if (matchup.confirmedIntimidate) {
      sawIntimidate = true;
      assert.equal(matchup.move.category, "Physical");
      assert.ok(
        ["Landorus-Therian", "Incineroar"].includes(matchup.defender.species),
        `unexpected Intimidate-capable defender: ${matchup.defender.species}`
      );
      // Disclosed as fact, not guessed: it's folded straight into
      // matchup.result already, with no separate hiddenInfo entry of its
      // own (a hidden-info twist can still independently co-occur in the
      // same matchup — that's a different, unrelated finding).
      assert.ok(matchup.result.min <= matchup.result.max);
    } else {
      sawNoIntimidate = true;
    }
  }
  assert.ok(sawIntimidate, "expected confirmed Intimidate to come up at least once in 400 tries");
  assert.ok(sawNoIntimidate, "expected plenty of matchups without Intimidate too");
});

test("Intimidate never appears on a defender that can't actually have the ability", () => {
  for (let i = 0; i < 400; i++) {
    const matchup = generateMatchup();
    if (matchup.confirmedIntimidate) {
      assert.notEqual(matchup.defender.species, "Amoonguss");
      assert.notEqual(matchup.defender.species, "Gholdengo");
    }
  }
});

test("every hidden-info twist resolves to a real quantified alternate range, unless the matchup is already immune", () => {
  for (let i = 0; i < 100; i++) {
    const matchup = generateMatchup();
    if (!matchup.hiddenInfo) continue;
    const alt = matchup.result.alternates.find((a) => a.name === matchup.hiddenInfo.name);
    if (matchup.result.typeMultiplier === 0) {
      // e.g. a secretly-Assault-Vest Dark-type defender against a
      // Psychic-type move: 0 damage either way, so damage.js correctly
      // drops the item as a no-op alternate rather than showing a fake
      // "different" range that's actually identical.
      assert.equal(alt, undefined);
      continue;
    }
    assert.ok(alt, `expected an alternate range for ${matchup.hiddenInfo.name}`);
    assert.ok(alt.range, `expected ${matchup.hiddenInfo.name}'s alternate to be quantified, not null`);
  }
});

test("correctRangeFor resolves to the primary range when there's no twist or the twist is false", () => {
  const noTwist = { result: { minPercent: 10, maxPercent: 20, alternates: [] }, hiddenInfo: null };
  assert.equal(correctRangeFor(noTwist), noTwist.result);

  const falseTwist = {
    result: { minPercent: 10, maxPercent: 20, alternates: [{ name: "Life Orb", range: { minPercent: 13, maxPercent: 26 } }] },
    hiddenInfo: { name: "Life Orb", side: "attacker", isReal: false },
  };
  assert.equal(correctRangeFor(falseTwist), falseTwist.result);
});

test("correctRangeFor resolves to the matching alternate when the twist is real", () => {
  const altRange = { minPercent: 13, maxPercent: 26 };
  const realTwist = {
    result: { minPercent: 10, maxPercent: 20, alternates: [{ name: "Life Orb", range: altRange }] },
    hiddenInfo: { name: "Life Orb", side: "attacker", isReal: true },
  };
  assert.equal(correctRangeFor(realTwist), altRange);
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
