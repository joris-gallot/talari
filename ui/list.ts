// Helpers for List cells, which are reused for rows of any kind.

/**
 * A cell's row as its kind: a reused cell gets its next row before it is rebuilt for that row's kind, so it keeps
 * showing the last row of its own kind meanwhile.
 */
export function keptOf<R extends { kind: string }, K extends R["kind"]>(row: () => R, want: K): () => Extract<R, { kind: K }> {
  let kept: Extract<R, { kind: K }> | undefined;
  return () => {
    const now = row();
    if (now.kind === want) kept = now as Extract<R, { kind: K }>;
    return kept ?? (now as Extract<R, { kind: K }>);
  };
}
