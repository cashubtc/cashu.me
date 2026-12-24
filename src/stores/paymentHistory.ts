import { defineStore } from "pinia";
import { liveQuery } from "dexie";
import { MeltQuoteState, MintQuoteState } from "@cashu/cashu-ts";
import { cashuDb, paymentId } from "./dexie";
import { PaymentMethod } from "src/stores/walletTypes";
import { currentDateStr } from "src/js/utils";
import { sameQuote, toQuoteRef, type QuoteRef } from "src/js/quote-ref";
import {
  cashuAmountOrZero,
  normalizeCashuQuoteAmounts,
} from "src/js/cashu-amount";

export type PaymentDirection = "mint" | "melt";
export type PaymentStatus = "pending" | "paid";
export type QuoteMethod =
  | PaymentMethod.Bolt11
  | PaymentMethod.Bolt12
  | PaymentMethod.Onchain;

export type MintQuoteRow = {
  mint: string;
  quote: string;
  method: QuoteMethod;
  request: string;
  unit: string;
  pubkey?: string;
  amount?: number | null;
  state?: string;
  expiry?: number | null;
  amount_paid?: number;
  amount_issued?: number;
  [key: string]: any;
};

export type MeltQuoteRow = {
  mint: string;
  quote: string;
  method: QuoteMethod;
  request?: string;
  unit?: string;
  amount?: number;
  state?: string;
  expiry?: number;
  change?: any[];
  fee_reserve?: number;
  payment_preimage?: string | null;
  fee_options?: Array<{
    fee_index: number;
    fee_reserve: number;
    estimated_blocks: number;
  }>;
  selected_fee_index?: number | null;
  outpoint?: string | null;
  fee_paid?: number;
  [key: string]: any;
};

export type PaymentHistoryRow = {
  id: string;
  direction: PaymentDirection;
  quote: string;
  parentQuote?: string;
  method: QuoteMethod;
  paymentType?: PaymentMethod;
  amount: number;
  request: string;
  memo: string;
  date: string;
  status: PaymentStatus;
  mint: string;
  unit: string;
  label?: string;
  privKey?: string;
  paidDate?: string;
  meltChangeOutputData?: any[];
  meltOutputData?: any[];
  network?: string;
  requestedAmount?: number;
  [key: string]: any;
};

export type LegacyInvoiceHistory = {
  amount: number;
  request: string;
  quote: string;
  memo: string;
  date: string;
  status: PaymentStatus;
  mint: string;
  unit: string;
  type?: PaymentMethod;
  method?: PaymentMethod;
  direction?: PaymentDirection;
  mintQuote?: any;
  meltQuote?: any;
  label?: string;
  privKey?: string;
  paidDate?: string;
  meltChangeOutputData?: any[];
  meltOutputData?: any[];
  network?: string;
  requestedAmount?: number;
  parentQuote?: string;
  id?: string;
  [key: string]: any;
};

type BuiltRows = {
  payment: PaymentHistoryRow;
  mintQuote?: MintQuoteRow;
  meltQuote?: MeltQuoteRow;
};

function normalizeMethod(method?: string | PaymentMethod): QuoteMethod {
  if (
    method === PaymentMethod.Onchain ||
    method === PaymentMethod.OnchainSubpayment
  ) {
    return PaymentMethod.Onchain;
  }
  if (
    method === PaymentMethod.Bolt12 ||
    method === PaymentMethod.Bolt12Subpayment
  ) {
    return PaymentMethod.Bolt12;
  }
  return PaymentMethod.Bolt11;
}

function inferMethod(
  invoice: LegacyInvoiceHistory,
  direction: PaymentDirection
) {
  const existing = invoice.method || invoice.type || invoice.protocol;
  if (existing) return normalizeMethod(existing);
  const quote = direction === "mint" ? invoice.mintQuote : invoice.meltQuote;
  if (quote?.fee_options || invoice.network) return PaymentMethod.Onchain;
  if (
    quote &&
    ("amount_paid" in quote || "amount_issued" in quote) &&
    String(quote.request || invoice.request || "").startsWith("bc")
  ) {
    return PaymentMethod.Onchain;
  }
  if (
    quote &&
    ("amount_paid" in quote || "amount_issued" in quote) &&
    !("state" in quote)
  ) {
    return PaymentMethod.Bolt12;
  }
  if (String(invoice.request || quote?.request || "").startsWith("lno")) {
    return PaymentMethod.Bolt12;
  }
  return PaymentMethod.Bolt11;
}

