// Picks the ready lines that fit what's typed: lines that start with it first, then
// lines holding every typed word (the last one may be half-typed).

const FILLER = new Set("a an the and or for to of in on at with is are i we you our my your me us it this that please".split(" "));

export const normText = (s: string) =>
  s
    .toLowerCase()
    .replace(/[’']/g, "")
    .replace(/[^\p{L}\p{N}%{}]+/gu, " ")
    .trim();

export function matchPhrases(typed: string, phrases: readonly string[], max = 6): string[] {
  const low = normText(typed);
  if (!low) return [];
  const tokens = low.split(" ");
  const last = tokens.pop()!;
  const need = tokens.filter((w) => !FILLER.has(w));
  const scored: { p: string; score: number }[] = [];
  phrases.forEach((p, i) => {
    const pl = normText(p);
    if (pl === low) return;
    const words = pl.split(" ");
    let score: number;
    if (pl.startsWith(low)) score = 200;
    else if (words.some((w) => w.startsWith(last)) && need.every((w) => words.some((x) => x.startsWith(w)))) {
      // A lone filler word ("the") matches too much to be useful.
      if (!need.length && FILLER.has(last)) return;
      score = 100 + need.length * 10;
    } else return;
    scored.push({ p, score: score - i * 0.1 });
  });
  return scored
    .sort((a, b) => b.score - a.score)
    .slice(0, max)
    .map((x) => x.p);
}
