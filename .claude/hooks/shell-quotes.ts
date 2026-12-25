// The one reader of shell quoting that the Bash gates share (#1691):
// gate-bash-write.ts and gate-worktree-bash-shape.ts. It is a textual
// scanner, not a shell parser: it knows single quotes, double quotes and a
// backslash, and nothing about heredocs or expansion.

export interface Piece {
  /**
  The raw text: one character, or two for a backslash and what it escapes.
  */
  text: string;
  index: number;
  kind: 'plain' | 'quoted' | 'delimiter';
}

export interface Scan {
  pieces: Piece[];
  /**
  True when a quote is still open at the end of the command.
  */
  isOpen: boolean;
}

/*
 * `isReadSubstitutions`: a `$(...)` is a command the shell runs even inside
 * double quotes. With it on, that command's own text is `plain`, so a gate
 * can still see a heredoc in `git commit -m "$(cat <<'EOF' ...`. With it off,
 * everything between two double quotes is `quoted`.
 */
export function scanQuotes(command: string, isReadSubstitutions = false): Scan {
  const pieces: Piece[] = [];
  const stack: ('"' | "'" | '(')[] = [];

  for (let index = 0; index < command.length; index++) {
    const char = command[index] ?? '';
    const next = command[index + 1];
    const top = stack.at(-1);
    const isInQuotes = top === '"' || top === "'";

    if (top !== "'" && char === '\\' && next !== undefined) {
      const kind = isInQuotes ? 'quoted' : 'plain';
      pieces.push({ text: char + next, index, kind });
      index++;
    } else if (isInQuotes && char === top) {
      stack.pop();
      pieces.push({ text: char, index, kind: 'delimiter' });
    } else if (!isInQuotes && (char === "'" || char === '"')) {
      stack.push(char);
      pieces.push({ text: char, index, kind: 'delimiter' });
    } else if (
      isReadSubstitutions &&
      top === '"' &&
      char === '$' &&
      next === '('
    ) {
      stack.push('(');
      pieces.push({ text: '$(', index, kind: 'plain' });
      index++;
    } else {
      if (isReadSubstitutions && !isInQuotes) {
        if (char === '(' && (top === '(' || command[index - 1] === '$'))
          stack.push('(');
        else if (char === ')' && top === '(') stack.pop();
      }
      pieces.push({ text: char, index, kind: isInQuotes ? 'quoted' : 'plain' });
    }
  }

  return { pieces, isOpen: stack.some((open) => open !== '(') };
}

/*
 * The command with its quoted text rewritten by `mask`. The caller keeps the
 * length, so an offset into the result is an offset into the command.
 */
export function maskQuotes(
  command: string,
  mask: (quoted: string) => string,
  isReadSubstitutions = false
): string {
  return scanQuotes(command, isReadSubstitutions)
    .pieces.map(({ text, kind }) => (kind === 'quoted' ? mask(text) : text))
    .join('');
}

const SEPARATOR = /\r?\n|;|\|\||\||&&|&/y;

/*
 * The stages of a list or pipeline and what separates them, alternating:
 * stage, separator, stage, ..., stage. A separator counts only outside
 * quotes and when not backslash-escaped. Null when a quote is left open.
 */
export function splitStages(command: string): string[] | null {
  const { pieces, isOpen } = scanQuotes(command);
  if (isOpen) return null;

  const parts: string[] = [];
  let start = 0;
  for (const { text, index, kind } of pieces) {
    if (kind !== 'plain' || text.length > 1 || index < start) continue;
    SEPARATOR.lastIndex = index;
    const separator = SEPARATOR.exec(command)?.[0];
    if (!separator) continue;
    parts.push(command.slice(start, index), separator);
    start = index + separator.length;
  }
  parts.push(command.slice(start));
  return parts;
}