function inferPaymentType(
  invoice: LegacyInvoiceHistory,
  method: QuoteMethod
): PaymentMethod {
  return (invoice.type || invoice.method || method) as PaymentMethod;
}

function inferDirection(invoice: LegacyInvoiceHistory): PaymentDirection {
  if (invoice.direction === "mint" || invoice.direction === "melt") {
    return invoice.direction;
  }
  return invoice.amount < 0 || Boolean(invoice.meltQuote) ? "melt" : "mint";
}

function quoteIdForInvoice(
  invoice: LegacyInvoiceHistory,
  direction: PaymentDirection
): string {
  if (
    (invoice.quote?.startsWith("subpayment:") ||
      invoice.type === PaymentMethod.Bolt12Subpayment ||
      invoice.type === PaymentMethod.OnchainSubpayment) &&
    invoice.parentQuote
  ) {
    return invoice.parentQuote;
  }
  const embeddedQuote =
    direction === "mint" ? invoice.mintQuote?.quote : invoice.meltQuote?.quote;
  if (embeddedQuote) return embeddedQuote;
  return invoice.parentQuote || invoice.quote;
}

function paymentIdForInvoice(
  invoice: LegacyInvoiceHistory,
  direction: PaymentDirection,
  quoteId: string
): string {
  if (invoice.id) return invoice.id;
  if (invoice.quote?.startsWith("subpayment:")) return invoice.quote;
  return paymentId({ direction, mint: invoice.mint, quote: quoteId });
}

function compactRecord<T extends Record<string, any>>(record: T): T {
  const result: Record<string, any> = {};
  for (const [key, value] of Object.entries(record)) {
    if (value !== undefined) result[key] = value;
  }
  return result as T;
}

export function buildPaymentRowsFromLegacyInvoice(
  invoice: LegacyInvoiceHistory
): BuiltRows {
  const direction = inferDirection(invoice);
  const method = inferMethod(invoice, direction);
  const quoteId = quoteIdForInvoice(invoice, direction);
  const paymentType = inferPaymentType(invoice, method);
  const isSubpayment =
    invoice.quote?.startsWith("subpayment:") ||
    paymentType === PaymentMethod.Bolt12Subpayment ||
    paymentType === PaymentMethod.OnchainSubpayment;
  const payment: PaymentHistoryRow = compactRecord({
    id: paymentIdForInvoice(invoice, direction, quoteId),
    direction,
    quote: quoteId,
    parentQuote: isSubpayment ? invoice.parentQuote || quoteId : undefined,
    method,
    paymentType,
    amount: Number(invoice.amount || 0),
    request:
      invoice.request ||
      invoice.mintQuote?.request ||
      invoice.meltQuote?.request ||
      "",
    memo: invoice.memo || "",
    date: invoice.date,
    status: invoice.status || "pending",
    mint: invoice.mint,
    unit: invoice.unit,
    label: invoice.label,
    privKey: invoice.privKey,
    paidDate: invoice.paidDate,
    meltChangeOutputData: invoice.meltChangeOutputData,
    meltOutputData: invoice.meltOutputData,
    network: invoice.network,
    requestedAmount: invoice.requestedAmount,
  });

  if (direction === "mint" && invoice.mintQuote) {
    const mintQuote = normalizeMintQuote(
      invoice.mintQuote,
      method,
      invoice.mint
    );
    return { payment, mintQuote };
  }
  if (direction === "melt" && invoice.meltQuote) {
    const meltQuote = normalizeMeltQuote(
      invoice.meltQuote,
      method,
      invoice.mint
    );
    return { payment, meltQuote };
  }
  return { payment };
}

export function normalizeMintQuote(
  quote: Record<string, any>,
  method: QuoteMethod,
  mint: string
): MintQuoteRow {
  return compactRecord({
    ...normalizeCashuQuoteAmounts(quote),
    mint: mint ?? "",
    quote: quote.quote,
    method,
  }) as MintQuoteRow;
}

export function normalizeMeltQuote(
  quote: Record<string, any>,
  method: QuoteMethod,
  mint: string
): MeltQuoteRow {
  return compactRecord({
    ...normalizeCashuQuoteAmounts(quote),
    mint: mint ?? "",
    quote: quote.quote,
    method,
  }) as MeltQuoteRow;
}

