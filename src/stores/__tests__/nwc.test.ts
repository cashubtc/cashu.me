import { bech32 } from "bech32";
import { describe, expect, it, vi } from "vitest";
import { useNWCStore } from "src/stores/nwc";
import { useWalletStore } from "src/stores/wallet";

// Smallest BOLT11 string the decoder accepts: a timestamp, a payment hash and
// an empty signature. Nothing here belongs to a real payment.
function bolt11WithHash(paymentHash: string): string {
  const timestamp = Array(7).fill(0);
  const hashWords = bech32.toWords(Buffer.from(paymentHash, "hex"));
  const hashTag = [1, hashWords.length >> 5, hashWords.length & 31];
  const signature = Array(104).fill(0);
  return bech32.encode(
    "lnbc",
    [...timestamp, ...hashTag, ...hashWords, ...signature],
    Number.MAX_SAFE_INTEGER
  );
}

describe("NWC payment concurrency", () => {
  it("rejects a concurrent payment without executing it", async () => {
    const store = useNWCStore();
    let resolveFirstPayment!: (result: any) => void;
    const firstPaymentPending = new Promise((resolve) => {
      resolveFirstPayment = resolve;
    });
    const handlePayInvoice = vi
      .spyOn(store, "handlePayInvoice")
      .mockReturnValue(firstPaymentPending);
    const replyNWC = vi.spyOn(store, "replyNWC").mockResolvedValue(undefined);
    const event = {} as any;
    const connection = {} as any;
    const command = JSON.stringify({
      method: "pay_invoice",
      params: { invoice: "lnbc1" },
    });

    const firstPayment = store.parseNWCCommand(command, event, connection);
    await store.parseNWCCommand(command, event, connection);

    expect(handlePayInvoice).toHaveBeenCalledOnce();
    expect(replyNWC).toHaveBeenCalledWith(
      expect.objectContaining({
        result_type: "pay_invoice",
        error: expect.objectContaining({
          message: "Already processing a payment.",
        }),
      }),
      event,
      connection
    );

    resolveFirstPayment({ result_type: "pay_invoice", result: {} });
    await firstPayment;

    expect(store.blocking).toBe(false);
    expect(replyNWC).toHaveBeenCalledTimes(2);
  });
});

describe("NWC lookup_invoice", () => {
  const firstHash = "11".repeat(32);
  const secondHash = "22".repeat(32);
  const first = bolt11WithHash(firstHash);
  const second = bolt11WithHash(secondHash);

  function lookup(params: object, requests = [first, second]) {
    useWalletStore().invoiceHistory = requests.map((request) => ({
      request,
      amount: 21,
      memo: "",
      date: "2026-01-01T00:00:00Z",
      status: "paid",
    })) as any;
    return useNWCStore().handleLookupInvoice({
      method: "lookup_invoice",
      params,
    });
  }

  it("finds an invoice by payment_hash alone", async () => {
    const reply = await lookup({ payment_hash: secondHash });
    expect(reply).toMatchObject({ result: { invoice: second } });
  });

  it("returns the invoice asked for, not the first one in the history", async () => {
    const reply = await lookup({ invoice: second });
    expect(reply).toMatchObject({ result: { invoice: second } });
  });

  it("reports an invoice that is not in the history as not found", async () => {
    const reply = await lookup({ invoice: second }, [first]);
    expect(reply).toMatchObject({ error: { code: "NOT_FOUND" } });
  });

  it("skips history entries that are not bolt11 invoices", async () => {
    const reply = await lookup({ payment_hash: secondHash }, [
      "",
      "bc1qexampleaddress",
      "lno1exampleoffer",
      second,
    ]);
    expect(reply).toMatchObject({ result: { invoice: second } });
  });
});
