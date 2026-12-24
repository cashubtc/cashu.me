/**
 * Names a quote. Its id is unique only within the mint that made it, so refer
 * to it together with the mint wherever that is known; an invoice of the
 * payment history does. A bare id fits a quote of any mint.
 */
export type QuoteRef = string | { quote: string; mint?: string };

export function toQuoteRef(ref: QuoteRef): { quote: string; mint?: string } {
  if (typeof ref === "string") return { quote: ref };
  return ref.mint ? { quote: ref.quote, mint: ref.mint } : { quote: ref.quote };
}

export function sameQuote(left: QuoteRef, right: QuoteRef): boolean {
  const a = toQuoteRef(left);
  const b = toQuoteRef(right);
  return a.quote === b.quote && (!a.mint || !b.mint || a.mint === b.mint);
}
