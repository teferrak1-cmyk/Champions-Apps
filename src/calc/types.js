/**
 * Type effectiveness chart (Gen 6+, includes Fairy).
 *
 * Types and species are always visible on screen the moment a Pokemon is
 * out — unlike abilities/items, there's nothing to infer here, so this
 * table has no confidence tiers. Every entry defaults to neutral (1x)
 * unless listed.
 */

const TYPE_CHART = {
  normal:   { superEffective: [], notVeryEffective: ["rock", "steel"], noEffect: ["ghost"] },
  fire:     { superEffective: ["grass", "ice", "bug", "steel"], notVeryEffective: ["fire", "water", "rock", "dragon"], noEffect: [] },
  water:    { superEffective: ["fire", "ground", "rock"], notVeryEffective: ["water", "grass", "dragon"], noEffect: [] },
  electric: { superEffective: ["water", "flying"], notVeryEffective: ["electric", "grass", "dragon"], noEffect: ["ground"] },
  grass:    { superEffective: ["water", "ground", "rock"], notVeryEffective: ["fire", "grass", "poison", "flying", "bug", "dragon", "steel"], noEffect: [] },
  ice:      { superEffective: ["grass", "ground", "flying", "dragon"], notVeryEffective: ["fire", "water", "ice", "steel"], noEffect: [] },
  fighting: { superEffective: ["normal", "ice", "rock", "dark", "steel"], notVeryEffective: ["poison", "flying", "psychic", "bug", "fairy"], noEffect: ["ghost"] },
  poison:   { superEffective: ["grass", "fairy"], notVeryEffective: ["poison", "ground", "rock", "ghost"], noEffect: ["steel"] },
  ground:   { superEffective: ["fire", "electric", "poison", "rock", "steel"], notVeryEffective: ["grass", "bug"], noEffect: ["flying"] },
  flying:   { superEffective: ["grass", "fighting", "bug"], notVeryEffective: ["electric", "rock", "steel"], noEffect: [] },
  psychic:  { superEffective: ["fighting", "poison"], notVeryEffective: ["psychic", "steel"], noEffect: ["dark"] },
  bug:      { superEffective: ["grass", "psychic", "dark"], notVeryEffective: ["fire", "fighting", "poison", "flying", "ghost", "steel", "fairy"], noEffect: [] },
  rock:     { superEffective: ["fire", "ice", "flying", "bug"], notVeryEffective: ["fighting", "ground", "steel"], noEffect: [] },
  ghost:    { superEffective: ["psychic", "ghost"], notVeryEffective: ["dark"], noEffect: ["normal"] },
  dragon:   { superEffective: ["dragon"], notVeryEffective: ["steel"], noEffect: ["fairy"] },
  dark:     { superEffective: ["psychic", "ghost"], notVeryEffective: ["fighting", "dark", "fairy"], noEffect: [] },
  steel:    { superEffective: ["ice", "rock", "fairy"], notVeryEffective: ["fire", "water", "electric", "steel"], noEffect: [] },
  fairy:    { superEffective: ["fighting", "dragon", "dark"], notVeryEffective: ["fire", "poison", "steel"], noEffect: [] },
};

const ALL_TYPES = Object.keys(TYPE_CHART);

function singleTypeEffectiveness(attackingType, defendingType) {
  const chart = TYPE_CHART[attackingType];
  if (!chart) return 1;
  if (chart.noEffect.includes(defendingType)) return 0;
  if (chart.superEffective.includes(defendingType)) return 2;
  if (chart.notVeryEffective.includes(defendingType)) return 0.5;
  return 1;
}

function typeEffectiveness(attackingType, defendingTypes) {
  return defendingTypes.reduce((mult, defType) => mult * singleTypeEffectiveness(attackingType, defType), 1);
}

function isSTAB(moveType, pokemonTypes) {
  return pokemonTypes.includes(moveType);
}

module.exports = {
  TYPE_CHART,
  ALL_TYPES,
  singleTypeEffectiveness,
  typeEffectiveness,
  isSTAB,
};
