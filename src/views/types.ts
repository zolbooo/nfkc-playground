import type { ChangeEvent } from 'react';
import type { EquivalenceEntry } from '../lib/nfkc';

export interface ViewProps {
  input: string;
  onInputChange: (event: ChangeEvent<HTMLInputElement>) => void;
  normalized: string;
  results: EquivalenceEntry[];
  progress: number;
  isReady: boolean;
  isError: boolean;
}
