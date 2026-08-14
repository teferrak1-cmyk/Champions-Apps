import { useState } from "react";
import { generateMatchup, scoreGuess, correctRangeFor } from "./game/damageTrainer.js";
import "./App.css";

function PokemonTypes({ types }) {
  return (
    <span className="types">
      {types.map((t) => (
        <span key={t} className={`type-badge type-${t.toLowerCase()}`}>
          {t}
        </span>
      ))}
    </span>
  );
}

function App() {
  const [matchup, setMatchup] = useState(() => generateMatchup());
  const [guess, setGuess] = useState("");
  const [outcome, setOutcome] = useState(null);
  const [score, setScore] = useState({ correct: 0, total: 0 });

  function handleGuess(e) {
    e.preventDefault();
    if (outcome || guess === "") return;
    const guessPercent = Number(guess);
    const range = correctRangeFor(matchup);
    const scored = scoreGuess(guessPercent, range);
    setOutcome({ ...scored, range });
    setScore((s) => ({ correct: s.correct + (scored.hit ? 1 : 0), total: s.total + 1 }));
  }

  function handleNext() {
    setMatchup(generateMatchup());
    setGuess("");
    setOutcome(null);
  }

  const { attacker, defender, move, hiddenInfo, confirmedIntimidate } = matchup;
  const clueTarget = hiddenInfo?.side === "attacker" ? attacker.species : defender.species;

  return (
    <div className="app">
      <header className="app-header">
        <h1>VGC Damage Trainer</h1>
        <p className="subtitle">Guess what percent of the defender's HP this move takes.</p>
        <p className="score">
          Score: {score.correct}/{score.total}
        </p>
      </header>

      <div className="matchup">
        <div className="combatant">
          <h2>{attacker.species}</h2>
          <PokemonTypes types={attacker.types} />
        </div>

        <div className="move-card">
          <div className="move-name">{move.name}</div>
          <div className="move-meta">
            <span className={`type-badge type-${move.type.toLowerCase()}`}>{move.type}</span>
            <span>{move.category}</span>
            <span>{move.basePower} BP</span>
            {move.isSpreadMove && <span className="spread-tag">Spread move</span>}
          </div>
        </div>

        <div className="combatant">
          <h2>{defender.species}</h2>
          <PokemonTypes types={defender.types} />
          <div className="hp">{defender.maxHp} HP</div>
        </div>
      </div>

      {confirmedIntimidate && (
        <p className="condition">📋 {defender.species} intimidated {attacker.species} earlier (-1 Atk, already factored in)</p>
      )}

      {hiddenInfo && !outcome && (
        <p className="clue">🔍 Clue: {clueTarget} might be holding {hiddenInfo.name}</p>
      )}

      <form className="guess-form" onSubmit={handleGuess}>
        <label htmlFor="guess">Your guess (% of defender's HP)</label>
        <div className="guess-row">
          <input
            id="guess"
            type="number"
            min="0"
            max="100"
            step="1"
            value={guess}
            onChange={(e) => setGuess(e.target.value)}
            disabled={Boolean(outcome)}
            placeholder="e.g. 45"
          />
          <button type="submit" disabled={Boolean(outcome) || guess === ""}>
            Submit
          </button>
        </div>
      </form>

      {outcome && (
        <div className={`outcome ${outcome.hit ? "hit" : "miss"}`}>
          {hiddenInfo && (
            <p className="reveal">
              {clueTarget} {hiddenInfo.isReal ? "was" : "was not"} holding {hiddenInfo.name}
            </p>
          )}
          <p>
            Actual range: {outcome.range.minPercent.toFixed(1)}% – {outcome.range.maxPercent.toFixed(1)}%
          </p>
          <p>{outcome.hit ? "Within range!" : `Off by ${outcome.distance.toFixed(1)} points`}</p>
          <button type="button" onClick={handleNext}>
            Next matchup
          </button>
        </div>
      )}
    </div>
  );
}

export default App;
