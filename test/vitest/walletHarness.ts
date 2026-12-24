// The real stores on a fake IndexedDB, talking to a FakeMint. Import this
// before anything from src/stores, and mock src/js/notify in the test.
import "fake-indexeddb/auto";
import { createPinia, setActivePinia } from "pinia";
import { nextTick } from "vue";
// The wallet store first: it uses other stores while it loads.
import { useWalletStore } from "src/stores/wallet";
import { cashuDb } from "src/stores/dexie";
import { useMintsStore } from "src/stores/mints";
import { usePaymentHistoryStore } from "src/stores/paymentHistory";
import { useProofsStore } from "src/stores/proofs";
import { useTokensStore } from "src/stores/tokens";
import { FakeMint, serveMints } from "./fakeMint";

export const MNEMONIC =
  "abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon about";

/** A new wallet that knows these mints; the first one is active. */
export async function newWallet(...mints: FakeMint[]) {
  serveMints(...mints);
  await Promise.all(cashuDb.tables.map((table) => table.clear()));
  localStorage.clear();
  setActivePinia(createPinia());
  const mintsStore = useMintsStore();
  mintsStore.mints = mints.map((mint) => mint.stored());
  mintsStore.activeMintUrl = mints[0].url;
  mintsStore.activeUnit = mints[0].keysets[0].unit;
  useWalletStore().mnemonic = MNEMONIC;
  await nextTick();
  return stores();
}

/** Start the app again: only what is in storage survives. */
export async function reload() {
  await nextTick();
  setActivePinia(createPinia());
  return stores();
}

async function stores() {
  const history = usePaymentHistoryStore();
  let loads = 0;
  history.$onAction(({ name }) => {
    if (name === "setCache") loads++;
  });
  await history.init();
  // Every write refreshes the store. Its live query may report an older state
  // after that, which would make the tests depend on the timing.
  await until(() => loads > 1);
  history.subscription.unsubscribe();
  await useTokensStore().initEcashHistory();
  const wallet = useWalletStore();
  wallet.syncPaymentHistoryCache();
  return {
    wallet,
    history,
    mints: useMintsStore(),
    proofs: useProofsStore(),
    tokens: useTokensStore(),
  };
}

/** What the wallet can spend, straight from the database. */
export async function balance() {
  const proofs = await cashuDb.proofs.toArray();
  return proofs
    .filter((p) => !p.reserved)
    .reduce((sum, p) => sum + Number(p.amount), 0);
}

/** Put freshly signed ecash into the wallet. */
export async function fund(mint: FakeMint, amount: number) {
  const { unit } = mint.keysets[0];
  const wallet = await useWalletStore().mintWallet(mint.url, unit);
  const quote = `funding-${mint.mintQuotes.size}`;
  mint.addMintQuote(quote, amount);
  const proofs = await wallet.ops
    .mintBolt11(amount, quote)
    .asDeterministic()
    .run();
  await useProofsStore().addProofs(proofs);
  // The proofs store learns about it from a live query.
  await until(() => useProofsStore().proofs.length >= proofs.length);
  useProofsStore().updateActiveProofs();
}

export async function until(done: () => boolean) {
  for (let i = 0; i < 200 && !done(); i++) {
    await new Promise((resolve) => setTimeout(resolve, 5));
  }
  if (!done()) throw new Error("timed out waiting for a condition");
}
