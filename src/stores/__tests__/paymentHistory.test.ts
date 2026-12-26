import "fake-indexeddb/auto";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { nextTick } from "vue";
import { cashuDb } from "src/stores/dexie";
import { usePaymentHistoryStore } from "src/stores/paymentHistory";
import { useWalletStore } from "src/stores/wallet";
import { PaymentMethod } from "src/stores/walletTypes";

vi.mock("vue-i18n", async (importOriginal) => {
  const actual = await importOriginal<typeof import("vue-i18n")>();
  return {
    ...actual,
    useI18n: () => ({ t: (key: string) => key }),
  };
});

describe("payment history store", () => {
  beforeEach(async () => {
    localStorage.clear();
    await cashuDb.paymentHistory.clear();
    await cashuDb.mintQuotes.clear();
    await cashuDb.meltQuotes.clear();
  });

  it("migrates legacy invoiceHistory into payment and quote tables", async () => {
    const legacyHistory = [
      {
        quote: "bolt11-mint-q",
        amount: 21,
        request: "lnbc21",
        memo: "",
        date: "2026-03-10T12:00:00.000Z",
        status: "pending",
        mint: "https://mint.example",
        unit: "sat",
        type: PaymentMethod.Bolt11,
        mintQuote: {
          quote: "bolt11-mint-q",
          request: "lnbc21",
          unit: "sat",
          amount: 21,
          state: "UNPAID",
          expiry: null,
        },
      },
      {
        quote: "bolt12-offer-q",
        amount: 100,
        request: "lno1offer",
        memo: "",
        date: "2026-03-10T12:01:00.000Z",
        paidDate: "2026-03-10T12:01:00.000Z",
        status: "paid",
        mint: "https://mint.example",
        unit: "sat",
        type: PaymentMethod.Bolt12,
        mintQuote: {
          quote: "bolt12-offer-q",
          request: "lno1offer",
          unit: "sat",
          amount: null,
          expiry: null,
          pubkey: "pubkey",
          amount_paid: 150,
          amount_issued: 150,
        },
      },
      {
        quote: "subpayment:abc",
        parentQuote: "bolt12-offer-q",
        amount: 50,
        request: "lno1offer",
        memo: "",
        date: "2026-03-10T12:02:00.000Z",
        paidDate: "2026-03-10T12:02:00.000Z",
        status: "paid",
        mint: "https://mint.example",
        unit: "sat",
        type: PaymentMethod.Bolt12Subpayment,
        mintQuote: {
          quote: "bolt12-offer-q",
          request: "lno1offer",
          unit: "sat",
          amount: null,
          expiry: null,
          pubkey: "pubkey",
          amount_paid: 150,
          amount_issued: 150,
        },
      },
      {
        quote: "onchain-melt-q",
        amount: -112,
        request: "bc1qaddress",
        memo: "Outgoing invoice",
        date: "2026-03-10T12:03:00.000Z",
        status: "pending",
        mint: "https://mint.example",
        unit: "sat",
        type: PaymentMethod.Onchain,
        meltQuote: {
          quote: "onchain-melt-q",
          amount: 100,
          unit: "sat",
          state: "PENDING",
          expiry: 0,
          request: "bc1qaddress",
          fee_options: [{ fee_index: 1, fee_reserve: 12, estimated_blocks: 6 }],
          selected_fee_index: 1,
          outpoint: null,
        },
      },
    ];

    localStorage.setItem("cashu.invoiceHistory", JSON.stringify(legacyHistory));

    const store = usePaymentHistoryStore();
    await store.migrateLegacyInvoiceHistoryFromLocalStorage();

    expect(localStorage.getItem("cashu.invoiceHistory")).toBeNull();

    const payments = await cashuDb.paymentHistory.toArray();
    const mintQuotes = await cashuDb.mintQuotes.toArray();
    const meltQuotes = await cashuDb.meltQuotes.toArray();

    expect(payments).toHaveLength(4);
    expect(mintQuotes).toHaveLength(2);
    expect(meltQuotes).toHaveLength(1);
    expect(payments.every((row) => !row.mintQuote && !row.meltQuote)).toBe(
      true
    );

    const subpayment = payments.find((row) => row.id === "subpayment:abc");
    expect(subpayment).toMatchObject({
      quote: "bolt12-offer-q",
      parentQuote: "bolt12-offer-q",
      method: PaymentMethod.Bolt12,
      paymentType: PaymentMethod.Bolt12Subpayment,
    });

    expect(mintQuotes.find((row) => row.quote === "bolt12-offer-q")).toEqual(
      expect.objectContaining({
        method: PaymentMethod.Bolt12,
        amount: null,
        amount_paid: 150,
        amount_issued: 150,
      })
    );
    expect(meltQuotes[0]).toEqual(
      expect.objectContaining({
        method: PaymentMethod.Onchain,
        fee_options: [{ fee_index: 1, fee_reserve: 12, estimated_blocks: 6 }],
      })
    );

    expect(
      store.invoiceHistory.find((row) => row.id === "subpayment:abc")
    ).toEqual(
      expect.objectContaining({
        quote: "bolt12-offer-q",
        type: PaymentMethod.Bolt12Subpayment,
        mintQuote: expect.objectContaining({ quote: "bolt12-offer-q" }),
      })
    );

    await store.migrateLegacyInvoiceHistoryFromLocalStorage();

    expect(store.paymentHistory).toHaveLength(4);
    expect(store.mintQuotes).toHaveLength(2);
    expect(store.meltQuotes).toHaveLength(1);
  });

  it("keeps the wallet invoiceHistory mirror synced with payment history changes", async () => {
    const walletStore = useWalletStore();
    const paymentHistoryStore = usePaymentHistoryStore();

    await walletStore.initPaymentHistory();
    await paymentHistoryStore.addPayment({
      quote: "mirror-q",
      amount: 21,
      request: "lnbc21",
      memo: "",
      date: "2026-03-10T12:00:00.000Z",
      status: "pending",
      mint: "https://mint.example",
      unit: "sat",
      type: PaymentMethod.Bolt11,
    });
    await nextTick();

    expect(walletStore.invoiceHistory).toHaveLength(1);
    expect(walletStore.invoiceHistory[0]).toEqual(
      expect.objectContaining({
        quote: "mirror-q",
        status: "pending",
      })
    );

    await paymentHistoryStore.setPaymentPaid("mirror-q", { amount: 21 });
    await nextTick();

    expect(walletStore.invoiceHistory[0]).toEqual(
      expect.objectContaining({
        quote: "mirror-q",
        status: "paid",
      })
    );
  });

  it("persists the requested amount of an on-chain deposit address", async () => {
    const paymentHistoryStore = usePaymentHistoryStore();
    await paymentHistoryStore.addPayment({
      quote: "onchain-q",
      amount: 0,
      request: "bc1qaddress",
      memo: "",
      date: "2026-03-10T12:00:00.000Z",
      status: "pending",
      mint: "https://mint.example",
      unit: "sat",
      type: PaymentMethod.Onchain,
      direction: "mint",
      requestedAmount: 25000,
    });

    expect(await cashuDb.paymentHistory.toArray()).toEqual([
      expect.objectContaining({ quote: "onchain-q", requestedAmount: 25000 }),
    ]);
    await paymentHistoryStore.refreshFromDexie();
    expect(paymentHistoryStore.invoiceHistory[0]).toEqual(
      expect.objectContaining({ quote: "onchain-q", requestedAmount: 25000 })
    );
  });

  it("creates a mint invoice after viewing a reactive outgoing payment", async () => {
    const paymentHistoryStore = usePaymentHistoryStore();
    await paymentHistoryStore.addPayment({
      quote: "old-melt-q",
      amount: -12,
      request: "lnbc-old",
      memo: "Outgoing invoice",
      date: "2026-03-10T12:00:00.000Z",
      status: "pending",
      mint: "https://mint.example",
      unit: "sat",
      type: PaymentMethod.Bolt11,
      meltQuote: {
        quote: "old-melt-q",
        amount: 10,
        fee_reserve: 2,
        unit: "sat",
        state: "UNPAID",
        expiry: 0,
        change: [],
      },
      meltChangeOutputData: [],
    });

    const walletStore = useWalletStore();
    walletStore.invoiceData = paymentHistoryStore.invoiceHistory[0];
    expect(walletStore.invoiceData.meltQuote).toBeDefined();
    expect(() =>
      structuredClone(walletStore.invoiceData.meltChangeOutputData)
    ).toThrow();

    const mintWallet = {
      loadMint: vi.fn(),
      getMintInfo: () => ({
        isSupported: () => ({ supported: false }),
      }),
      createMintQuoteBolt11: vi.fn(async () => ({
        quote: "new-mint-q",
        request: "lnbc-new",
        unit: "sat",
        amount: 21,
        state: "UNPAID",
        expiry: null,
      })),
      mint: { mintUrl: "https://mint.example" },
      unit: "sat",
    };

    await expect(
      walletStore.requestMintBolt11(21, mintWallet as any)
    ).resolves.toEqual(expect.objectContaining({ quote: "new-mint-q" }));

    const persistedPayment = await cashuDb.paymentHistory.get(
      "mint:https://mint.example:new-mint-q"
    );
    expect(persistedPayment).toEqual(
      expect.objectContaining({
        direction: "mint",
        method: PaymentMethod.Bolt11,
        amount: 21,
      })
    );
    expect(walletStore.invoiceData).not.toHaveProperty("meltQuote");
    expect(walletStore.invoiceData).not.toHaveProperty("meltChangeOutputData");
  });

  describe("deleteOldPaidPayments", () => {
    const mint = "https://mint.example";

    function bolt11Mint(
      quote: string,
      date: string,
      status: "paid" | "pending",
      state: string
    ) {
      return {
        quote,
        amount: 21,
        request: `lnbc-${quote}`,
        memo: "",
        date,
        status,
        mint,
        unit: "sat",
        type: PaymentMethod.Bolt11,
        mintQuote: {
          quote,
          request: `lnbc-${quote}`,
          unit: "sat",
          amount: 21,
          state,
          expiry: null,
        },
      };
    }

    beforeEach(async () => {
      await cashuDb.proofs.clear();
    });

    it("deletes the quote rows of pruned payments", async () => {
      const store = usePaymentHistoryStore();
      // The wallet marks a minted bolt11 payment paid without persisting
      // the ISSUED state, so the pruned quote row is still PAID.
      await store.addPayment(
        bolt11Mint("old-q", "2026-03-01T00:00:00.000Z", "paid", "PAID")
      );
      await store.addPayment({
        quote: "old-melt-q",
        amount: -10,
        request: "lnbc-out",
        memo: "",
        date: "2026-03-02T00:00:00.000Z",
        status: "paid",
        mint,
        unit: "sat",
        type: PaymentMethod.Bolt11,
        meltQuote: { quote: "old-melt-q", amount: 10, state: "PENDING" },
      });
      await store.addPayment(
        bolt11Mint("new-q", "2026-03-03T00:00:00.000Z", "paid", "ISSUED")
      );

      await store.deleteOldPaidPayments(1);

      expect(
        (await cashuDb.paymentHistory.toArray()).map((p) => p.quote)
      ).toEqual(["new-q"]);
      expect((await cashuDb.mintQuotes.toArray()).map((q) => q.quote)).toEqual([
        "new-q",
      ]);
      expect(await cashuDb.meltQuotes.count()).toBe(0);
      expect(store.mintQuotes.map((q) => q.quote)).toEqual(["new-q"]);
      expect(store.meltQuotes).toHaveLength(0);
    });

    it("keeps a bolt12 quote that a surviving payment still references", async () => {
      const store = usePaymentHistoryStore();
      await store.addPayment({
        quote: "offer-q",
        amount: 100,
        request: "lno1offer",
        memo: "",
        date: "2026-03-01T00:00:00.000Z",
        status: "paid",
        mint,
        unit: "sat",
        type: PaymentMethod.Bolt12,
        mintQuote: {
          quote: "offer-q",
          request: "lno1offer",
          unit: "sat",
          amount: null,
          amount_paid: 150,
          amount_issued: 150,
        },
      });
      await store.addPayment({
        id: "subpayment:1",
        quote: "offer-q",
        parentQuote: "offer-q",
        amount: 50,
        request: "lno1offer",
        memo: "",
        date: "2026-03-02T00:00:00.000Z",
        status: "paid",
        mint,
        unit: "sat",
        type: PaymentMethod.Bolt12Subpayment,
      });

      await store.deleteOldPaidPayments(1);

      expect((await cashuDb.paymentHistory.toArray()).map((p) => p.id)).toEqual(
        ["subpayment:1"]
      );
      expect(await cashuDb.mintQuotes.get([mint, "offer-q"])).toBeDefined();
    });

    it("leaves pending, unpaid, queued and reserved quotes untouched", async () => {
      const store = usePaymentHistoryStore();
      await store.addPayment(
        bolt11Mint("old-q", "2026-03-01T00:00:00.000Z", "paid", "ISSUED")
      );
      await store.addPayment(
        bolt11Mint("pending-q", "2026-03-02T00:00:00.000Z", "pending", "UNPAID")
      );
      await store.addPayment(
        bolt11Mint("new-q", "2026-03-03T00:00:00.000Z", "paid", "ISSUED")
      );
      // Orphaned quote rows that must survive the sweep.
      await cashuDb.mintQuotes.bulkPut([
        {
          mint,
          quote: "orphan-paid-q",
          method: PaymentMethod.Bolt11,
          request: "x",
          unit: "sat",
          state: "PAID",
        },
        {
          mint,
          quote: "orphan-queued-q",
          method: PaymentMethod.Bolt11,
          request: "x",
          unit: "sat",
          state: "ISSUED",
        },
        {
          mint,
          quote: "orphan-issued-q",
          method: PaymentMethod.Bolt11,
          request: "x",
          unit: "sat",
          state: "ISSUED",
        },
      ]);
      await cashuDb.meltQuotes.bulkPut([
        {
          mint,
          quote: "orphan-pending-melt-q",
          method: PaymentMethod.Bolt11,
          state: "PENDING",
        },
        {
          mint,
          quote: "orphan-reserved-melt-q",
          method: PaymentMethod.Bolt11,
          state: "PAID",
        },
      ]);
      await cashuDb.proofs.put({
        secret: "s",
        id: "keyset",
        C: "c",
        amount: 1,
        reserved: true,
        quote: "orphan-reserved-melt-q",
      } as any);

      await store.deleteOldPaidPayments(1, ["orphan-queued-q"]);

      expect(
        (await cashuDb.paymentHistory.toArray()).map((p) => p.quote).sort()
      ).toEqual(["new-q", "pending-q"]);
      expect(
        (await cashuDb.mintQuotes.toArray()).map((q) => q.quote).sort()
      ).toEqual(["new-q", "orphan-paid-q", "orphan-queued-q", "pending-q"]);
      expect(
        (await cashuDb.meltQuotes.toArray()).map((q) => q.quote).sort()
      ).toEqual(["orphan-pending-melt-q", "orphan-reserved-melt-q"]);
    });

    function bolt11Melt(quote: string, state = "UNPAID") {
      return {
        quote,
        amount: -105,
        request: `lnbc-${quote}`,
        memo: "Outgoing invoice",
        date: "2026-03-01T00:00:00.000Z",
        status: "pending",
        mint,
        unit: "sat",
        type: PaymentMethod.Bolt11,
        meltQuote: { quote, amount: 101, fee_reserve: 4, state },
      };
    }

    it("removePaymentByQuote deletes the removed payment's quote row", async () => {
      const store = usePaymentHistoryStore();
      await store.addPayment(bolt11Melt("failed-melt-q"));
      await store.addPayment(bolt11Melt("other-melt-q", "PENDING"));
      await store.addPayment(
        bolt11Mint("mint-q", "2026-03-01T00:00:00.000Z", "pending", "UNPAID")
      );

      expect(await store.removePaymentByQuote("failed-melt-q")).toBe(true);
      expect(await store.removePaymentByQuote("mint-q")).toBe(true);

      expect(
        (await cashuDb.paymentHistory.toArray()).map((p) => p.quote)
      ).toEqual(["other-melt-q"]);
      expect((await cashuDb.meltQuotes.toArray()).map((q) => q.quote)).toEqual([
        "other-melt-q",
      ]);
      expect(await cashuDb.mintQuotes.count()).toBe(0);
      expect(store.meltQuotes.map((q) => q.quote)).toEqual(["other-melt-q"]);
      expect(store.mintQuotes).toHaveLength(0);
      expect(await store.removePaymentByQuote("unknown-q")).toBe(false);
    });

    it("removePaymentByQuote keeps a quote another payment references", async () => {
      const store = usePaymentHistoryStore();
      await store.addPayment(bolt11Melt("shared-melt-q"));
      const [payment] = await cashuDb.paymentHistory.toArray();
      await cashuDb.paymentHistory.put({
        ...payment,
        id: "melt:child",
        quote: "child-melt-q",
        parentQuote: "shared-melt-q",
      });

      await store.removePaymentByQuote("shared-melt-q");

      expect((await cashuDb.paymentHistory.toArray()).map((p) => p.id)).toEqual(
        ["melt:child"]
      );
      expect(
        await cashuDb.meltQuotes.get([mint, "shared-melt-q"])
      ).toBeDefined();
    });

    it("an update that overlaps removePaymentByQuote does not recreate the quote", async () => {
      const store = usePaymentHistoryStore();
      await store.addPayment(bolt11Melt("racing-melt-q"));

      // A status check starts its update, then the failed-melt cleanup runs
      // before the update writes.
      const update = store.updatePayment("racing-melt-q", {
        meltQuote: { quote: "racing-melt-q", amount: 101, state: "PENDING" },
      });
      await store.removePaymentByQuote("racing-melt-q");
      await update;

      expect(await cashuDb.paymentHistory.count()).toBe(0);
      expect(await cashuDb.meltQuotes.count()).toBe(0);
    });

    it("removePaymentByQuote keeps a quote with a reserved proof", async () => {
      const store = usePaymentHistoryStore();
      await store.addPayment(bolt11Melt("reserved-melt-q"));
      await cashuDb.proofs.put({
        secret: "s",
        id: "keyset",
        C: "c",
        amount: 105,
        reserved: true,
        quote: "reserved-melt-q",
      } as any);

      await store.removePaymentByQuote("reserved-melt-q");

      expect(await cashuDb.paymentHistory.count()).toBe(0);
      expect(
        await cashuDb.meltQuotes.get([mint, "reserved-melt-q"])
      ).toBeDefined();
    });

    it("sweeps orphaned unpaid melt quotes left by failed sends", async () => {
      const store = usePaymentHistoryStore();
      await store.addPayment(bolt11Melt("in-flight-melt-q"));
      await cashuDb.meltQuotes.bulkPut([
        {
          mint,
          quote: "failed-melt-q",
          method: PaymentMethod.Bolt11,
          state: "UNPAID",
        },
        {
          mint,
          quote: "queued-melt-q",
          method: PaymentMethod.Bolt11,
          state: "UNPAID",
        },
        {
          mint,
          quote: "reserved-melt-q",
          method: PaymentMethod.Bolt11,
          state: "UNPAID",
        },
      ]);
      await cashuDb.proofs.put({
        secret: "s",
        id: "keyset",
        C: "c",
        amount: 1,
        reserved: true,
        quote: "reserved-melt-q",
      } as any);

      await store.deleteOldPaidPayments(200, ["queued-melt-q"]);

      expect(
        (await cashuDb.meltQuotes.toArray()).map((q) => q.quote).sort()
      ).toEqual(["in-flight-melt-q", "queued-melt-q", "reserved-melt-q"]);
    });

    it("sweeps settled orphans even when no payment needs pruning", async () => {
      const store = usePaymentHistoryStore();
      await store.addPayment(
        bolt11Mint("kept-q", "2026-03-01T00:00:00.000Z", "paid", "PAID")
      );
      await cashuDb.mintQuotes.bulkPut([
        {
          mint,
          quote: "issued-q",
          method: PaymentMethod.Bolt11,
          request: "x",
          unit: "sat",
          state: "ISSUED",
        },
        {
          mint,
          quote: "offer-done-q",
          method: PaymentMethod.Bolt12,
          request: "x",
          unit: "sat",
          amount_paid: 50,
          amount_issued: 50,
        },
        {
          mint,
          quote: "offer-unclaimed-q",
          method: PaymentMethod.Bolt12,
          request: "x",
          unit: "sat",
          amount_paid: 80,
          amount_issued: 50,
        },
        {
          mint,
          quote: "onchain-unclaimed-q",
          method: PaymentMethod.Onchain,
          request: "x",
          unit: "sat",
          amount_paid: 1000,
          amount_issued: 0,
        },
        {
          mint,
          quote: "unknown-method-q",
          method: "unknown" as any,
          request: "x",
          unit: "sat",
        },
      ]);

      await store.deleteOldPaidPayments(200);

      expect(await cashuDb.paymentHistory.count()).toBe(1);
      expect(
        (await cashuDb.mintQuotes.toArray()).map((q) => q.quote).sort()
      ).toEqual([
        "kept-q",
        "offer-unclaimed-q",
        "onchain-unclaimed-q",
        "unknown-method-q",
      ]);
    });
  });
});
