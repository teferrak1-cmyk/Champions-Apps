const test = require("node:test");
const assert = require("node:assert/strict");
const { typeEffectiveness, singleTypeEffectiveness, isSTAB } = require("./types");

test("single-type matchups", () => {
  assert.equal(singleTypeEffectiveness("water", "fire"), 2);
  assert.equal(singleTypeEffectiveness("electric", "ground"), 0);
  assert.equal(singleTypeEffectiveness("normal", "ghost"), 0);
  assert.equal(singleTypeEffectiveness("ghost", "normal"), 0);
  assert.equal(singleTypeEffectiveness("fairy", "dragon"), 2);
  assert.equal(singleTypeEffectiveness("dragon", "fairy"), 0);
  assert.equal(singleTypeEffectiveness("ice", "steel"), 0.5);
});

test("dual-type matchups multiply", () => {
  assert.equal(typeEffectiveness("water", ["fire", "ground"]), 4); // 2x * 2x
  assert.equal(typeEffectiveness("ice", ["grass", "dragon"]), 4); // 2x * 2x
  assert.equal(typeEffectiveness("fighting", ["normal", "ghost"]), 0); // 2x * 0x
  assert.equal(typeEffectiveness("grass", ["fire", "flying"]), 0.25); // 0.5 * 0.5
});

test("isSTAB checks move type against the user's own types", () => {
  assert.equal(isSTAB("water", ["water", "ground"]), true);
  assert.equal(isSTAB("ice", ["water", "ground"]), false);
});
