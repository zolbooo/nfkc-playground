import { ChangeEvent, useEffect, useMemo, useState } from 'react';
import { buildMatches, buildNfkcIndex, BuildProgress, NfkcIndex } from './lib/nfkc';
import CollapseView from './views/CollapseView';

function initialInput(): string {
  return new URLSearchParams(window.location.search).get('q') ?? '';
}

export default function App() {
  const [input, setInput] = useState(initialInput);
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
    <CollapseView
      input={input}
      onInputChange={onInputChange}
      normalized={lookup.normalized}
      results={lookup.matches}
      progress={buildProgress}
      isReady={!!index}
      isError={hasError}
    />
  );
}
