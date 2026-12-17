import { decode as decodeBolt11 } from "light-bolt11-decoder";

export type MeltQuoteAmounts = {
  amount: number;
  fee_reserve: number;
};

type Bolt11MeltQuoteValidationOptions = {
  amountMsat?: number;
  mppAmountSats?: number;
  requireAmount?: boolean;
};

function assertPositiveSafeInteger(value: number, label: string) {
  if (!Number.isSafeInteger(value) || value <= 0) {
    throw new Error(`${label} must be a positive safe integer.`);
  }
}

function assertNonNegativeSafeInteger(value: number, label: string) {
  if (!Number.isSafeInteger(value) || value < 0) {
    throw new Error(`${label} must be a non-negative safe integer.`);
  }
}

export function assertValidMeltQuoteAmounts(quote: MeltQuoteAmounts) {
  assertPositiveSafeInteger(quote.amount, "Melt quote amount");
  assertNonNegativeSafeInteger(quote.fee_reserve, "Melt quote fee reserve");
}

function invoiceAmountMsat(request: string): number | undefined {
  const invoice = decodeBolt11(request);
  const amountTag = invoice.sections.find(
    (section: any) => section?.name === "amount"
  );
  if (!amountTag) return undefined;
  const amount = Number(amountTag.value);
  assertPositiveSafeInteger(amount, "BOLT11 invoice amount");
  return amount;
}

export function assertBolt11MeltQuoteAmount(
  quote: MeltQuoteAmounts,
  request: string,
  options: Bolt11MeltQuoteValidationOptions = {}
) {
  assertValidMeltQuoteAmounts(quote);

  let expectedAmountSats: number | undefined;
  if (options.mppAmountSats !== undefined) {
    assertPositiveSafeInteger(options.mppAmountSats, "MPP partial amount");
    expectedAmountSats = options.mppAmountSats;
  } else {
    const encodedAmountMsat = invoiceAmountMsat(request);
    if (encodedAmountMsat !== undefined) {
      if (
        options.amountMsat !== undefined &&
        options.amountMsat !== encodedAmountMsat
      ) {
        throw new Error(
          "The supplied amount does not match the BOLT11 invoice amount."
        );
      }
      expectedAmountSats = Math.ceil(encodedAmountMsat / 1000);
    } else if (options.amountMsat !== undefined) {
      assertPositiveSafeInteger(
        options.amountMsat,
        "Amountless payment amount"
      );
      expectedAmountSats = Math.ceil(options.amountMsat / 1000);
    }
  }

  if (options.requireAmount && expectedAmountSats === undefined) {
    throw new Error(
      "An amount is required to pay an amountless BOLT11 invoice."
    );
  }

  if (expectedAmountSats !== undefined && quote.amount !== expectedAmountSats) {
    throw new Error(
      `Mint returned an incorrect melt quote amount: expected ${expectedAmountSats} sats, got ${quote.amount} sats.`
    );
  }
}

export function assertMeltQuoteBatchWithinAllowance(
  quotes: MeltQuoteAmounts[],
  expectedAmount: number,
  maximumFeeReserve: number
) {
  assertPositiveSafeInteger(expectedAmount, "Expected payment amount");
  assertNonNegativeSafeInteger(maximumFeeReserve, "Maximum fee reserve");

  let quotedAmount = 0;
  let quotedFeeReserve = 0;
  for (const quote of quotes) {
    assertValidMeltQuoteAmounts(quote);
    quotedAmount += quote.amount;
    quotedFeeReserve += quote.fee_reserve;
  }

  if (!Number.isSafeInteger(quotedAmount) || quotedAmount !== expectedAmount) {
    throw new Error(
      `Melt quote amounts do not match the authorized payment: expected ${expectedAmount} sats, got ${quotedAmount} sats.`
    );
  }
  if (
    !Number.isSafeInteger(quotedFeeReserve) ||
    quotedFeeReserve > maximumFeeReserve
  ) {
    throw new Error(
      `Melt quote fee reserve exceeds the authorized maximum of ${maximumFeeReserve} sats.`
    );
  }
}
