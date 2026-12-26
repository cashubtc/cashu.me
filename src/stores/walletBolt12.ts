import { currentDateStr } from "src/js/utils";
import { useMintsStore, WalletProof } from "./mints";
import { useProofsStore } from "./proofs";
import { type MutexPriority, useUiStore } from "src/stores/ui";
import {
  Wallet,
  MintQuoteBolt12Response,
  createRandomSecretKey,
  getPubKeyFromPrivKey,
} from "@cashu/cashu-ts";
import { cashuAmountToNumber } from "src/js/cashu-amount";
import { bytesToHex } from "@noble/hashes/utils.js";
import { notifyApiError, notify, notifySuccess } from "src/js/notify";
import type { InvoiceHistory } from "./wallet";
import { mintOnPaidGeneric } from "./walletWebsocket";
import { PaymentMethod } from "src/stores/walletTypes";
import { usePriceStore } from "./price";
import { type AppMeltQuote, normalizeMeltQuote } from "./walletMelt";
import { createSubpaymentHistoryQuote } from "src/js/invoice-history";
import { sameQuote, type QuoteRef } from "src/js/quote-ref";
import { usePaymentHistoryStore } from "./paymentHistory";
import { useTransactionWorkerStore } from "src/stores/transactionWorker";

// BOLT12: reusable offers

type AppMintQuote = Omit<
  MintQuoteBolt12Response,
  "amount" | "amount_paid" | "amount_issued"
> & {
  amount: number | null;
  amount_paid: number;
  amount_issued: number;
};

function normalizeMintQuote(quote: MintQuoteBolt12Response): AppMintQuote {
  const { amount, amount_paid, amount_issued, ...rest } = quote;
  return {
    ...rest,
    amount: amount === null ? null : cashuAmountToNumber(amount),
    amount_paid: cashuAmountToNumber(amount_paid),
    amount_issued: cashuAmountToNumber(amount_issued),
  };
}

export async function requestMintBolt12(
  this: any,
  amount: number | undefined,
  mintWallet: Wallet,
  description?: string
) {
  try {
    // Generate new keypair (required for Bolt12 quotes in cashu-ts)
    const secretKey = createRandomSecretKey();
    const privkey = bytesToHex(secretKey);
    const pubkey = bytesToHex(getPubKeyFromPrivKey(secretKey));

    const data = await mintWallet.createMintQuoteBolt12(pubkey, {
      amount: amount || undefined,
      description,
    });

    const invoice: InvoiceHistory = {
      amount: amount || 0,
      request: data.request,
      quote: data.quote,
      memo: "",
      date: currentDateStr(),
      status: "pending",
      mint: mintWallet.mint.mintUrl,
      unit: mintWallet.unit,
      type: PaymentMethod.Bolt12,
      method: PaymentMethod.Bolt12,
      direction: "mint",
      mintQuote: normalizeMintQuote(data),
      privKey: privkey,
    };
    this.invoiceData = invoice;

    await this.addPaymentHistory({
      ...invoice,
      label: "Lightning Bolt12",
    });

    return data;
  } catch (error: any) {
    console.error(error);
    notifyApiError(
      error,
      this.t("wallet.notifications.could_not_request_mint")
    );
    throw error;
  }
}

export async function mintOnPaidBolt12(
  this: any,
  quote: QuoteRef,
  verbose = true,
  kickOffInvoiceChecker = true,
  hideInvoiceDetailsOnMint = true
) {
  return await mintOnPaidGeneric.call(this, quote, {
    type: PaymentMethod.Bolt12,
    verbose,
    kickOffInvoiceChecker,
    hideInvoiceDetailsOnMint,
  });
}

