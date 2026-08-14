/**
 * A small curated pool of well-known, current-VGC-relevant Pokemon, each
 * with a couple of real, representative attacking moves. Hand-picked
 * (rather than pulled from full learnset data) so every pairing is a
 * move the Pokemon actually runs — matching against real learnsets to
 * validate arbitrary movesets is a much bigger problem than a training
 * tool needs to solve.
 */

const TRAINER_POOL = [
  { species: "Landorus-Therian", moves: ["Earthquake", "Rock Slide"] },
  { species: "Incineroar", moves: ["Flare Blitz", "Knock Off"] },
  { species: "Flutter Mane", moves: ["Moonblast", "Shadow Ball", "Dazzling Gleam"] },
  { species: "Amoonguss", moves: ["Sludge Bomb", "Giga Drain"] },
  { species: "Urshifu-Rapid-Strike", moves: ["Close Combat", "Liquidation"] },
  { species: "Gholdengo", moves: ["Make It Rain", "Shadow Ball"] },
  { species: "Chien-Pao", moves: ["Icicle Crash", "Sucker Punch"] },
  { species: "Rillaboom", moves: ["Wood Hammer", "Grassy Glide"] },
  { species: "Iron Hands", moves: ["Wild Charge", "Close Combat"] },
  { species: "Dragonite", moves: ["Extreme Speed", "Dragon Claw"] },
  { species: "Calyrex-Shadow", moves: ["Astral Barrage", "Psychic"] },
  { species: "Kyogre", moves: ["Origin Pulse"] },
  { species: "Groudon", moves: ["Precipice Blades"] },
  { species: "Tornadus", moves: ["Bleakwind Storm", "Hurricane"] },
];

export { TRAINER_POOL };
