// Text with hundreds of things inside of each other, such as a line that starts
// with 2,000 times ">", takes a browser very long to show, or crashes the whole
// tab. Nobody writes like that on purpose.

/** Few browsers have trouble with ten times as much. */
const DEEPEST = 100;
// Finding out what belongs together takes longer and longer, the more marks a
// paragraph has, and most of all for those that open or close nothing.
const MOST_MARKS = 20_000;
const MOST_LOOSE_MARKS = 1000;

/**
 * Whether Markdown looks like it goes too deep. Reading it properly to find out
 * can take minutes already, so this only counts what could go inside of what.
 */
export function goesTooDeep(text: string) {
  let pairs = new Map<string, Pairs>();
  let count = 0;
  for (const line of text.split(/\r\n?|\n/)) {
    // Emphasis and links end with their paragraph.
    if (!line.trim()) {
      pairs = new Map();
      count = 0;
    }
    if (countMatches(line, QUOTES_AND_LISTS) > DEEPEST) return true;
    if (
      line.split(/\s+/).some((word) => countMatches(word, ADDRESSES) > DEEPEST)
    ) {
      return true;
    }
    for (const { 0: marks, index } of line.matchAll(/[[\]]|\*+|_+|~+/g)) {
      if (++count > MOST_MARKS) return true;
      const kind = marks === "]" ? "[" : marks[0];
      let kept = pairs.get(kind);
      if (!kept) pairs.set(kind, (kept = new Pairs()));
      const before = line[index - 1] ?? " ";
      const after = line[index + marks.length] ?? " ";
      // As in snake_case.
      if (kind === "_" && /\w/.test(before) && /\w/.test(after)) continue;
      const mayClose = /\S/.test(before);
      const mayOpen = /\S/.test(after);
      if (
        kind === "[" ? marks === "]" : mayClose && (kept.isOpen || !mayOpen)
      ) {
        kept.close(marks.length);
      } else if (kind === "[" || mayOpen) {
        kept.open(marks.length);
      }
      if (kept.deepest > DEEPEST || kept.loose > MOST_LOOSE_MARKS) return true;
    }
  }
  return false;
}

/** One after the other at the start of a line, each of them opens a level. */
const QUOTES_AND_LISTS = /[ \t]*(?:>|(?:[-+*]|\d{1,9}[.)])(?=[ \t]))/y;
/** Each of these is read up to the end of the word, to see where it stops. */
const ADDRESSES = /www\.|https?:|@/gi;

function countMatches(text: string, pattern: RegExp) {
  pattern.lastIndex = 0;
  let count = 0;
  while (count <= DEEPEST && pattern.test(text)) count++;
  return count;
}

/** How deep pairs of one kind go inside of each other. */
class Pairs {
  deepest = 0;
  /** For each that is open, how deep it goes so far. */
  #open: number[] = [];
  #closedNothing = 0;

  get isOpen() {
    return this.#open.length > 0;
  }
  get loose() {
    return this.#open.length + this.#closedNothing;
  }
  open(times: number) {
    for (let i = 0; i < times; i++) this.#open.push(0);
  }
  close(times: number) {
    for (let i = 0; i < times; i++) {
      const inside = this.#open.pop();
      if (inside === undefined) {
        this.#closedNothing += times - i;
        return;
      }
      this.deepest = Math.max(this.deepest, inside + 1);
      const around = this.#open.length - 1;
      if (around >= 0) {
        this.#open[around] = Math.max(this.#open[around], inside + 1);
      }
    }
  }
}

type Node = { children?: Node[] };

/** For remark. Stops at what is still too deep once the text is really read. */
export function stopIfTooDeep() {
  return (tree: Node) => {
    let level = [tree];
    // A list takes two levels, for itself and its items.
    for (let depth = 0; level.length > 0; depth++) {
      if (depth > 2.5 * DEEPEST) throw new Error("This goes too deep.");
      level = level.flatMap((node) => node.children ?? []);
    }
  };
}
