/**
 * Thin wrapper around @pkmn/dex (Pokemon Showdown's data, packaged for
 * standalone use) — the source of truth for species base stats/types and
 * move power/type/category/target. We only ever need current-gen (VGC)
 * data, so everything is pinned to Gen 9.
 */

import { Dex } from "@pkmn/dex";

const GEN = Dex.forGen(9);

function getSpecies(name) {
  const species = GEN.species.get(name);
  if (!species || !species.exists) throw new Error(`Unknown species: ${name}`);
  return species;
}

function getMove(name) {
  const move = GEN.moves.get(name);
  if (!move || !move.exists) throw new Error(`Unknown move: ${name}`);
  return move;
}

// A move hits multiple Pokemon in a doubles spread ("allAdjacent" also
// hits your own ally, "allAdjacentFoes" hits just the two opposing
// Pokemon) — either way it takes the doubles 0.75x spread reduction.
function isSpreadMove(move) {
  return move.target === "allAdjacent" || move.target === "allAdjacentFoes";
}

// Whether this species can actually have the given ability (any of its
// normal or hidden ability slots) — used to keep ability-based scenarios
// honest. Multiscale, for example, is essentially only Dragonite; without
// this check nothing would stop it from being offered on Amoonguss.
function speciesCanHaveAbility(species, abilityName) {
  return Object.values(species.abilities).includes(abilityName);
}

export { GEN, getSpecies, getMove, isSpreadMove, speciesCanHaveAbility };
