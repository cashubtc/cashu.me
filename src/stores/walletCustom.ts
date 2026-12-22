import { currentDateStr } from "src/js/utils";
import { useMintsStore } from "./mints";
import { useProofsStore } from "./proofs";
import { useUiStore } from "src/stores/ui";
import {
  Wallet,
  createRandomSecretKey,
  getPubKeyFromPrivKey,
} from "@cashu/cashu-ts";
import { bytesToHex } from "@noble/hashes/utils.js";
import { notifyApiError, notify, notifySuccess } from "src/js/notify";
import type { InvoiceHistory } from "./wallet";
import { useTransactionWorkerStore } from "./transactionWorker";
import {
  basePaymentMethod,
  isCustomPaymentMethod,
  subpaymentMethod,
} from "src/stores/walletTypes";
import { paymentMethodDisplayName } from "src/js/mint-payment-methods";
import { normalizeMeltQuote } from "./walletMelt";
import { createSubpaymentHistoryQuote } from "src/js/invoice-history";
import { usePaymentHistoryStore } from "./paymentHistory";
import { normalizeCashuQuoteAmounts } from "src/js/cashu-amount";

function assertCustomMethod(method: unknown): string {
  const base = basePaymentMethod(String(method || ""));
  if (!isCustomPaymentMethod(base)) {
    throw new Error(`not a custom payment method: ${base}`);
  }
  return base;
}

async function persistMintQuote(
  walletStore: any,
  invoice: InvoiceHistory,
  quote: Record<string, any>,
  method: string
) {
  invoice.mintQuote = quote as any;
  const history = usePaymentHistoryStore();
  await history.upsertMintQuote(quote, method);
  if (history.paymentHistory.some((p) => p.quote === invoice.quote)) {
    walletStore.syncPaymentHistoryCache?.();
  }
  if (walletStore.invoiceData.quote === invoice.quote) {
    walletStore.invoiceData.mintQuote = quote;
  }
}

