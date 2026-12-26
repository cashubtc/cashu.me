/**
 * Durable record of ecash that is being locked to a public key.
 *
 * Locked outputs have random secrets, so the seed cannot bring them back.
 * Between the swap that makes them and the history entry that holds the token
 * they exist in memory only: if the mint's response is lost or the page is
 * closed, their value is gone.
 *
 * The prepared swap is stored before the request leaves and dropped when the
 * token is in the history. Until then the mint can be asked for its signatures
 * again (NUT-09). localStorage, because it is written synchronously.
 */
import {
  CheckStateEnum,
  StaleKeysetError,
  deserializeSwapPreview,
  isMintOperationError,
  serializeSwapPreview,
  type Proof,
  type SendResponse,
  type SerializedSwapPreview,
  type SwapPreview,
  type Wallet,
} from "@cashu/cashu-ts";
import { sumProofAmounts } from "src/js/proofs";
import { useProofsStore } from "src/stores/proofs";
import { useTokensStore } from "src/stores/tokens";

const LOCKED_SENDS_KEY = "cashu.lockedSends";

/** How long the mint may still be working on a swap nobody waits for. */
const IN_FLIGHT_MS = 10 * 60_000;

type LockedSend = {
  /** The secret of the first locked output. */
  id: string;
  mint: string;
  unit: string;
  amount: number;
  createdAt: number;
  swap: SerializedSwapPreview;
};

function load(): LockedSend[] {
  try {
    const entries = JSON.parse(localStorage.getItem(LOCKED_SENDS_KEY) ?? "[]");
    return Array.isArray(entries) ? entries : [];
  } catch {
    return [];
  }
}

function save(entries: LockedSend[]): void {
  localStorage.setItem(LOCKED_SENDS_KEY, JSON.stringify(entries));
}

function drop(id: string): void {
  save(load().filter((entry) => entry.id !== id));
}

/** Carry out a prepared swap that locks `amount`, with a record of it. */
export async function swapLocked(
  wallet: Wallet,
  preview: SwapPreview,
  amount: number
): Promise<SendResponse> {
  const id = new TextDecoder().decode(preview.sendOutputs![0].secret);
  const { mintUrl } = wallet.mint;
  const swap = serializeSwapPreview(preview);
  const createdAt = Date.now();
  save([
    ...load(),
    { id, mint: mintUrl, unit: wallet.unit, amount, createdAt, swap },
  ]);
  try {
    return await wallet.completeSwap(preview);
  } catch (error) {
    if (error instanceof StaleKeysetError) {
      drop(id);
      throw error;
    }
    // Perhaps only the response is missing. A refusal does not prove the
    // contrary: cashu-ts repeats a request whose response was lost (NUT-19),
    // and the mint may refuse the copy because it has carried out the first.
    const result = await restoreSwap(wallet, preview).catch(() => "unknown");
    if (typeof result === "object") {
      return {
        keep: [...(preview.unselectedProofs ?? []), ...result.keep],
        send: result.send,
      };
    }
    if (result !== "unknown" && isMintOperationError(error)) {
      // Unless the mint is still working on the inputs or the outputs.
      if (error.code !== 11002 && error.code !== 11004) drop(id);
    }
    throw error;
  }
}

/** The token made of these proofs is in the history. */
export function lockedSendRecorded(proofs: Array<Pick<Proof, "secret">>): void {
  proofs.forEach(({ secret }) => drop(secret));
}

/**
 * Finish what an earlier run of the app left behind: put the token into the
 * history and the change into the wallet. An entry stays if the mint cannot be
 * asked.
 */
export async function recoverLockedSends(
  openWallet: (mint: string, unit: string) => Promise<Wallet>
): Promise<void> {
  const proofsStore = useProofsStore();
  for (const entry of load()) {
    // Made by this page: whoever asked for it is still waiting.
    if (entry.createdAt >= performance.timeOrigin) continue;
    try {
      const wallet = await openWallet(entry.mint, entry.unit);
      const preview = deserializeSwapPreview(entry.swap);
      const restored = await restoreSwap(wallet, preview);
      if (!restored) {
        if (Date.now() - entry.createdAt >= IN_FLIGHT_MS) drop(entry.id);
        continue;
      }
      const { keep, send } = restored;
      // The change may have been stored, and spent, before.
      const states = keep.length ? await wallet.checkProofsStates(keep) : [];
      await proofsStore.addMissingProofs(
        keep.filter((_, i) => states[i].state === CheckStateEnum.UNSPENT)
      );
      await proofsStore.removeProofs(preview.inputs);
      const fee = sumProofAmounts(send) - entry.amount;
      await useTokensStore().addPendingToken({
        amount: -entry.amount,
        token: proofsStore.serializeProofs(send),
        mint: entry.mint,
        unit: entry.unit,
        ...(fee > 0 ? { fee } : {}),
      });
      drop(entry.id);
    } catch (error) {
      console.warn("Locked ecash not recoverable yet", error);
    }
  }
}

/** What the mint signed for this swap, or undefined if it signed nothing. */
async function restoreSwap(
  wallet: Wallet,
  preview: SwapPreview
): Promise<SendResponse | undefined> {
  const keep = preview.keepOutputs ?? [];
  const send = preview.sendOutputs ?? [];
  const wanted = [...keep, ...send];
  const { outputs, signatures } = await wallet.mint.restore({
    outputs: wanted.map((output) => output.blindedMessage),
  });
  const signed = new Set(outputs.map((output) => output.B_));
  // The locked outputs were made for this swap. Change may have been signed for
  // something else, if the wallet has used its counters twice.
  if (!send.some((output) => signed.has(output.blindedMessage.B_))) {
    return undefined;
  }
  await wallet.keyChain.ensureKeysetKeys(preview.keysetId);
  const keyset = wallet.getKeyset(preview.keysetId);
  const proofs = wanted.map((output) => {
    const index = outputs.findIndex((o) => o.B_ === output.blindedMessage.B_);
    if (index < 0) throw new Error("the mint restored only a part of a swap");
    return output.toProof(signatures[index], keyset);
  });
  return {
    keep: proofs.slice(0, keep.length),
    send: proofs.slice(keep.length),
  };
}
