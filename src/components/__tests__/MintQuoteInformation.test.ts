import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { PaymentMethod } from "src/stores/walletTypes";

vi.mock("src/stores/mints", () => ({
  useMintsStore: () => ({ activeMintUrl: "", activeUnit: "sat", mints: [] }),
}));

let MintQuoteInformation: any;

beforeAll(async () => {
  (globalThis as any).windowMixin = {};
  MintQuoteInformation = (await import("../MintQuoteInformation.vue")).default;
});

afterEach(vi.restoreAllMocks);

describe("MintQuoteInformation", () => {
  it("switches from address to transaction and shows pending without a tip height", async () => {
    const onchainExplorerUrl = MintQuoteInformation.computed.onchainExplorerUrl;
    const context: any = {
      isOnchain: true,
      invoice: { request: "bc1qexampleaddress" },
      onchainMetadata: null,
      mintConfirmations: () => 3,
    };

    expect(onchainExplorerUrl.call(context)).toBe(
      "https://mempool.space/address/bc1qexampleaddress"
    );

    const tx = {
      txid: "transaction-id",
      status: { confirmed: true, block_height: 100 },
      vout: [{ scriptpubkey_address: context.invoice.request, value: 1000 }],
    };
    vi.spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(Response.json([tx]))
      .mockResolvedValue(Response.error());
    vi.spyOn(console, "warn").mockImplementation(() => {});

    await MintQuoteInformation.methods.loadOnchainMetadata.call(context);

    expect(onchainExplorerUrl.call(context)).toBe(
      "https://mempool.space/tx/transaction-id"
    );
    expect(
      MintQuoteInformation.computed.onchainStatusDisplay.call(context)
    ).toBe("Pending (1/3)");
  });

  it("refreshes on-chain metadata when an incoming payment becomes paid", () => {
    const loadOnchainMetadata = vi.fn();

    MintQuoteInformation.watch["invoice.status"].call(
      { loadOnchainMetadata },
      "paid"
    );
    MintQuoteInformation.watch["invoice.status"].call(
      { loadOnchainMetadata },
      "pending"
    );

    expect(loadOnchainMetadata).toHaveBeenCalledTimes(1);
  });

  it("does not create an explorer URL for non-on-chain payments", () => {
    const onchainExplorerUrl = MintQuoteInformation.computed.onchainExplorerUrl;

    expect(
      onchainExplorerUrl.call({
        isOnchain: false,
        method: PaymentMethod.Bolt11,
        invoice: { request: "lnbc1example" },
        onchainMetadata: null,
      })
    ).toBeNull();
  });
});
