/**
 * Durable record of ecash the mint may have issued without the wallet seeing it.
 *
 * Minting uses deterministic outputs, so the counter range a mint call reserved
 * is enough to ask the mint for its signatures again (NUT-09). Without a record
 * of that range, a call whose response was lost, or a reload before the proofs
 * reached IndexedDB, leaves the value issued at the mint and absent from the
 * wallet: the quote reads as issued, and the only way back is a full restore
 * from the seed that the user has no reason to run.
 *
 * The range is written the moment cashu-ts reserves it (before the request) and
 * cleared once the proofs are stored or the mint has not signed it.
 * localStorage, not IndexedDB, because cashu-ts fires `countersReserved`
 * synchronously and does not await its handler.
 */
import {
  CheckStateEnum,
  StaleKeysetError,
  isMintOperationError,
  type OperationCounters,
  type Proof,
} from "@cashu/cashu-ts";

const ISSUANCE_JOURNAL_KEY = "cashu.issuanceJournal";

/**
 * How long a request may still be on its way to the mint, or be worked on
 * there, after the wallet lost sight of it (a dropped connection, a reload).
 * Longer than the 5 minutes one mint request may take.
 */
const IN_FLIGHT_MS = 10 * 60_000;

export type IssuanceAttempt = {
  /** More than one for a batch (NUT-29), which is issued as a whole. */
  quotes: string[];
  mint: string;
  keysetId: string;
  start: number;
  count: number;
  createdAt: number;
  /** The mint refused it, but its outputs are signed. */
  refused?: boolean;
};

/** What recovery needs from a cashu-ts Wallet. */
export type RestoringWallet = {
  restore(
    start: number,
    count: number,
    config?: { keysetId?: string }
  ): Promise<{ proofs: Proof[] }>;
  checkProofsStates(
    proofs: Array<Pick<Proof, "secret" | "id">>
  ): Promise<Array<{ state: string }>>;
};

type CountingWallet = Pick<RestoringWallet, "restore"> & {
  on: {
    countersReserved(
      handler: (counters: OperationCounters) => void
    ): () => void;
  };
};

function load(): IssuanceAttempt[] {
  try {
    const attempts = JSON.parse(
      localStorage.getItem(ISSUANCE_JOURNAL_KEY) ?? "[]"
    );
    return Array.isArray(attempts) ? attempts : [];
  } catch {
    return [];
  }
}

function save(attempts: IssuanceAttempt[]): void {
  localStorage.setItem(ISSUANCE_JOURNAL_KEY, JSON.stringify(attempts));
}

function same(a: IssuanceAttempt, b: IssuanceAttempt): boolean {
  return (
    a.mint === b.mint &&
    a.keysetId === b.keysetId &&
    a.start === b.start &&
    a.count === b.count
  );
}

/** The mint is still working on the outputs or the quote. */
function isInProgress({ code }: { code: number }): boolean {
  return code === 11004 || code === 20005;
}

export function journalIssuance(attempt: IssuanceAttempt): void {
  const all = load();
  if (!all.some((a) => same(a, attempt))) save([...all, attempt]);
}

export function resolveIssuance(attempt: IssuanceAttempt): void {
  save(load().filter((a) => !same(a, attempt)));
}

export function pendingIssuance(
  mint: string,
  quote: string
): IssuanceAttempt[] {
  return load().filter((a) => a.mint === mint && a.quotes.includes(quote));
}

/**
 * Run one mint request for `quotes` and store what it issued, with the counter
 * range it reserves on record until that is done.
 */
export async function mintJournaled(
  wallet: CountingWallet,
  mint: string,
  quotes: string[],
  request: () => Promise<Proof[]>,
  store: (proofs: Proof[]) => Promise<void>
): Promise<Proof[]> {
  const reserved: IssuanceAttempt[] = [];
  const stop = wallet.on.countersReserved(({ keysetId, start, count }) => {
    const attempt = {
      quotes,
      mint,
      keysetId,
      start,
      count,
      createdAt: Date.now(),
    };
    reserved.push(attempt);
    journalIssuance(attempt);
  });
  let proofs: Proof[];
  try {
    proofs = await request();
  } catch (error) {
    if (error instanceof StaleKeysetError) {
      reserved.forEach(resolveIssuance);
    } else if (isMintOperationError(error) && !isInProgress(error)) {
      for (const attempt of reserved) await settleRefused(wallet, attempt);
    }
    throw error;
  } finally {
    stop();
  }
  await store(proofs);
  reserved.forEach(resolveIssuance);
  // The quote was still open, so nothing refused before had been issued for it.
  quotes
    .flatMap((quote) => pendingIssuance(mint, quote))
    .filter((attempt) => attempt.refused)
    .forEach(resolveIssuance);
  return proofs;
}

/**
 * A refusal does not prove that nothing was issued: cashu-ts repeats a request
 * whose response was lost (NUT-19), and the mint may refuse the copy because it
 * has carried out the first one. Then its outputs are signed. They also are if
 * the range had been used for something else, which only the state of the quote
 * can tell; recovery starts from there.
 */
async function settleRefused(
  wallet: CountingWallet,
  attempt: IssuanceAttempt
): Promise<void> {
  const { start, count, keysetId } = attempt;
  let signed = true; // unless the mint says otherwise
  try {
    const { proofs } = await wallet.restore(start, count, { keysetId });
    signed = proofs.length > 0;
  } catch (error) {
    console.warn("Refused mint request not checked", error);
  }
  resolveIssuance(attempt);
  if (signed) journalIssuance({ ...attempt, refused: true });
}

/**
 * Ask the mint for the signatures of every journalled attempt on `quote` and
 * hand the unspent proofs to `store`. An attempt is dropped once its proofs are
 * stored. When the mint has signed nothing for it, it is dropped only once its
 * request can no longer be in flight: the mint gives the same answer for a
 * request that never arrived and for one it signs a moment later. It is kept
 * when the mint cannot be asked, and tried again next time.
 *
 * Returns the proofs recovered.
 */
export async function recoverJournaledIssuance(
  wallet: RestoringWallet,
  mint: string,
  quote: string,
  store: (proofs: Proof[]) => Promise<void>
): Promise<Proof[]> {
  const recovered: Proof[] = [];
  for (const attempt of pendingIssuance(mint, quote)) {
    try {
      const { proofs } = await wallet.restore(attempt.start, attempt.count, {
        keysetId: attempt.keysetId,
      });
      if (proofs.length) {
        const states = await wallet.checkProofsStates(proofs);
        if (states.length !== proofs.length) {
          throw new Error("mint did not report a state for every proof");
        }
        const live = proofs.filter(
          (_, i) => states[i].state === CheckStateEnum.UNSPENT
        );
        if (live.length) await store(live);
        recovered.push(...live);
      } else if (
        !attempt.refused &&
        Date.now() - attempt.createdAt < IN_FLIGHT_MS
      ) {
        continue;
      }
      resolveIssuance(attempt);
    } catch (error) {
      console.warn("Issued ecash not recoverable yet", error);
    }
  }
  return recovered;
}

/**
 * Bring back what an earlier, unanswered request on an issued quote was given.
 * Throws while that is still open: until then the quote must not be settled.
 */
export async function recoverIssuedQuote(
  wallet: RestoringWallet,
  mint: string,
  quote: string,
  store: (proofs: Proof[]) => Promise<void>
): Promise<Proof[]> {
  const recovered = await recoverJournaledIssuance(wallet, mint, quote, store);
  if (pendingIssuance(mint, quote).length > 0) {
    throw new Error("The mint issued ecash that could not be restored yet.");
  }
  return recovered;
}
