import { beforeEach, describe, expect, it, vi } from "vitest";
import { balance, fund, newWallet } from "../../../test/vitest/walletHarness";
import { FakeMint } from "../../../test/vitest/fakeMint";
import { cashuDb } from "src/stores/dexie";
import { useTransactionWorkerStore } from "src/stores/transactionWorker";

vi.mock("src/js/notify", () => ({
  notifyApiError: vi.fn(),
  notifyError: vi.fn(),
  notifySuccess: vi.fn(),
  notifyWarning: vi.fn(),
  notify: vi.fn(),
}));

describe("two mints that use the same quote id", () => {
  let a: FakeMint;
  let b: FakeMint;
  beforeEach(() => {
    a = new FakeMint("https://a.example");
    b = new FakeMint("https://b.example");
  });

  const invoice = (mint: FakeMint, amount: number, rest = {}) => ({
    quote: "q",
    mintQuote: { ...mint.mintQuotes.get("q")! },
    amount,
    request: mint.mintQuotes.get("q")!.request,
    memo: "",
    date: new Date(2026, 0, mint === a ? 1 : 2).toISOString(),
    status: "pending" as const,
    mint: mint.url,
    unit: "sat",
    type: "bolt11",
    direction: "mint" as const,
    ...rest,
  });

  it("keeps both invoices and claims each at its own mint", async () => {
    const { wallet } = await newWallet(a, b);
    a.addMintQuote("q", 21);
    b.addMintQuote("q", 100);
    await wallet.addPaymentHistory(invoice(a, 21) as any);
    await wallet.addPaymentHistory(invoice(b, 100) as any);

    expect(
      wallet.invoiceHistory.map((i) => [i.mint, i.amount, i.mintQuote?.request])
    ).toEqual([
      [a.url, 21, a.mintQuotes.get("q")!.request],
      [b.url, 100, b.mintQuotes.get("q")!.request],
    ]);

    await wallet.checkInvoiceBolt11(wallet.invoiceHistory[1] as any, false);
    expect(await balance()).toBe(100);
    expect(wallet.invoiceHistory.map((i) => i.status)).toEqual([
      "pending",
      "paid",
    ]);
    await wallet.checkInvoiceBolt11(wallet.invoiceHistory[0] as any, false);
    expect(await balance()).toBe(121);
  });

  it("lets the worker claim both", async () => {
    const { wallet } = await newWallet(a, b);
    a.addMintQuote("q", 21);
    b.addMintQuote("q", 100);
    const worker = useTransactionWorkerStore();
    for (const i of [invoice(a, 21), invoice(b, 100)]) {
      await wallet.addPaymentHistory(i as any);
      worker.addInvoiceToChecker(i as any);
    }
    expect(worker.quotes).toHaveLength(2);
    worker.quotes.forEach((entry) => (entry.lastChecked = 0));

    await worker.processTransactions(wallet);

    expect(await balance()).toBe(121);
    expect(worker.quotes).toHaveLength(0);
  });

  it("does not release ecash that pays a quote of the other mint", async () => {
    const { wallet, proofs } = await newWallet(a, b);
    await fund(a, 64);
    await proofs.setReserved(await proofs.getProofs(), true, "m");
    const melt = {
      quote: "m",
      amount: 10,
      fee_reserve: 0,
      unit: "sat",
      request: "lnbc1",
      expiry: 0,
      state: "UNPAID",
      payment_preimage: null,
    };
    b.meltQuotes.set("m", melt);
    await wallet.addPaymentHistory({
      quote: "m",
      meltQuote: melt,
      amount: -10,
      request: "lnbc1",
      memo: "",
      date: new Date().toISOString(),
      status: "pending",
      mint: b.url,
      unit: "sat",
      type: "bolt11",
      direction: "melt",
    } as any);

    await wallet.checkOutgoingInvoice("m", false);

    expect(wallet.invoiceHistory).toEqual([]);
    expect(await proofs.getProofs()).toMatchObject([
      { amount: 64, reserved: true, quote: "m" },
    ]);
  });

  it("removes only the payment that is meant", async () => {
    const { wallet, history } = await newWallet(a, b);
    a.addMintQuote("q", 21);
    b.addMintQuote("q", 100);
    await wallet.addPaymentHistory(invoice(a, 21) as any);
    await wallet.addPaymentHistory(invoice(b, 100) as any);

    await wallet.removeOutgoingInvoiceFromHistory({ quote: "q", mint: b.url });

    expect(history.invoiceHistory.map((i) => i.mint)).toEqual([a.url]);
    expect(await cashuDb.mintQuotes.toArray()).toMatchObject([
      { mint: a.url, quote: "q" },
    ]);
  });
});
