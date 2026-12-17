import { beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({
  decode: vi.fn(),
  assertMintError: vi.fn(),
}));

vi.mock("light-bolt11-decoder", () => ({ decode: h.decode }));
vi.mock("src/stores/mints", () => ({
  useMintsStore: () => ({ assertMintError: h.assertMintError }),
}));

import { meltQuoteBolt11 } from "src/stores/walletBolt11";

describe("BOLT11 melt quote creation", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    h.decode.mockReturnValue({
      sections: [{ name: "amount", value: "1000" }],
    });
  });

  it("rejects an incorrect amount returned by the mint", async () => {
    const wallet = {
      createMeltQuoteBolt11: vi.fn(async () => ({
        quote: "quote",
        amount: 2,
        fee_reserve: 0,
      })),
    };

    await expect(
      meltQuoteBolt11.call({}, wallet as any, "invoice")
    ).rejects.toThrow("incorrect melt quote amount");
  });

  it("rejects an incorrect MPP partial amount", async () => {
    const wallet = {
      createMultiPathMeltQuote: vi.fn(async () => ({
        quote: "quote",
        amount: 2,
        fee_reserve: 0,
      })),
    };

    await expect(
      meltQuoteBolt11.call({}, wallet as any, "invoice", 1)
    ).rejects.toThrow("incorrect melt quote amount");
    expect(wallet.createMultiPathMeltQuote).toHaveBeenCalledWith(
      "invoice",
      1000
    );
  });
});