export async function requestMintCustom(
  this: any,
  method: string,
  amount: number,
  mintWallet: Wallet
) {
  try {
    assertCustomMethod(method);
    await mintWallet.loadMint();
    // Lock the quote when NUT-20 is supported; some backends require it.
    const secretKey = mintWallet.getMintInfo().isSupported(20).supported
      ? createRandomSecretKey()
      : undefined;
    const privkey = secretKey ? bytesToHex(secretKey) : undefined;
    const pubkey = secretKey
      ? bytesToHex(getPubKeyFromPrivKey(secretKey))
      : undefined;
    const data = await mintWallet.createMintQuote(method, {
      amount,
      unit: mintWallet.unit,
      ...(pubkey ? { pubkey } : {}),
    });

    const storedMint = useMintsStore().mints.find(
      (m: any) => m.url === mintWallet.mint.mintUrl
    );
    Object.assign(this.invoiceData, {
      amount,
      request: data.request || "",
      quote: data.quote,
      date: currentDateStr(),
      status: "pending",
      mint: mintWallet.mint.mintUrl,
      unit: mintWallet.unit,
      mintQuote: normalizeCashuQuoteAmounts(data),
      privKey: privkey,
      type: method,
    });
    await this.addPaymentHistory({
      ...this.invoiceData,
      label: paymentMethodDisplayName(
        storedMint,
        method,
        "mint",
        mintWallet.unit
      ),
      type: method,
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

export async function checkCustomAndMint(
  this: any,
  quoteId: string,
  verbose = true,
  hideInvoiceDetailsOnMint = true
) {
  const uiStore = useUiStore();
  const mintStore = useMintsStore();
  const invoice = this.invoiceHistory.find(
    (i: InvoiceHistory) => i.quote === quoteId
  );
  if (!invoice) throw new Error("quote not found");
  const method = assertCustomMethod(invoice.type || invoice.method);

  const mintWallet = await this.mintWallet(invoice.mint, invoice.unit);
  const mint = mintStore.mints.find((m: any) => m.url === invoice.mint);
  if (!mint) throw new Error("mint not found");

  const worker = useTransactionWorkerStore();
  while (true) {
    await worker.waitForMintQuoteRelease(invoice.mint, invoice.quote);
    await uiStore.lockMutex("background");
    if (!worker.mintQuoteIsClaimed(invoice.mint, invoice.quote)) break;
    uiStore.unlockMutex();
  }
  try {
    const updated = normalizeCashuQuoteAmounts(
      await mintWallet.checkMintQuote(method, quoteId)
    );
    await persistMintQuote(this, invoice, updated, method);

    if (String(updated.state).toUpperCase() === "ISSUED") {
      await this.setInvoicePaid(invoice.quote, { mintQuote: updated });
      worker.removeMintQuoteFromChecker(method, quoteId);
      return;
    }

    const delta = worker.mintableAmount(method, updated);
    if (delta <= 0) {
      if (verbose) notify(this.t("wallet.notifications.invoice_still_pending"));
      throw new Error("no new funds to mint");
    }

    const proofs = await this.retryOnceOnRecoverableError(
      mintWallet.keysetId,
      async () =>
        mintWallet.mintProofs(method, delta, updated as any, {
          keysetId: mintWallet.keysetId,
          proofsWeHave: mintStore.mintUnitProofs(mint, invoice.unit),
          ...(invoice.privKey ? { privkey: invoice.privKey } : {}),
        }),
      verbose
    );
    await useProofsStore().addProofs(proofs);

    let normalizedMintQuote = {
      ...updated,
      amount_issued: updated.amount_paid,
    };
    try {
      normalizedMintQuote = normalizeCashuQuoteAmounts(
        await mintWallet.checkMintQuote(method, quoteId)
      );
    } catch {
      // Proofs are stored; keep the conservative local state.
    }
    await persistMintQuote(this, invoice, normalizedMintQuote, method);

    if (invoice.status === "paid") {
      const now = currentDateStr();
      await this.addPaymentHistory({
        ...invoice,
        id: createSubpaymentHistoryQuote(),
        amount: delta,
        quote: invoice.quote,
        parentQuote: invoice.quote,
        date: now,
        paidDate: now,
        status: "paid",
        mintQuote: normalizedMintQuote,
        label: `${paymentMethodDisplayName(
          mint,
          method,
          "mint",
          invoice.unit
        )} Subpayment`,
        type: subpaymentMethod(method),
      });
    } else {
      await this.setInvoicePaid(invoice.quote, {
        amount: delta,
        mintQuote: normalizedMintQuote,
      });
    }

    if (hideInvoiceDetailsOnMint) {
      this.hideInvoiceDetailsAfterReceiveSuccess(invoice.quote);
    }
    uiStore.vibrate();
    if (verbose) {
      notifySuccess(
        this.t("wallet.notifications.received", {
          amount: uiStore.formatCurrency(delta, invoice.unit),
        })
      );
    }
    return proofs;
  } catch (error: any) {
    if (verbose) {
      console.error(error);
      if (error?.message !== "no new funds to mint") notifyApiError(error);
    }
    throw error;
  } finally {
    uiStore.unlockMutex();
  }
}

export async function meltQuoteCustomData(this: any) {
  const mintWallet: Wallet = await this.activeWallet();
  if (this.payInvoiceData.blocking) {
    throw new Error("already processing an melt quote.");
  }
  this.payInvoiceData.blocking = true;
  this.payInvoiceData.meltQuote.error = "";
  this.payInvoiceData.meltQuote.response = {
    quote: "",
    amount: 0,
    fee_reserve: 0,
  };
  try {
    const mintStore = useMintsStore();
    const method = this.payInvoiceData.invoice?.custom;
    if (!method || !isCustomPaymentMethod(method)) {
      throw new Error("no payment method provided.");
    }
    const inputAmount = this.payInvoiceData.input.amount;
    if (!inputAmount || inputAmount <= 0) throw new Error("no amount provided");
    const amount = Math.floor(
      inputAmount * mintStore.activeUnitCurrencyMultiplyer
    );
    // CDK's custom melt quote expects the method repeated in the request body.
    const data = await mintWallet.createMeltQuote(method, {
      method,
      unit: mintWallet.unit,
      amount,
      request: this.payInvoiceData.input.comment || "",
    });
    mintStore.assertMintError(data);
    const quote = normalizeMeltQuote(data as any, amount);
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
