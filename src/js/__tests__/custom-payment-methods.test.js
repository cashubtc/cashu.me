import { describe, expect, it } from "vitest";
import {
  advertisedDisplayName,
  customPaymentMethods,
  customPaymentMethodsForMints,
  mintPaymentMethodLimits,
  paymentMethodDisplayName,
} from "src/js/mint-payment-methods";
import {
  PaymentMethod,
  basePaymentMethod,
  isCustomPaymentMethod,
  isValidCustomMethodName,
  paymentMethodLabel,
  subpaymentMethod,
} from "src/stores/walletTypes";

const METHOD = "custom_method";
const UNIT = "tst";
const METHOD_NAME = "Custom Payment";
const mintWith = (mintMethods = [], meltMethods = []) => ({
  info: {
    nuts: {
      4: { methods: mintMethods, disabled: false },
      5: { methods: meltMethods, disabled: false },
    },
  },
});
const customMint = mintWith(
  [
    {
      method: METHOD,
      method_name: METHOD_NAME,
      unit: UNIT,
      min_amount: 1,
      max_amount: 500,
    },
    { method: PaymentMethod.Bolt11, unit: "sat" },
  ],
  [{ method: METHOD, unit: UNIT }]
);

describe("custom payment methods", () => {
  it("validates custom method names and rejects built-ins and bad ids", () => {
    expect(isCustomPaymentMethod(METHOD)).toBe(true);
    expect(isCustomPaymentMethod(`${METHOD}-subpayment`)).toBe(true);
    for (const m of [
      ...Object.values(PaymentMethod),
      "../evil",
      "",
      undefined,
    ]) {
      expect(isCustomPaymentMethod(m), String(m)).toBe(false);
    }
    for (const m of [METHOD, "bank_transfer-2"]) {
      expect(isValidCustomMethodName(m), m).toBe(true);
    }
    for (const m of [
      "has space",
      "UPPER",
      "../evil",
      "",
      "x".repeat(33),
      42,
      `${METHOD}-subpayment`,
    ]) {
      expect(isValidCustomMethodName(m), String(m)).toBe(false);
    }
  });

  it("normalizes subpayment ids and display names", () => {
    expect(subpaymentMethod(METHOD)).toBe(`${METHOD}-subpayment`);
    expect(basePaymentMethod(`${METHOD}-subpayment`)).toBe(METHOD);
    expect(basePaymentMethod(PaymentMethod.Bolt12Subpayment)).toBe(
      PaymentMethod.Bolt12
    );
    expect(paymentMethodLabel(METHOD)).toBe("Custom Method");
    expect(paymentMethodLabel(`${METHOD}-subpayment`)).toBe("Custom Method");
    expect(paymentMethodLabel("in-person")).toBe("In Person");

    for (const [entry, expected] of [
      [{ method: METHOD, method_name: METHOD_NAME }, METHOD_NAME],
      [{ method: METHOD }, "Custom Method"],
      [{ method: METHOD, method_name: "  " }, "Custom Method"],
      [{ method: METHOD, method_name: "x".repeat(31) }, "Custom Method"],
      [{ method: METHOD, method_name: "a\tb" }, "Custom Method"],
      [null, ""],
    ]) {
      expect(advertisedDisplayName(entry)).toBe(expected);
    }
    expect(
      paymentMethodDisplayName(customMint, `${METHOD}-subpayment`, "mint", UNIT)
    ).toBe(METHOD_NAME);
    expect(paymentMethodDisplayName(undefined, METHOD)).toBe("Custom Method");
    expect(paymentMethodDisplayName(customMint, METHOD, "melt", UNIT)).toBe(
      "Custom Method"
    );
  });

  it("discovers, filters, and deduplicates advertised custom methods", () => {
    const methods = customPaymentMethods(customMint, "mint", UNIT);
    expect(methods.map((m) => m.method)).toEqual([METHOD]);
    expect(methods[0]).toMatchObject({ min_amount: 1, max_amount: 500 });
    expect(customPaymentMethods(customMint, "mint", "sat")).toEqual([]);
    expect(customPaymentMethods(customMint, "melt", UNIT)).toHaveLength(1);
    expect(
      customPaymentMethodsForMints(
        [customMint, { ...customMint }],
        "mint",
        UNIT
      ).map((m) => m.method)
    ).toEqual([METHOD]);
    expect(mintPaymentMethodLimits(customMint, METHOD, "mint", UNIT)).toEqual({
      minAmount: 1n,
      maxAmount: 500n,
    });
    expect(
      mintPaymentMethodLimits(customMint, METHOD, "mint", "sat")
    ).toBeNull();
    expect(mintPaymentMethodLimits(undefined, METHOD)).toBeNull();

    const noisy = mintWith([
      { method: "OK NOT", unit: UNIT },
      { method: "../path", unit: UNIT },
      { method: "disabled-one", unit: UNIT, disabled: true },
      { method: METHOD, unit: UNIT },
      { method: METHOD, unit: UNIT },
      null,
      {},
    ]);
    expect(
      customPaymentMethods(noisy, "mint", UNIT).map((m) => m.method)
    ).toEqual([METHOD]);
    noisy.info.nuts[4].disabled = true;
    expect(customPaymentMethods(noisy, "mint", UNIT)).toEqual([]);
  });
});
