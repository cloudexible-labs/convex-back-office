import { expect, test } from "vitest";
import { rankBetween } from "./rank.js";

test("finds room between any two neighbours", () => {
  // A small generator with a fixed seed, so a failure can be repeated.
  let seed = 7;
  const random = (below: number) => {
    seed = (seed * 48271) % 2147483647;
    return seed % below;
  };
  const ranks: string[] = [];
  for (let i = 0; i < 3000; i++) {
    const at = random(ranks.length + 1);
    ranks.splice(at, 0, rankBetween(ranks[at - 1] ?? null, ranks[at] ?? null));
  }
  for (let i = 1; i < ranks.length; i++) {
    expect(ranks[i - 1] < ranks[i]).toBe(true);
  }
});

test("keeps finding room in the same gap, from either side", () => {
  for (const side of ["above", "below"]) {
    let above = rankBetween(null, null);
    let below = rankBetween(above, null);
    for (let i = 0; i < 500; i++) {
      const rank = rankBetween(above, below);
      expect(above < rank && rank < below).toBe(true);
      if (side === "above") above = rank;
      else below = rank;
    }
  }
});

test("finds room after the neighbours in between are gone", () => {
  const first = rankBetween(null, null);
  let last = first;
  for (let i = 0; i < 250; i++) last = rankBetween(last, null);
  const middle = rankBetween(first, last);
  expect(first < middle && middle < last).toBe(true);
  // Stepping on from the new rank must still go past it.
  expect(rankBetween(middle, null) > middle).toBe(true);
  expect(rankBetween(null, middle) < middle).toBe(true);
});

test("adding at either end never makes ranks longer", () => {
  let top = rankBetween(null, null);
  let bottom = top;
  for (let i = 0; i < 5000; i++) {
    top = rankBetween(null, top);
    bottom = rankBetween(bottom, null);
  }
  expect(top).toHaveLength(10);
  expect(bottom).toHaveLength(10);
});