export async function checkOfferAndMintBolt12(
  this: any,
  ref: QuoteRef,
  verbose = true,
  hideInvoiceDetailsOnMint = true
) {
  const uIStore = useUiStore();
  const proofsStore = useProofsStore();
  const mintStore = useMintsStore();
  const invoice = this.invoiceHistory.find((i: InvoiceHistory) =>
    sameQuote(i, ref)
  );
  if (!invoice) throw new Error("offer not found");

  const mintWallet = await this.mintWallet(invoice.mint, invoice.unit);
  const mint = mintStore.mints.find((m: any) => m.url === invoice.mint);
  if (!mint) throw new Error("mint not found");

  const transactionWorkerStore = useTransactionWorkerStore();
  while (true) {
    await transactionWorkerStore.waitForMintQuoteRelease(
      invoice.mint,
      invoice.quote
    );
    await uIStore.lockMutex("background");
    if (
      !transactionWorkerStore.mintQuoteIsClaimed(invoice.mint, invoice.quote)
    ) {
      break;
    }
    uIStore.unlockMutex();
  }
  try {
    const updated = await mintWallet.checkMintQuoteBolt12(invoice.quote);

    const paid = cashuAmountToNumber(updated.amount_paid);
    const issued = cashuAmountToNumber(updated.amount_issued);
    const delta = paid - issued;
    // Nothing new to mint
    if (delta <= 0) {
      if (verbose) notify(this.t("wallet.notifications.invoice_still_pending"));
      throw new Error("no new funds to mint");
    }

    const proofs = await this.retryOnceOnRecoverableError(
      mintWallet.keysetId,
      async () =>
        mintWallet.ops
          .mintBolt12(delta, updated)
          .keyset(mintWallet.keysetId)
          .asDeterministic()
          .proofsWeHave(mintStore.mintUnitProofs(mint, invoice.unit))
          .privkey(invoice.privKey)
          .run(),
      verbose
    );
    await proofsStore.addProofs(proofs);

    // Get the melt quote again with the mint so we can persist the updated state
    const meltQuoteAfterMint = await mintWallet.checkMintQuoteBolt12(
      invoice.quote
    );
    const normalizedMintQuote = normalizeMintQuote(meltQuoteAfterMint);
    invoice.mintQuote = normalizedMintQuote;
    const paymentHistoryStore = usePaymentHistoryStore();
    await paymentHistoryStore.upsertMintQuote(
      normalizedMintQuote,
      PaymentMethod.Bolt12,
      invoice.mint
    );
    if (paymentHistoryStore.paymentHistory.some((p) => sameQuote(p, invoice))) {
      this.syncPaymentHistoryCache?.();
    }

    if (invoice.status === "paid") {
      // If already paid, this is a reusable offer sub-payment.
      // Create a NEW history entry for this specific payment event.
      await this.addPaymentHistory({
        ...invoice,
        id: createSubpaymentHistoryQuote(),
        amount: delta,
        quote: invoice.quote,
        parentQuote: invoice.quote,
        date: currentDateStr(),
        status: "paid",
        mintQuote: normalizedMintQuote,
        label: "Bolt12 Subpayment",
        type: PaymentMethod.Bolt12Subpayment,
      });
    } else {
      // First payment: update the original offer entry
      await this.setInvoicePaid(invoice, {
        amount: delta,
        mintQuote: normalizedMintQuote,
      });
    }

    if (hideInvoiceDetailsOnMint) {
      this.hideInvoiceDetailsAfterReceiveSuccess(invoice.quote);
    }

    useUiStore().vibrate();
    if (verbose) {
      notifySuccess(
        this.t("wallet.notifications.received_lightning", {
          amount: uIStore.formatCurrency(delta, invoice.unit),
        })
      );
    }
    return proofs;
  } catch (error: any) {
    if (verbose) {
      console.error(error);
    }
    if (verbose) notifyApiError(error);
    throw error;
  } finally {
    uIStore.unlockMutex();
  }
}

export async function meltQuoteInvoiceDataBolt12(this: any) {
  // choose active wallet with active mint and unit
  const mintWallet: Wallet = await this.activeWallet();
  if (this.payInvoiceData.blocking)
    throw new Error("already processing an melt quote.");
  this.payInvoiceData.blocking = true;
  this.payInvoiceData.meltQuote.error = "";
  this.payInvoiceData.meltQuote.response = {
    quote: "",
    amount: 0,
    fee_reserve: 0,
  };
  try {
    const mintStore = useMintsStore();
    const offer = this.payInvoiceData.invoice?.bolt12;
    if (!offer) throw new Error("no offer provided.");

    let amountMsat: number | undefined;
    if (this.payInvoiceData.invoice?.msat > 0) {
      // Fixed-amount offer: let mint read amount from offer (same as Bolt11).
      amountMsat = undefined;
    } else {
      const inputAmount = this.payInvoiceData.input.amount;
      if (!inputAmount || inputAmount <= 0) {
        throw new Error("no amount provided");
      }
      const unit = mintStore.activeUnit;
      if (unit === "msat") {
        amountMsat = inputAmount;
      } else if (unit === "sat") {
        amountMsat = inputAmount * 1000;
      } else {
        const price =
          usePriceStore().bitcoinPrices[unit] ?? usePriceStore().bitcoinPrice;
        if (!price) {
          throw new Error("no price data");
        }
        const satPrice = 1 / (price / 1e8);
        amountMsat = Math.floor(inputAmount * satPrice) * 1000;
      }
    }

    const data = await mintWallet.createMeltQuoteBolt12(offer, amountMsat);
    mintStore.assertMintError(data);
    const quote = normalizeMeltQuote(data);
    this.payInvoiceData.meltQuote.response = quote;
    return quote;
  } catch (error: any) {
    this.payInvoiceData.meltQuote.error = String(error?.message || error);
    console.error(error);
    notifyApiError(error);
    throw error;
  } finally {
    this.payInvoiceData.blocking = false;
  }
}

export async function meltInvoiceDataBolt12(
  this: any,
  silent?: boolean,
  mutexPriority: MutexPriority = "normal"
) {
  if (!this.payInvoiceData.invoice) throw new Error("no invoice provided.");
  const quote: AppMeltQuote = this.payInvoiceData.meltQuote.response;
  if (!quote) throw new Error("no quote found.");
  const mintStore = useMintsStore();
  const mintWallet = await this.mintWallet(
    mintStore.activeMintUrl,
    mintStore.activeUnit,
    true
  );
  return await this.meltBolt12(
    mintStore.activeProofs,
    quote,
    mintWallet,
    silent,
    mutexPriority
  );
}

export async function meltBolt12(
  this: any,
  proofs: WalletProof[],
  quote: AppMeltQuote,
  mintWallet: Wallet,
  silent?: boolean,
  mutexPriority: MutexPriority = "normal"
) {
  return this.meltGeneric(
    proofs,
    quote,
    mintWallet,
    silent,
    (id: string) => mintWallet.mint.checkMeltQuoteBolt12(id),
    PaymentMethod.Bolt12,
    undefined,
    false,
    mutexPriority
  );
}

export async function checkOutgoingInvoiceBolt12(
  this: any,
  quote: QuoteRef,
  verbose = true
) {
  return this.checkOutgoingInvoiceGeneric(
    quote,
    verbose,
    (wallet: Wallet, quoteId: string) =>
      wallet.mint.checkMeltQuoteBolt12(quoteId)
  );
}
