const test = require("node:test");
const assert = require("node:assert/strict");
const { CONFIDENCE, buildModifierStack } = require("./modifiers");

test("weather and terrain still apply as before", () => {
  const stack = buildModifierStack({
    weather: "sun",
    terrain: "none",
    moveType: "fire",
    abilityFindings: [],
    itemFindings: [],
  });
  assert.equal(stack.value, 1.5);
});

test("Life Orb multiplies the primary damage value", () => {
  const stack = buildModifierStack({
    weather: "none",
    terrain: "none",
    moveType: "normal",
    abilityFindings: [],
    itemFindings: [{ name: "Life Orb", confidence: CONFIDENCE.LIKELY, turn: 3 }],
  });
  assert.equal(stack.value, 1.3);
});

test("Assault Vest never touches the damage-stack value — it's a Sp.Def stat multiplier, applied in stats.js", () => {
  const stack = buildModifierStack({
    weather: "none",
    terrain: "none",
    moveType: "normal",
    moveCategory: "special",
    side: "defender",
    abilityFindings: [],
    itemFindings: [{ name: "Assault Vest", confidence: CONFIDENCE.LIKELY, turn: 5 }],
  });
  assert.equal(stack.value, 1);
  assert.equal(stack.primaryFindings.length, 1); // still surfaced, just not multiplied in
});

test("ambiguous Choice item detection never guesses a damage multiplier", () => {
  const stack = buildModifierStack({
    weather: "none",
    terrain: "none",
    moveType: "normal",
    moveCategory: "physical",
    itemFindings: [
      { name: "Choice item (Scarf/Band/Specs)", confidence: CONFIDENCE.LIKELY, turn: 2 },
    ],
    abilityFindings: [],
  });
  assert.equal(stack.value, 1);
  // still surfaced for the player, just not folded into the number
  assert.equal(stack.primaryFindings.length, 1);
});

test("Choice Scarf and Intimidate are surfaced but don't touch the damage value", () => {
  const stack = buildModifierStack({
    weather: "none",
    terrain: "none",
    moveType: "normal",
    abilityFindings: [{ name: "Intimidate", confidence: CONFIDENCE.CONFIRMED, turn: 1 }],
    itemFindings: [
      { name: "Choice Scarf (speed variant)", confidence: CONFIDENCE.LIKELY, turn: 2 },
    ],
  });
  assert.equal(stack.value, 1);
  assert.equal(stack.primaryFindings.length, 2);
});
