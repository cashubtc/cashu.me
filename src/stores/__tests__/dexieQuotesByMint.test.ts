import "fake-indexeddb/auto";
import Dexie from "dexie";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { useWalletStore } from "src/stores/wallet";
import { CashuDexie, cashuDb } from "src/stores/dexie";
import { usePaymentHistoryStore } from "src/stores/paymentHistory";
import { stringifyBackupTable, useStorageStore } from "src/stores/storage";

vi.mock("src/js/notify", () => ({
  notifyError: vi.fn(),
  notifySuccess: vi.fn(),
}));

const PAYMENTS =
  "id, direction, quote, parentQuote, method, status, mint, unit, date, paidDate, [direction+quote], [direction+status], [method+status]";

const payment = (id: string, rest: Record<string, any>) => ({
  id,
  method: "bolt11",
  status: "pending",
  mint: "https://a.example",
  unit: "sat",
  amount: 21,
  date: "2026-01-01",
  ...rest,
});

const old = {
  paymentHistory: [
    payment("mint:q1", { direction: "mint", quote: "q1", privKey: "k1" }),
    payment("melt:q1", {
      direction: "melt",
      quote: "q1",
      mint: "https://b.example",
    }),
    payment("mint:offer", { direction: "mint", quote: "offer" }),
    payment("subpayment:1", {
      direction: "mint",
      quote: "offer",
      parentQuote: "offer",
    }),
  ],
  mintQuotes: [
    { quote: "q1", method: "bolt11", request: "lnbc1", state: "UNPAID" },
    { quote: "offer", method: "bolt12", request: "lno1" },
    { quote: "orphan", method: "bolt11", request: "lnbc2" },
  ],
  meltQuotes: [{ quote: "q1", method: "bolt11", state: "PENDING" }],
};

const ids = [
  "melt:https://b.example:q1",
  "mint:https://a.example:offer",
  "mint:https://a.example:q1",
  "subpayment:1",
];

describe("quotes stored without their mint", () => {
  beforeEach(async () => {
    localStorage.clear();
    await Promise.all(cashuDb.tables.map((table) => table.clear()));
  });

  it("are kept, with the mint of their payment, by the upgrade", async () => {
    const name = `cashu-quotes-${crypto.randomUUID()}`;
    const before = new Dexie(name);
    before.version(4).stores({
      proofs: "secret, id, C, amount, reserved, quote",
      paymentHistory: PAYMENTS,
      mintQuotes: "quote, method, request, unit, state, expiry, pubkey",
      meltQuotes: "quote, method, request, unit, state, expiry",
      ecashHistory:
        "id, status, token, mint, unit, date, paidDate, paymentRequestId, [status+date], [mint+unit]",
    });
    await before.open();
    for (const [table, rows] of Object.entries(old)) {
      await before.table(table).bulkPut(rows);
    }
    before.close();

    const db = new CashuDexie(name);
    await db.open();

    expect(await db.mintQuotes.orderBy("quote").toArray()).toEqual([
      { ...old.mintQuotes[1], mint: "https://a.example" },
      { ...old.mintQuotes[2], mint: "" },
      { ...old.mintQuotes[0], mint: "https://a.example" },
    ]);
    expect(await db.meltQuotes.toArray()).toEqual([
      { ...old.meltQuotes[0], mint: "https://b.example" },
    ]);
    const payments = await db.paymentHistory.orderBy("id").toArray();
    expect(payments.map((p) => p.id)).toEqual(ids);
    expect(payments[2].privKey).toBe("k1");
    expect(db.tables.map((table) => table.name).sort()).toEqual([
      "ecashHistory",
      "meltQuotes",
      "mintQuotes",
      "paymentHistory",
      "proofs",
    ]);
    db.close();
    await Dexie.delete(name);
  });

  it("are restored from an older backup", async () => {
    vi.stubGlobal("location", { reload: vi.fn() });
    useWalletStore();

    await useStorageStore().restoreFromBackup({
      // Whatever the order of the tables in the file.
      "cashu.dexie.db.mintQuotes": stringifyBackupTable(old.mintQuotes),
      "cashu.dexie.db.meltQuotes": stringifyBackupTable(old.meltQuotes),
      "cashu.dexie.db.paymentHistory": stringifyBackupTable(old.paymentHistory),
    });

    const history = usePaymentHistoryStore();
    await history.refreshFromDexie();
    expect(history.paymentHistory.map((p) => p.id).sort()).toEqual(ids);
    expect(
      history.invoiceHistory.map((i) => [i.id, i.mintQuote ?? i.meltQuote])
    ).toContainEqual([
      ids[2],
      { ...old.mintQuotes[0], mint: "https://a.example" },
    ]);
    vi.unstubAllGlobals();
  });
});
