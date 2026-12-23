// The names a misspelled one may have meant.

/**
 * Up to three of `names` within `limit` edits of `name`: the nearest, in
 * their order, and with one that differs only in case those one edit away.
 */
export function similarNames(name: string, names: Iterable<string>, limit = Math.min(2, name.length >> 1)): string[] {
  const lower = name.toLowerCase();
  const found = new Map<string, number>();
  for (const other of names) {
    if (other === name || found.has(other) || Math.abs(other.length - name.length) > limit) continue;
    const far = distance(lower, other.toLowerCase());
    if (far <= limit) found.set(other, far);
  }
  const nearest = Math.max(1, Math.min(...found.values()));
  return [...found].filter(([, far]) => far <= nearest).sort(([, a], [, b]) => a - b).slice(0, 3).map(([other]) => other);
}

// Letters added, left out or replaced, and two neighbors swapped. Not in a
// name of two letters: `No` is not a misspelled `On`.
function distance(a: string, b: string): number {
  let before: number[] = [];
  let last = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i += 1) {
    const row = [i];
    for (let j = 1; j <= b.length; j += 1) {
      const swapped = a.length > 2 && i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1];
      row.push(Math.min(last[j] + 1, row[j - 1] + 1, last[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1), swapped ? before[j - 2] + 1 : Infinity));
    }
    before = last;
    last = row;
  }
  return last[b.length];
}
