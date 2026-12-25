// A rank is ten digits, then optionally more digits that act as decimals.
// Strings never run out of room between two neighbours, so moving a task
// writes only that task. Adding at either end steps the first ten digits, so
// ranks stay short however many tasks are added.

const WIDTH = 10;
const MIDDLE = 5_000_000_000;

/**
 * A rank between two neighbours. Null means there is no neighbour on that
 * side. `above` must be lower than `below`.
 */
export function rankBetween(
  above: string | null,
  below: string | null,
): string {
  if (above === null && below === null) return whole(MIDDLE);
  if (above === null) return whole(Number(below!.slice(0, WIDTH)) - 1);
  if (below === null) return whole(Number(above.slice(0, WIDTH)) + 1);
  if (above >= below) throw new Error(`Ranks out of order: ${above}, ${below}`);

  let shared = 0;
  while (digit(above, shared) === digit(below, shared)) shared++;
  const low = digit(above, shared);
  const high = digit(below, shared);
  const start = above.slice(0, shared).padEnd(shared, "0");
  if (high - low > 1) return full(start + Math.floor((low + high) / 2));

  // No digit fits here, so keep the one above and go higher after it. Decimals
  // never end in 0, which would leave no room above the new rank.
  let result = start + low;
  for (let i = shared + 1; ; i++) {
    const next = digit(above, i);
    if (next < 9) return full(result + Math.ceil((next + 10) / 2));
    result += next;
  }
}

function whole(value: number) {
  return String(value).padStart(WIDTH, "0");
}

function digit(rank: string, index: number) {
  return Number(rank[index] ?? "0");
}

// Every rank has all ten digits, or stepping from it would go wrong.
function full(rank: string) {
  return rank.padEnd(WIDTH, "0");
}