// Bolt11 mint quotes are done once issued, or once the wallet marked their
// payment paid (it does not always persist the ISSUED state). Reusable
// bolt12/onchain quotes carry no state; they are done when nothing paid is
// left to claim. Anything else, or a malformed amount, is kept.
function isFinalMintQuote(quote: MintQuoteRow, settled: boolean): boolean {
  if (quote.method === PaymentMethod.Bolt11) {
    return settled || quote.state === MintQuoteState.ISSUED;
  }
  if (
    quote.method !== PaymentMethod.Bolt12 &&
    quote.method !== PaymentMethod.Onchain
  ) {
    return false;
  }
  try {
    return (
      cashuAmountOrZero(quote.amount_issued) >=
      cashuAmountOrZero(quote.amount_paid)
    );
  } catch {
    return false;
  }
}

function quoteKey({ mint, quote }: { mint?: string; quote: string }) {
  return JSON.stringify([mint ?? "", quote]);
}

function sortPayments(payments: PaymentHistoryRow[]) {
  return payments.slice().sort((a, b) => {
    const aTime = new Date(a.date).getTime();
    const bTime = new Date(b.date).getTime();
    if (aTime !== bTime) return aTime - bTime;
    return a.id.localeCompare(b.id);
  });
}

function buildLegacyInvoice(
  payment: PaymentHistoryRow,
  quote?: MintQuoteRow | MeltQuoteRow
): LegacyInvoiceHistory {
  const legacy: LegacyInvoiceHistory = compactRecord({
    ...payment,
    quote: payment.quote,
    request: payment.request || quote?.request || "",
    unit: payment.unit || quote?.unit || "",
    type: payment.paymentType || payment.method,
    parentQuote: payment.parentQuote,
  });
  delete (legacy as any).direction;
  delete (legacy as any).method;
  delete (legacy as any).paymentType;
  if (payment.direction === "mint" && quote) {
    legacy.mintQuote = quote;
  }
  if (payment.direction === "melt" && quote) {
    legacy.meltQuote = quote;
  }
  return legacy;
}

