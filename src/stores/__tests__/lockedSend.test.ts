import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  balance,
  fund,
  newWallet,
  reload,
} from "../../../test/vitest/walletHarness";
import { FakeMint, yOf } from "../../../test/vitest/fakeMint";
import { getPubKeyFromPrivKey, PaymentRequest } from "@cashu/cashu-ts";
import { bytesToHex, hexToBytes } from "@noble/hashes/utils.js";
import { lockedSendRecorded } from "src/js/locked-send-journal";
import token from "src/js/token";
import { cashuDb } from "src/stores/dexie";

vi.mock("src/js/notify", () => ({
  notifyApiError: vi.fn(),
  notifyError: vi.fn(),
  notifySuccess: vi.fn(),
  notifyWarning: vi.fn(),
  notify: vi.fn(),
}));

const receiver = bytesToHex(getPubKeyFromPrivKey(hexToBytes("22".repeat(32))));

describe("ecash locked to a public key", () => {
  let mint: FakeMint;
  beforeEach(() => {
    mint = new FakeMint("https://mint.example");
  });

  const funded = async () => {
    const stores = await newWallet(mint);
    await fund(mint, 100);
    const mintWallet = await stores.wallet.mintWallet(mint.url, "sat");
    return { ...stores, mintWallet, proofs: await stores.proofs.getProofs() };
  };

  /** What the app does when it starts, `minutes` later. */
  const restart = async (minutes = 0) => {
    const stores = await reload();
    const now = Date.now() + 1 + minutes * 60_000;
    vi.spyOn(performance, "timeOrigin", "get").mockReturnValue(now);
    vi.useFakeTimers({ toFake: ["Date"], now });
    try {
      await stores.wallet.recoverLockedSends();
    } finally {
      vi.useRealTimers();
      vi.restoreAllMocks();
    }
    return stores;
  };

  /** What the tokens in the history are worth to whoever they are for. */
  const sent = async () => {
    const history = await cashuDb.ecashHistory.toArray();
    const tokens = await Promise.all(
      history.map((t: any) => token.decodeFull(t.token))
    );
    return tokens
      .flatMap((t) => t!.proofs)
      .filter((p) => !mint.isSpent(p.secret))
      .reduce((sum, p) => sum + Number(p.amount), 0);
  };

  it("is handed over although the mint's response was lost", async () => {
    const { wallet, mintWallet, proofs } = await funded();
    mint.loseResponse("/v1/swap");
    const { sendProofs } = await wallet.sendToLock(
      proofs,
      mintWallet,
      33,
      receiver
    );
    expect(sendProofs.reduce((sum, p) => sum + Number(p.amount), 0)).toBe(33);
    expect(await balance()).toBe(67);
  });

  it("is in the history after a restart if the connection was lost", async () => {
    const { wallet, mintWallet, proofs } = await funded();
    mint.loseResponse("/v1/swap");
    mint.refuseConnection("/v1/restore");
    await expect(
      wallet.sendToLock(proofs, mintWallet, 33, receiver)
    ).rejects.toThrow("Failed to fetch");

    const { tokens } = await restart();

    expect(await balance()).toBe(67);
    expect(await sent()).toBe(33);
    expect(tokens.historyTokens).toMatchObject([
      { status: "pending", amount: -33, mint: mint.url, unit: "sat" },
    ]);
  });

  it("is in the history after a restart if a repeated request was refused", async () => {
    // cashu-ts repeats it, and the mint no longer has the answer in its cache.
    mint.advertiseCache("/v1/swap");
    const { wallet, mintWallet, proofs } = await funded();
    mint.loseResponse("/v1/swap");
    mint.refuseConnection("/v1/restore");
    await expect(
      wallet.sendToLock(proofs, mintWallet, 33, receiver)
    ).rejects.toThrow("already spent");
    expect(mint.count("POST /v1/swap")).toBe(2);

    await restart();

    expect(await balance()).toBe(67);
    expect(await sent()).toBe(33);
  });

  it("forgets a swap that the mint refused", async () => {
    const { wallet, mintWallet, proofs } = await funded();
    proofs.forEach((p) => mint.pending.add(yOf(p.secret)));
    await expect(
      wallet.sendToLock(proofs, mintWallet, 33, receiver)
    ).rejects.toThrow("already spent");
    const asked = mint.count("POST /v1/restore");

    await restart();

    expect(mint.count("POST /v1/restore")).toBe(asked);
    expect(await sent()).toBe(0);
  });

  it("is in the history after a restart if a payment request locked it", async () => {
    const { wallet, mintWallet, proofs } = await funded();
    const request = PaymentRequest.fromRawRequest({
      a: 33,
      u: "sat",
      m: [mint.url],
      nut10: { k: "P2PK", d: receiver },
    } as any);
    // The app is closed before the token is in the history.
    await wallet.sendToRequest(proofs, mintWallet, request);

    await restart();

    expect(await balance()).toBe(67);
    expect(await sent()).toBe(33);
  });

  it("is recorded once", async () => {
    const { wallet, mintWallet, proofs } = await funded();
    const { sendProofs } = await wallet.sendToLock(
      proofs,
      mintWallet,
      33,
      receiver
    );
    lockedSendRecorded(sendProofs);

    expect((await restart()).tokens.historyTokens).toHaveLength(0);
  });

  it("leaves a swap alone that the mint did not carry out", async () => {
    const { wallet, mintWallet, proofs } = await funded();
    mint.refuseConnection("/v1/swap");
    await expect(
      wallet.sendToLock(proofs, mintWallet, 33, receiver)
    ).rejects.toThrow("Failed to fetch");

    await restart();
    expect(mint.count("POST /v1/restore")).toBe(2);
    // It can no longer be on its way to the mint.
    await restart(11);
    await restart(12);
    expect(mint.count("POST /v1/restore")).toBe(3);
    expect(await balance()).toBe(100);
    expect(await sent()).toBe(0);
  });

  it("does not bring back change that was spent in the meantime", async () => {
    const { wallet, mintWallet, proofs } = await funded();
    await wallet.sendToLock(proofs, mintWallet, 33, receiver);
    const change = await cashuDb.proofs.toArray();
    await cashuDb.proofs.clear();
    change.forEach((p) => mint.spent.add(yOf(p.secret)));

    await restart();

    expect(await balance()).toBe(0);
    expect(await sent()).toBe(33);
  });
});
