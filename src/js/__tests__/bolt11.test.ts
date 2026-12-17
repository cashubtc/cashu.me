import { beforeEach, describe, expect, it, vi } from "vitest";

const decode = vi.hoisted(() => vi.fn());
vi.mock("light-bolt11-decoder", () => ({ decode }));

import {
  assertBolt11MeltQuoteAmount,
  assertMeltQuoteBatchWithinAllowance,
} from "src/js/bolt11";

describe("BOLT11 quote validation", () => {
  beforeEach(() => {
    decode.mockReset();
    decode.mockReturnValue({
      sections: [{ name: "amount", value: "1000" }],
    });
  });

  it("accepts a matching fixed invoice quote and rejects a different amount", () => {
    expect(() =>
      assertBolt11MeltQuoteAmount(
        { amount: 1, fee_reserve: 0 },
        "fixed-invoice"
      )
    ).not.toThrow();
    expect(() =>
      assertBolt11MeltQuoteAmount(
        { amount: 2, fee_reserve: 0 },
        "fixed-invoice"
      )
    ).toThrow("incorrect melt quote amount");
  });

  it("requires an amount for amountless automated payments", () => {
    decode.mockReturnValue({ sections: [] });
    expect(() =>
      assertBolt11MeltQuoteAmount(
        { amount: 1, fee_reserve: 0 },
        "amountless-invoice",
        { amountMsat: 1000, requireAmount: true }
      )
    ).not.toThrow();
    expect(() =>
      assertBolt11MeltQuoteAmount(
        { amount: 1, fee_reserve: 0 },
        "amountless-invoice",
        { requireAmount: true }
      )
    ).toThrow("amount is required");
  });

  it("binds MPP quotes to their assigned partial amount", () => {
    expect(() =>
      assertBolt11MeltQuoteAmount(
        { amount: 1, fee_reserve: 0 },
        "fixed-invoice",
        { mppAmountSats: 1 }
      )
    ).not.toThrow();
    expect(() =>
      assertBolt11MeltQuoteAmount(
        { amount: 2, fee_reserve: 0 },
        "fixed-invoice",
        { mppAmountSats: 1 }
      )
    ).toThrow("incorrect melt quote amount");
  });

  it("checks batch totals before execution", () => {
    const quotes = [
      { amount: 1, fee_reserve: 1 },
      { amount: 2, fee_reserve: 1 },
    ];
    expect(() =>
      assertMeltQuoteBatchWithinAllowance(quotes, 3, 2)
    ).not.toThrow();
    expect(() => assertMeltQuoteBatchWithinAllowance(quotes, 3, 1)).toThrow(
      "fee reserve exceeds"
    );
    expect(() => assertMeltQuoteBatchWithinAllowance(quotes, 4, 2)).toThrow(
      "do not match"
    );
  });
});
