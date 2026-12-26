import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { balance, newWallet, reload } from "../../../test/vitest/walletHarness";
import { FakeMint } from "../../../test/vitest/fakeMint";
import { useTransactionWorkerStore } from "src/stores/transactionWorker";

vi.mock("src/js/notify", () => ({
  notify: vi.fn(),
  notifyApiError: vi.fn(),
  notifyError: vi.fn(),
  notifySuccess: vi.fn(),
  notifyWarning: vi.fn(),
}));

let mint: FakeMint;

async function requestInvoice(quote: string, amount: number) {
  const { useWalletStore } = await import("src/stores/wallet");
  const { request } = mint.addMintQuote(quote, amount);
  await useWalletStore().addPaymentHistory({
    quote,
    amount,
    request,
    memo: "",
    date: new Date().toISOString(),
    status: "pending",
    mint: mint.url,
    unit: "sat",
    type: "bolt11",
    direction: "mint",
  } as any);
}

describe("a mint answer that never arrives", () => {
  beforeEach(() => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.spyOn(console, "warn").mockImplementation(() => {});
    mint = new FakeMint("https://mint.example");
  });
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it("is made up for before the invoice counts as paid", async () => {
    let { wallet } = await newWallet(mint);
    await requestInvoice("q1", 100);
    mint.loseResponse("/v1/mint/bolt11");
    await expect(wallet.checkInvoiceBolt11("q1", false)).rejects.toThrow();
    expect(mint.mintQuotes.get("q1")!.state).toBe("ISSUED");
    expect(await balance()).toBe(0);

    ({ wallet } = await reload());
    await wallet.checkInvoiceBolt11("q1", false);

    expect(await balance()).toBe(100);
    expect(wallet.invoiceHistory[0].status).toBe("paid");
  });

  it("does not mark the invoice paid while the mint cannot restore", async () => {
    const { wallet } = await newWallet(mint);
    await requestInvoice("q1", 100);
    mint.loseResponse("/v1/mint/bolt11");
    await expect(wallet.checkInvoiceBolt11("q1", false)).rejects.toThrow();

    mint.refuseConnection("/v1/restore");
    await expect(wallet.checkInvoiceBolt11("q1", false)).rejects.toThrow();
    expect(wallet.invoiceHistory[0].status).toBe("pending");

    await wallet.checkInvoiceBolt11("q1", false);
    expect(await balance()).toBe(100);
    expect(wallet.invoiceHistory[0].status).toBe("paid");
  });

  it("is made up for although a repeated request was refused", async () => {
    // cashu-ts repeats it, and the mint no longer has the answer in its cache.
    mint.advertiseCache("/v1/mint/bolt11");
    const { wallet } = await newWallet(mint);
    await requestInvoice("q1", 100);
    mint.loseResponse("/v1/mint/bolt11");
    await expect(wallet.checkInvoiceBolt11("q1", false)).rejects.toThrow(
      "already"
    );
    expect(mint.count("POST /v1/mint/bolt11")).toBe(2);

    await wallet.checkInvoiceBolt11("q1", false);

    expect(await balance()).toBe(100);
    expect(wallet.invoiceHistory[0].status).toBe("paid");
  });

  it("is made up for when the websocket asks to mint again", async () => {
    const { wallet } = await newWallet(mint);
    await requestInvoice("q1", 100);
    const mintNow = () => wallet.mintBolt11(wallet.invoiceHistory[0], false);
    mint.loseResponse("/v1/mint/bolt11");
    await expect(mintNow()).rejects.toThrow();

    await mintNow();

    expect(await balance()).toBe(100);
    expect(wallet.invoiceHistory[0].status).toBe("paid");
  });

  describe("to a batch", () => {
    beforeEach(() => {
      mint.info.nuts[29] = { methods: ["bolt11"], max_batch_size: 10 };
    });

    const checkBatch = async (quotes: string[]) => {
      const worker = useTransactionWorkerStore();
      const { useWalletStore } = await import("src/stores/wallet");
      const wallet = useWalletStore();
      await worker.runMintBatch(
        {
          kind: "incoming-batch",
          mintUrl: mint.url,
          unit: "sat",
          method: "bolt11" as any,
          entries: quotes.map((quote) => ({
            queueEntry: {
              quote,
              addedAt: 0,
              lastChecked: 0,
              checkCount: 0,
              usesBatchPath: true,
            },
            invoice: wallet.invoiceHistory.find((i) => i.quote === quote),
          })),
        },
        wallet,
        Date.now()
      );
      return wallet;
    };

    it("is made up for before the invoices count as paid", async () => {
      await newWallet(mint);
      await requestInvoice("q1", 100);
      await requestInvoice("q2", 28);
      mint.loseResponse("/v1/mint/bolt11/batch");
      await expect(checkBatch(["q1", "q2"])).rejects.toThrow();
      expect(mint.mintQuotes.get("q2")!.state).toBe("ISSUED");

      await reload();
      const wallet = await checkBatch(["q1", "q2"]);

      expect(await balance()).toBe(128);
      expect(wallet.invoiceHistory.map((i) => i.status)).toEqual([
        "paid",
        "paid",
      ]);
    });

    it("that was already minted one by one is made up for as well", async () => {
      const { wallet } = await newWallet(mint);
      await requestInvoice("q1", 100);
      mint.loseResponse("/v1/mint/bolt11");
      await expect(wallet.checkInvoiceBolt11("q1", false)).rejects.toThrow();

      await checkBatch(["q1"]);

      expect(await balance()).toBe(100);
    });
  });
});
