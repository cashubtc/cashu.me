import { defineStore } from "pinia";
import Dexie, { Table } from "dexie";
import { useLocalStorage } from "@vueuse/core";
import type { WalletProof } from "./mints";
import {
  cashuAmountToNumber,
  normalizeCashuQuoteAmounts,
} from "src/js/cashu-amount";

// export interface Proof {
//   id: string
//   C: string
//   amount: number
//   reserved: boolean
//   secret: string
//   quote?: string
// }

export class CashuDexie extends Dexie {
  proofs!: Table<WalletProof>;
  paymentHistory!: Table<any>;
  mintQuotes!: Table<any>;
  meltQuotes!: Table<any>;
  ecashHistory!: Table<any>;

  constructor(databaseName = "db") {
    super(databaseName);
    this.version(1).stores({
      proofs: "secret, id, C, amount, reserved, quote",
    });
    this.version(2).stores({
      proofs: "secret, id, C, amount, reserved, quote",
      paymentHistory:
        "id, direction, quote, parentQuote, method, status, mint, unit, date, paidDate, [direction+quote], [direction+status], [method+status]",
      mintQuotes: "quote, method, request, unit, state, expiry, pubkey",
      meltQuotes: "quote, method, request, unit, state, expiry",
    });
    this.version(3).stores({
      proofs: "secret, id, C, amount, reserved, quote",
      paymentHistory:
        "id, direction, quote, parentQuote, method, status, mint, unit, date, paidDate, [direction+quote], [direction+status], [method+status]",
      mintQuotes: "quote, method, request, unit, state, expiry, pubkey",
      meltQuotes: "quote, method, request, unit, state, expiry",
      ecashHistory:
        "id, status, token, mint, unit, date, paidDate, paymentRequestId, [status+date], [mint+unit]",
    });
    this.version(4)
      .stores({
        proofs: "secret, id, C, amount, reserved, quote",
        paymentHistory:
          "id, direction, quote, parentQuote, method, status, mint, unit, date, paidDate, [direction+quote], [direction+status], [method+status]",
        mintQuotes: "quote, method, request, unit, state, expiry, pubkey",
        meltQuotes: "quote, method, request, unit, state, expiry",
        ecashHistory:
          "id, status, token, mint, unit, date, paidDate, paymentRequestId, [status+date], [mint+unit]",
      })
      .upgrade(async (transaction) => {
        await transaction
          .table("proofs")
          .toCollection()
          .modify((proof) => {
            proof.amount = cashuAmountToNumber(proof.amount);
          });
        await transaction
          .table("mintQuotes")
          .toCollection()
          .modify((quote) => {
            Object.assign(quote, normalizeCashuQuoteAmounts(quote));
          });
        await transaction
          .table("meltQuotes")
          .toCollection()
          .modify((quote) => {
            Object.assign(quote, normalizeCashuQuoteAmounts(quote));
          });
      });
    // Quote ids are unique per mint only, so the mint becomes a part of the
    // primary key. IndexedDB cannot change the key of a table: version 5
    // moves the rows to a copy, version 6 back to a table with the old name.
    this.version(5)
      .stores({
        mintQuotes: null,
        meltQuotes: null,
        mintQuotesByMint: "[mint+quote]",
        meltQuotesByMint: "[mint+quote]",
      })
      .upgrade(async (transaction) => {
        const payments = await transaction.table("paymentHistory").toArray();
        for (const direction of ["mint", "melt"] as const) {
          const quotes = await transaction
            .table(`${direction}Quotes`)
            .toArray();
          await transaction
            .table(`${direction}QuotesByMint`)
            .bulkPut(addMintToQuotes(quotes, payments, direction));
        }
        const renamed = payments.filter((p) => addMintToPaymentId(p) !== p);
        const history = transaction.table("paymentHistory");
        await history.bulkDelete(renamed.map((p) => p.id));
        await history.bulkPut(renamed.map(addMintToPaymentId));
      });
    this.version(6)
      .stores({
        mintQuotes:
          "[mint+quote], quote, method, request, unit, state, expiry, pubkey",
        meltQuotes: "[mint+quote], quote, method, request, unit, state, expiry",
        mintQuotesByMint: null,
        meltQuotesByMint: null,
      })
      .upgrade(async (transaction) => {
        for (const name of ["mintQuotes", "meltQuotes"]) {
          await transaction
            .table(name)
            .bulkPut(await transaction.table(`${name}ByMint`).toArray());
        }
      });
  }
}

type PaymentKeys = {
  id: string;
  direction: "mint" | "melt";
  quote: string;
  mint?: string;
};

/**
 * Quote rows used to be stored without their mint. The payment that belongs
 * to a quote knows it; a quote without a payment gets an empty one.
 */
export function addMintToQuotes(
  quotes: any[],
  payments: PaymentKeys[],
  direction: "mint" | "melt"
): any[] {
  const mints = new Map(
    payments
      .filter((payment) => payment.direction === direction)
      .map((payment) => [payment.quote, payment.mint])
  );
  return quotes.map((quote) => ({
    ...quote,
    mint: quote.mint ?? mints.get(quote.quote) ?? "",
  }));
}

export function paymentId({ direction, mint, quote }: Omit<PaymentKeys, "id">) {
  return `${direction}:${mint ?? ""}:${quote}`;
}

/** Payment ids used to be made of the quote id alone. */
export function addMintToPaymentId<T extends PaymentKeys>(payment: T): T {
  return payment.id === `${payment.direction}:${payment.quote}`
    ? { ...payment, id: paymentId(payment) }
    : payment;
}

export const cashuDb = new CashuDexie();

export const useDexieStore = defineStore("dexie", {
  state: () => ({
    migratedToDexie: useLocalStorage<boolean>("cashu.dexie.migrated", false),
  }),
  getters: {},
  actions: {
    migrateToDexie: async function () {
      const { useProofsStore } = await import("./proofs");
      const proofsStore = useProofsStore();
      if (this.migratedToDexie) {
        return;
      }
      console.log("Migrating to Dexie");
      const proofs = localStorage.getItem("cashu.proofs");
      let parsedProofs: WalletProof[] = [];
      if (!proofs) {
        console.log("No cashu.proofs in localStorage to migrate");
        this.migratedToDexie = true;
        return;
      }
      parsedProofs = JSON.parse(proofs) as WalletProof[];
      if (!parsedProofs.length) {
        console.log("No proofs to migrate");
        this.migratedToDexie = true;
        return;
      }
      // start migration
      const { useStorageStore } = await import("./storage");
      await useStorageStore().exportWalletState();
      parsedProofs.forEach((proof) => {
        cashuDb.proofs.add(proof);
      });
      console.log(
        `Migrated ${cashuDb.proofs.count()} proofs. Before: ${
          parsedProofs.length
        } proofs, After: ${(await proofsStore.getProofs()).length} proofs`
      );
      console.log(
        `Proofs sum before: ${proofsStore.sumProofs(
          parsedProofs
        )}, after: ${proofsStore.sumProofs(await proofsStore.getProofs())}`
      );
      this.migratedToDexie = true;
      // remove proofs from localstorage
      localStorage.removeItem("cashu.proofs");
    },
    deleteAllTables: async function () {
      await Promise.all([
        cashuDb.proofs.clear(),
        cashuDb.paymentHistory.clear(),
        cashuDb.mintQuotes.clear(),
        cashuDb.meltQuotes.clear(),
        cashuDb.ecashHistory.clear(),
      ]);
    },
  },
});