export const usePaymentHistoryStore = defineStore("paymentHistory", {
  state: () => ({
    paymentHistory: [] as PaymentHistoryRow[],
    mintQuotes: [] as MintQuoteRow[],
    meltQuotes: [] as MeltQuoteRow[],
    invoiceHistory: [] as LegacyInvoiceHistory[],
    subscription: null as any,
  }),
  actions: {
    async init() {
      if (!this.subscription) {
        this.subscription = liveQuery(async () => {
          const [payments, mintQuotes, meltQuotes] = await Promise.all([
            cashuDb.paymentHistory.toArray(),
            cashuDb.mintQuotes.toArray(),
            cashuDb.meltQuotes.toArray(),
          ]);
          return { payments, mintQuotes, meltQuotes };
        }).subscribe({
          next: ({ payments, mintQuotes, meltQuotes }) => {
            this.setCache(payments, mintQuotes, meltQuotes);
          },
          error: (error) => console.error(error),
        });
      }
      await this.refreshFromDexie();
    },
    setCache(
      payments: PaymentHistoryRow[],
      mintQuotes: MintQuoteRow[],
      meltQuotes: MeltQuoteRow[]
    ) {
      this.paymentHistory = sortPayments(payments);
      this.mintQuotes = mintQuotes;
      this.meltQuotes = meltQuotes;
      this.rebuildInvoiceHistory();
    },
    rebuildInvoiceHistory() {
      const mintQuotes = new Map(this.mintQuotes.map((q) => [quoteKey(q), q]));
      const meltQuotes = new Map(this.meltQuotes.map((q) => [quoteKey(q), q]));
      this.invoiceHistory = this.paymentHistory.map((payment) =>
        buildLegacyInvoice(
          payment,
          payment.direction === "mint"
            ? mintQuotes.get(quoteKey(payment))
            : meltQuotes.get(quoteKey(payment))
        )
      );
    },
    async refreshFromDexie() {
      const [payments, mintQuotes, meltQuotes] = await Promise.all([
        cashuDb.paymentHistory.toArray(),
        cashuDb.mintQuotes.toArray(),
        cashuDb.meltQuotes.toArray(),
      ]);
      this.setCache(payments, mintQuotes, meltQuotes);
    },
    setInvoiceHistoryForTests(invoices: LegacyInvoiceHistory[]) {
      const rows = invoices.map((invoice) =>
        buildPaymentRowsFromLegacyInvoice(invoice)
      );
      this.setCache(
        rows.map((row) => row.payment),
        rows.flatMap((row) => (row.mintQuote ? [row.mintQuote] : [])),
        rows.flatMap((row) => (row.meltQuote ? [row.meltQuote] : []))
      );
    },
    async addPayment(invoice: LegacyInvoiceHistory) {
      const { payment, mintQuote, meltQuote } =
        buildPaymentRowsFromLegacyInvoice(invoice);
      await cashuDb.transaction(
        "rw",
        cashuDb.paymentHistory,
        cashuDb.mintQuotes,
        cashuDb.meltQuotes,
        async () => {
          if (mintQuote) await cashuDb.mintQuotes.put(mintQuote);
          if (meltQuote) await cashuDb.meltQuotes.put(meltQuote);
          await cashuDb.paymentHistory.put(payment);
        }
      );
      await this.refreshFromDexie();
      return payment;
    },
    /** The payments of a quote, for use inside a transaction. */
    async storedPayments(ref: QuoteRef): Promise<PaymentHistoryRow[]> {
      const payments = await cashuDb.paymentHistory
        .where("quote")
        .equals(toQuoteRef(ref).quote)
        .toArray();
      return payments.filter((payment) => sameQuote(payment, ref));
    },
    async updatePayment(
      ref: QuoteRef,
      updates: Partial<PaymentHistoryRow> & {
        mintQuote?: Record<string, any>;
        meltQuote?: Record<string, any>;
      }
    ) {
      // Read inside the transaction so an update that overlaps
      // removePaymentByQuote cannot write back a quote row it just deleted.
      const updated = await cashuDb.transaction(
        "rw",
        cashuDb.paymentHistory,
        cashuDb.mintQuotes,
        cashuDb.meltQuotes,
        async () => {
          const payments = await this.storedPayments(ref);
          if (payments.length === 0) return false;
          for (const payment of payments) {
            const { mintQuote, meltQuote, ...paymentUpdates } = updates;
            await cashuDb.paymentHistory.update(payment.id, paymentUpdates);
            if (mintQuote) {
              await cashuDb.mintQuotes.put(
                normalizeMintQuote(mintQuote, payment.method, payment.mint)
              );
            }
            if (meltQuote) {
              await cashuDb.meltQuotes.put(
                normalizeMeltQuote(meltQuote, payment.method, payment.mint)
              );
            }
          }
          return true;
        }
      );
      if (updated) await this.refreshFromDexie();
      return updated;
    },
    /**
     * Delete the payment rows of a quote and the quote row they referenced,
     * unless another payment or a stored proof still references that quote.
     */
    async removePaymentByQuote(ref: QuoteRef) {
      const { quote } = toQuoteRef(ref);
      const removed = await cashuDb.transaction(
        "rw",
        [
          cashuDb.paymentHistory,
          cashuDb.mintQuotes,
          cashuDb.meltQuotes,
          cashuDb.proofs,
        ],
        async () => {
          const rows = await this.storedPayments(ref);
          if (rows.length === 0) return false;
          await cashuDb.paymentHistory.bulkDelete(rows.map((row) => row.id));
          // Every row with this `quote` is gone, so only a `parentQuote`
          // reference can remain.
          const children = await cashuDb.paymentHistory
            .where("parentQuote")
            .equals(quote)
            .toArray();
          if ((await cashuDb.proofs.where("quote").equals(quote).count()) > 0) {
            return true;
          }
          for (const row of rows) {
            if (children.some((child) => child.mint === row.mint)) continue;
            const table =
              row.direction === "mint"
                ? cashuDb.mintQuotes
                : cashuDb.meltQuotes;
            await table.delete([row.mint ?? "", quote]);
          }
          return true;
        }
      );
      if (removed) await this.refreshFromDexie();
      return removed;
    },
    async setPaymentPaid(
      ref: QuoteRef,
      updates?: { amount?: number; mintQuote?: any; meltQuote?: any }
    ) {
      const rows = await this.storedPayments(ref);
      const row = rows.find((payment) => !payment.parentQuote) || rows[0];
      if (!row) return;
      const paidDate = currentDateStr();
      await cashuDb.transaction(
        "rw",
        cashuDb.paymentHistory,
        cashuDb.mintQuotes,
        cashuDb.meltQuotes,
        async () => {
          await cashuDb.paymentHistory.update(
            row.id,
            compactRecord({
              status: "paid",
              paidDate,
              amount: updates?.amount,
            })
          );
          if (updates?.mintQuote) {
            await cashuDb.mintQuotes.put(
              normalizeMintQuote(updates.mintQuote, row.method, row.mint)
            );
          }
          if (updates?.meltQuote) {
            await cashuDb.meltQuotes.put(
              normalizeMeltQuote(updates.meltQuote, row.method, row.mint)
            );
          }
        }
      );
      await this.refreshFromDexie();
      return paidDate;
    },
    async upsertMintQuote(
      quote: Record<string, any>,
      method: QuoteMethod,
      mint: string
    ) {
      await cashuDb.mintQuotes.put(normalizeMintQuote(quote, method, mint));
      await this.refreshFromDexie();
    },
    async upsertMeltQuote(
      quote: Record<string, any>,
      method: QuoteMethod,
      mint: string
    ) {
      await cashuDb.meltQuotes.put(normalizeMeltQuote(quote, method, mint));
      await this.refreshFromDexie();
    },
    findPaymentByQuote(ref: QuoteRef) {
      return this.invoiceHistory.find((payment) => sameQuote(payment, ref));
    },
    /**
     * Delete the oldest paid payments beyond `maxHistory`, then delete quote
     * rows that no payment or proof references any more. A quote row is kept
     * while it is in `keepQuotes` (e.g. still queued in the transaction
     * worker) or not yet in a final state. A quote whose payments were all
     * pruned as paid counts as settled. An orphaned UNPAID melt quote is a
     * failed send: its payment row was removed and its proofs unreserved.
     */
    async deleteOldPaidPayments(
      maxHistory = 200,
      keepQuotes: Iterable<string> = []
    ) {
      const queued = new Set(keepQuotes);
      await cashuDb.transaction(
        "rw",
        [
          cashuDb.paymentHistory,
          cashuDb.mintQuotes,
          cashuDb.meltQuotes,
          cashuDb.proofs,
        ],
        async () => {
          const payments = await cashuDb.paymentHistory.toArray();
          const paid = sortPayments(
            payments.filter((payment) => payment.status === "paid")
          );
          const deleteRows = paid.slice(
            0,
            Math.max(0, paid.length - maxHistory)
          );
          const deleteIds = new Set(deleteRows.map((row) => row.id));
          await cashuDb.paymentHistory.bulkDelete([...deleteIds]);
          const settled = new Set<string>();
          const keep = new Set<string>();
          for (const payment of payments) {
            const target = deleteIds.has(payment.id) ? settled : keep;
            target.add(quoteKey(payment));
            if (payment.parentQuote) {
              target.add(
                quoteKey({ mint: payment.mint, quote: payment.parentQuote })
              );
            }
          }
          const isOrphan = (quote: MintQuoteRow | MeltQuoteRow) =>
            !keep.has(quoteKey(quote)) && !queued.has(quote.quote);
          const mintQuotes = (await cashuDb.mintQuotes.toArray()).filter(
            (quote) =>
              isOrphan(quote) &&
              isFinalMintQuote(quote, settled.has(quoteKey(quote)))
          );
          const meltQuotes = (await cashuDb.meltQuotes.toArray()).filter(
            (quote) =>
              isOrphan(quote) &&
              (settled.has(quoteKey(quote)) ||
                quote.state === MeltQuoteState.PAID ||
                quote.state === MeltQuoteState.UNPAID)
          );
          const candidates = [...mintQuotes, ...meltQuotes].map(
            (quote) => quote.quote
          );
          if (candidates.length === 0) return;
          const reservedFor = new Set(
            (
              await cashuDb.proofs.where("quote").anyOf(candidates).toArray()
            ).map((proof) => proof.quote)
          );
          await cashuDb.mintQuotes.bulkDelete(
            mintQuotes
              .filter(({ quote }) => !reservedFor.has(quote))
              .map(({ mint, quote }) => [mint, quote])
          );
          await cashuDb.meltQuotes.bulkDelete(
            meltQuotes
              .filter(({ quote }) => !reservedFor.has(quote))
              .map(({ mint, quote }) => [mint, quote])
          );
        }
      );
      await this.refreshFromDexie();
    },
    async migrateLegacyInvoiceHistoryFromLocalStorage() {
      const raw = localStorage.getItem("cashu.invoiceHistory");
      if (!raw) {
        await this.refreshFromDexie();
        return;
      }
      const invoices = JSON.parse(raw) as LegacyInvoiceHistory[];
      const builtRows = invoices.map((invoice) =>
        buildPaymentRowsFromLegacyInvoice(invoice)
      );

      await cashuDb.transaction(
        "rw",
        cashuDb.paymentHistory,
        cashuDb.mintQuotes,
        cashuDb.meltQuotes,
        async () => {
          for (const row of builtRows) {
            if (row.mintQuote) await cashuDb.mintQuotes.put(row.mintQuote);
            if (row.meltQuote) await cashuDb.meltQuotes.put(row.meltQuote);
            await cashuDb.paymentHistory.put(row.payment);
          }
        }
      );
      localStorage.removeItem("cashu.invoiceHistory");
      await this.refreshFromDexie();
    },
  },
});
