import { unicodeName } from 'unicode-name';

export interface EquivalenceEntry {
  char: string;
  codePoint: number;
  name: string;
  hex: string;
  isSelf: boolean;
}

export interface BuildProgress {
  processed: number;
  total: number;
  percent: number;
}

/**
 * Maps normalized values to source code points whose NFKC form differs from
 * their original scalar. Identity mappings are implicit and are restored by
 * `buildMatches`, rather than being stored for every Unicode scalar.
 */
export type NfkcIndex = Map<string, number[]>;

const MAX_CODEPOINT = 0x110000;
const SURROGATE_START = 0xd800;
const SURROGATE_END = 0xdfff;

const nameCache = new Map<number, string>();

function sleepForUI(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, 0));
}

export function getFirstScalar(input: string): string {
  if (!input) {
    return '';
  }

  const codePoint = input.codePointAt(0);
  if (codePoint === undefined) {
    return '';
  }

  return String.fromCodePoint(codePoint);
}

export function formatCodePoint(codePoint: number): string {
  return `U+${codePoint.toString(16).toUpperCase().padStart(6, '0')}`;
}

function resolveName(codePoint: number): string {
  if (nameCache.has(codePoint)) {
    return nameCache.get(codePoint)!;
  }

  const char = String.fromCodePoint(codePoint);
  const name = unicodeName(char) || `UNKNOWN [${formatCodePoint(codePoint)}]`;
  nameCache.set(codePoint, name);
  return name;
}

export async function buildNfkcIndex(
  onProgress?: (progress: BuildProgress) => void,
  chunkSize = 20_000,
): Promise<NfkcIndex> {
  const index: NfkcIndex = new Map();

  let cp = 0;
  while (cp < MAX_CODEPOINT) {
    const end = Math.min(cp + chunkSize, MAX_CODEPOINT);

    for (; cp < end; cp += 1) {
      if (cp >= SURROGATE_START && cp <= SURROGATE_END) {
        continue;
      }

      const symbol = String.fromCodePoint(cp);
      const normalized = symbol.normalize('NFKC');
      // Nearly all Unicode scalars are already NFKC-normalized. Keeping
      // those identity mappings would create more than a million one-item
      // arrays, even though a lookup can infer the input scalar itself.
      if (normalized !== symbol) {
        const bucket = index.get(normalized);
        if (bucket) {
          bucket.push(cp);
        } else {
          index.set(normalized, [cp]);
        }
      }
    }

    onProgress?.({
      processed: cp,
      total: MAX_CODEPOINT,
      percent: Math.round((cp / MAX_CODEPOINT) * 100),
    });

    // Yield so the UI remains responsive during the expensive build.
    await sleepForUI();
  }

  return index;
}

export function buildMatches(
  index: NfkcIndex,
  input: string,
): { normalized: string; matches: EquivalenceEntry[] } {
  const scalar = getFirstScalar(input);
  if (!scalar) {
    return { normalized: '', matches: [] };
  }

  const normalized = scalar.normalize('NFKC');
  const selfCodePoint = scalar.codePointAt(0) as number;
  const equivalentCodePoints = index.get(normalized) ?? [];
  const normalizedCodePoint = normalized.codePointAt(0);
  // When the normalized value is one scalar, its identity mapping is implicit
  // in the sparse index and must be restored for the result set.
  const hasImplicitIdentity =
    normalizedCodePoint !== undefined &&
    (normalizedCodePoint < SURROGATE_START || normalizedCodePoint > SURROGATE_END) &&
    String.fromCodePoint(normalizedCodePoint) === normalized;
  const codePoints = hasImplicitIdentity
    ? [normalizedCodePoint, ...equivalentCodePoints]
    : equivalentCodePoints;

  const matches = codePoints
    .map((codePoint) => ({
      char: String.fromCodePoint(codePoint),
      codePoint,
      name: resolveName(codePoint),
      hex: formatCodePoint(codePoint),
      isSelf: codePoint === selfCodePoint,
    }))
    .sort((a, b) => a.codePoint - b.codePoint);

  return { normalized, matches };
}

