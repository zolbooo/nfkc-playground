import { useEffect, useMemo, useRef, useState } from 'react';
import { CollapseController, createCollapseScene, MAX_SATELLITES } from './collapseScene';
import { ViewProps } from './types';
import './collapse.css';

function utf8Hex(char: string): string {
  return Array.from(new TextEncoder().encode(char))
    .map((byte) => byte.toString(16).toUpperCase().padStart(2, '0'))
    .join(' ');
}

export default function CollapseView(props: ViewProps) {
  const { input, onInputChange, normalized, results, isReady, isError, progress } = props;
  const hostRef = useRef<HTMLDivElement | null>(null);
  const controllerRef = useRef<CollapseController | null>(null);
  const [selectedCodePoint, setSelectedCodePoint] = useState<number | null>(null);
  const [webglFailed, setWebglFailed] = useState(false);

  useEffect(() => {
    if (!hostRef.current) {
      return undefined;
    }

    try {
      controllerRef.current = createCollapseScene(hostRef.current, setSelectedCodePoint);
    } catch {
      setWebglFailed(true);
      return undefined;
    }

    return () => {
      controllerRef.current?.dispose();
      controllerRef.current = null;
    };
  }, []);

  useEffect(() => {
    controllerRef.current?.setEntries(normalized, results);
    setSelectedCodePoint(null);
  }, [normalized, results]);

  const selected = useMemo(
    () => results.find((entry) => entry.codePoint === selectedCodePoint) ?? null,
    [results, selectedCodePoint],
  );

  const closeSelected = () => {
    setSelectedCodePoint(null);
    controllerRef.current?.setSelected(null);
  };

  const statusText = isError
    ? 'Failed to build the NFKC index.'
    : !isReady
      ? `Charting code points — ${progress}%`
      : 'Index ready';

  const overflow = Math.max(results.length - MAX_SATELLITES, 0);

  return (
    <div className="cv-shell">
      <div className="cv-canvas-host" ref={hostRef} />

      {webglFailed ? (
        <div className="cv-fallback">
          <p className="cv-webgl-warning">
            WebGL is unavailable, so the orbit chart cannot render. The equivalent code points are
            listed below.
          </p>
          <ul className="cv-fallback-list">
            {results.map((entry) => (
              <li key={entry.codePoint}>
                <span className="cv-fallback-char">{entry.char}</span>
                <span className="cv-mono">{entry.hex}</span>
                <span className="cv-fallback-name">{entry.name}</span>
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      <div className="cv-hud cv-hud-top">
        <p className="cv-eyebrow">NFKC Playground</p>
        <h1 className="cv-title">Collapse</h1>
        <p className="cv-sub">A chart of the code points drawn into one NFKC form.</p>

        <label className="cv-label" htmlFor="char-input">
          Character
          <input
            id="char-input"
            className="cv-input"
            value={input}
            onChange={onInputChange}
            placeholder="K"
            maxLength={4}
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            inputMode="text"
          />
        </label>
        <p className="cv-status">{statusText}</p>
      </div>

      {normalized && results.length > 0 ? (
        <p className="cv-caption">
          <strong>{normalized}</strong> · {results.length} equivalent{' '}
          {results.length === 1 ? 'code point' : 'code points'}
          {overflow > 0 ? ` · showing ${MAX_SATELLITES} in orbit (+${overflow} more)` : ''} · click
          a satellite
        </p>
      ) : null}

      {!normalized && isReady && !webglFailed ? (
        <p className="cv-caption">Type a character — its equivalents will fall into orbit.</p>
      ) : null}

      {selected ? (
        <aside className="cv-panel" aria-label="Selected code point">
          <button type="button" className="cv-panel-close" onClick={closeSelected} aria-label="Close">
            ×
          </button>
          <p className="cv-panel-kicker">Observation</p>
          <span className="cv-panel-char">{selected.char}</span>
          <h2 className="cv-panel-name">{selected.name}</h2>
          <dl className="cv-panel-facts">
            <div>
              <dt>Code point</dt>
              <dd className="cv-mono">{selected.hex}</dd>
            </div>
            <div>
              <dt>Decimal</dt>
              <dd className="cv-mono">{selected.codePoint}</dd>
            </div>
            <div>
              <dt>UTF-8</dt>
              <dd className="cv-mono">{utf8Hex(selected.char)}</dd>
            </div>
          </dl>
          {selected.isSelf ? <p className="cv-panel-tag">your input</p> : null}
        </aside>
      ) : null}
    </div>
  );
}
