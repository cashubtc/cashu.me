import { beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({
  decode: vi.fn(),
  walletStore: {
    payInvoiceData: {
      meltQuote: {
        response: { quote: "quote", amount: 1, fee_reserve: 0 },
        error: "",
      },
    },
    decodeRequest: vi.fn(async () => {}),
    meltInvoiceData: vi.fn(async () => ({ change: [] })),
  },
  mintsStore: { activeUnit: "sat" },
  proofsStore: { sumProofs: vi.fn(() => 0) },
}));

vi.mock("light-bolt11-decoder", () => ({ decode: h.decode }));
vi.mock("src/stores/wallet", () => ({
  useWalletStore: () => h.walletStore,
}));
vi.mock("src/stores/mints", () => ({
  useMintsStore: () => h.mintsStore,
}));
vi.mock("src/stores/proofs", () => ({
  useProofsStore: () => h.proofsStore,
}));
vi.mock("src/stores/nostr", () => ({
  useNostrStore: () => ({}),
}));
vi.mock("src/js/notify", () => ({
  notifyWarning: vi.fn(),
}));

import { useNWCStore } from "src/stores/nwc";

function command(amount?: number) {
  return {
    method: "pay_invoice",
    params: { invoice: "invoice", amount },
  };
}

describe("NWC quote validation", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    h.walletStore.payInvoiceData.meltQuote.response = {
      quote: "quote",
      amount: 1,
      fee_reserve: 0,
    };
    h.decode.mockReturnValue({
      sections: [{ name: "amount", value: "1000" }],
    });
  });

  it("does not spend when the returned amount differs from the invoice", async () => {
    const store = useNWCStore();
    store.connections = [{ allowanceLeft: 100_000 } as any];
    h.walletStore.payInvoiceData.meltQuote.response.amount = 100_000;

    const result = await store.handlePayInvoice(command());

    expect(result).toMatchObject({ error: { code: "INTERNAL" } });
    expect(h.walletStore.meltInvoiceData).not.toHaveBeenCalled();
    expect(store.connections[0].allowanceLeft).toBe(100_000);
  });

  it("uses the supplied amount for amountless invoices", async () => {
    const store = useNWCStore();
    store.connections = [{ allowanceLeft: 100_000 } as any];
    h.decode.mockReturnValue({ sections: [] });

    const result = await store.handlePayInvoice(command(1000));

    expect(result).toEqual({ result_type: "pay_invoice", result: {} });
    expect(h.walletStore.meltInvoiceData).toHaveBeenCalledOnce();
    expect(store.connections[0].allowanceLeft).toBe(99_999);
  });

  it("rejects amountless invoices without a supplied amount", async () => {
    const store = useNWCStore();
    store.connections = [{ allowanceLeft: 100_000 } as any];
    h.decode.mockReturnValue({ sections: [] });

    const result = await store.handlePayInvoice(command());

    expect(result).toMatchObject({ error: { code: "INTERNAL" } });
    expect(h.walletStore.meltInvoiceData).not.toHaveBeenCalled();
    expect(store.connections[0].allowanceLeft).toBe(100_000);
  });
});
