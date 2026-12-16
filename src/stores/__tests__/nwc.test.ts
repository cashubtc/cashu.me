import { createPinia, setActivePinia } from "pinia";
import { finalizeEvent, nip04, nip47, utils, verifyEvent } from "nostr-tools";
import { nextTick } from "vue";
import { afterEach, describe, expect, it, vi } from "vitest";
import { publishRelayEvent } from "src/js/nostr-relays";
import { useMintsStore } from "src/stores/mints";
import { useNWCStore } from "src/stores/nwc";
import { useWalletStore } from "src/stores/wallet";
import legacy from "src/stores/__tests__/fixtures/nwc.json";

vi.mock("src/js/nostr-relays", async (load) => ({
  ...(await load<typeof import("src/js/nostr-relays")>()),
  publishRelayEvent: vi.fn(async () => {}),
}));

afterEach(() => {
  localStorage.clear();
  vi.restoreAllMocks();
});

describe("NWC payment concurrency", () => {
  it("rejects a concurrent payment without executing it", async () => {
    const store = useNWCStore();
    type PaymentResult = Awaited<ReturnType<typeof store.handlePayInvoice>>;
    let resolveFirstPayment!: (result: PaymentResult) => void;
    const firstPaymentPending = new Promise<PaymentResult>((resolve) => {
      resolveFirstPayment = resolve;
    });
    const handlePayInvoice = vi
      .spyOn(store, "handlePayInvoice")
      .mockReturnValue(firstPaymentPending);
    const replyNWC = vi.spyOn(store, "replyNWC").mockResolvedValue(undefined);
    const event = legacy.request;
    const connection = store.generateNWCConnection();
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
      connection,
      undefined
    );

    resolveFirstPayment({ result_type: "pay_invoice", result: {} });
    await firstPayment;

    expect(store.blocking).toBe(false);
    expect(replyNWC).toHaveBeenCalledTimes(2);
  });
});

it("persists the allowance and request ID after one fresh NWC payment", async () => {
  for (const [key, value] of Object.entries(legacy.localStorage))
    localStorage.setItem(key, value);
  const client = nip47.parseConnectionString(legacy.connectionUri);
  const key = utils.hexToBytes(client.secret);
  const now = legacy.request.created_at + 10;
  vi.spyOn(Date, "now").mockReturnValue(now * 1000);
  const nwc = useNWCStore();
  const [connection] = nwc.connections;
  const allowance = connection.allowanceLeft;
  const wallet = useWalletStore();
  useMintsStore().activeUnit = "sat";
  const decode = vi
    .spyOn(wallet, "decodeRequest")
    .mockImplementation(async () => {
      wallet.payInvoiceData.meltQuote.response = {
        quote: "fixture",
        amount: 6,
        fee_reserve: 2,
      };
    });
  const melt = vi.spyOn(wallet, "meltInvoiceData").mockResolvedValue({
    change: [{ amount: 1 }],
  } as Awaited<ReturnType<typeof wallet.meltInvoiceData>>);
  const command = JSON.stringify({
    method: "pay_invoice",
    params: { invoice: "fixture-invoice" },
  });
  const request = (created_at: number, tags: string[][] = []) =>
    finalizeEvent(
      {
        kind: 23194,
        created_at,
        tags: [["p", client.pubkey], ...tags],
        content: nip04.encrypt(key, client.pubkey, command),
      },
      key
    );
  const fresh = request(now);

  await Promise.all([
    nwc.receiveNWCRequest(fresh, connection, client.relays),
    nwc.receiveNWCRequest(fresh, connection, client.relays),
    nwc.receiveNWCRequest(request(now - 86_401), connection, client.relays),
    nwc.receiveNWCRequest(
      request(now, [["expiration", String(now - 1)]]),
      connection,
      client.relays
    ),
  ]);
  expect(decode).toHaveBeenCalledExactlyOnceWith("fixture-invoice");
  expect(melt).toHaveBeenCalledOnce();
  expect(connection.allowanceLeft).toBe(allowance - 7);
  expect(connection.processedRequestIds).toEqual([fresh.id]);

  expect(publishRelayEvent).toHaveBeenCalledOnce();
  const [relays, reply] = vi.mocked(publishRelayEvent).mock.calls[0];
  expect(relays).toEqual(client.relays);
  expect(reply).toMatchObject({
    kind: 23195,
    pubkey: client.pubkey,
    tags: [
      ["p", fresh.pubkey],
      ["e", fresh.id],
    ],
  });
  expect(verifyEvent(reply)).toBe(true);
  expect(JSON.parse(nip04.decrypt(key, client.pubkey, reply.content))).toEqual({
    result_type: "pay_invoice",
    result: {},
  });

  await nextTick();
  setActivePinia(createPinia());
  const reopened = useNWCStore();
  await reopened.receiveNWCRequest(
    fresh,
    reopened.connections[0],
    client.relays
  );
  expect(reopened.connections[0].allowanceLeft).toBe(allowance - 7);
  expect(reopened.connections[0].processedRequestIds).toEqual([fresh.id]);
  expect(publishRelayEvent).toHaveBeenCalledOnce();
});
