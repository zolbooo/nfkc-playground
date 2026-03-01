import { ChangeEvent, useEffect, useMemo, useState } from 'react';
import { buildMatches, buildNfkcIndex, BuildProgress, NfkcIndex } from './lib/nfkc';
import './App.css';

function StatusBar({ progress, isReady, isError }: { progress: number; isReady: boolean; isError: boolean }) {
  if (isError) {
    return <p className="status status-error">Failed to prepare the NFKC index.</p>;
  }

  if (!isReady) {
    return <p className="status status-loading">Preparing NFKC index... {progress}%</p>;
  }

  return <p className="status">NFKC index ready</p>;
}

function EquivalenceList({
  normalized,
  results,
}: {
  normalized: string;
  results: Array<{ char: string; name: string; hex: string; isSelf: boolean; codePoint: number }>;
}) {
  if (!normalized) {
    return <p className="hint">Type a character to start.</p>;
  }

  const others = results.filter((entry) => !entry.isSelf);

  return (
    <section className="panel">
      <h2>Normalization Result</h2>
      <p className="normalized">
        NFKC normalized value: <strong>{normalized}</strong>
      </p>
      <p className="result-summary">
        Equivalent single characters: {results.length} ({others.length} other than input)
      </p>

      {results.length === 0 || others.length === 0 ? (
        <p className="empty">No other equivalents found.</p>
      ) : null}

      {results.length > 0 && (
        <div className="results-wrap" role="list" aria-label="NFKC equivalent characters">
          {results.map((entry) => (
            <article
              key={entry.codePoint}
              className={`result-row ${entry.isSelf ? 'is-self' : ''}`}
              role="listitem"
              title={`${entry.name} (${entry.hex})`}
            >
              <span className="result-char" aria-hidden="true">
                {entry.char}
              </span>
              <span className="result-meta">
                <span className="mono">{entry.hex}</span>
                <span>{entry.name}</span>
                {entry.isSelf ? <span>Input character</span> : null}
              </span>
            </article>
          ))}
        </div>
      )}
    </section>
  );
}

export default function App() {
  const [input, setInput] = useState('');
  const [index, setIndex] = useState<NfkcIndex | null>(null);
  const [buildProgress, setBuildProgress] = useState(0);
  const [hasError, setHasError] = useState(false);

  const onInputChange = (event: ChangeEvent<HTMLInputElement>) => {
    setInput(event.target.value);
  };

  useEffect(() => {
    let disposed = false;

    const initialize = async () => {
      try {
        const builtIndex = await buildNfkcIndex((progress: BuildProgress) => {
          if (!disposed) {
            setBuildProgress(progress.percent);
          }
        });

        if (!disposed) {
          setIndex(builtIndex);
        }
      } catch {
        if (!disposed) {
          setHasError(true);
        }
      }
    };

    initialize();

    return () => {
      disposed = true;
    };
  }, []);

  const lookup = useMemo(() => {
    if (!index) {
      return { normalized: '', matches: [] };
    }

    return buildMatches(index, input);
  }, [index, input]);

  return (
    <main className="app-shell">
      <div className="backdrop" />
      <section className="app-card">
        <header>
          <h1>NFKC Playground</h1>
          <p className="subtitle">Type one character to inspect all NFKC-equivalent code points.</p>
        </header>

        <label htmlFor="char-input" className="input-label">
          Character input
          <input
            id="char-input"
            value={input}
            onChange={onInputChange}
            placeholder="e.g., K"
            maxLength={4}
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            inputMode="text"
            aria-describedby="input-help"
          />
        </label>
        <p id="input-help" className="input-help">
          The first Unicode scalar in the field is used.
        </p>

        <StatusBar progress={buildProgress} isReady={!!index} isError={hasError} />

        <EquivalenceList normalized={lookup.normalized} results={lookup.matches} />
      </section>
    </main>
  );
}
