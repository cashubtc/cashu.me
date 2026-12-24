// A mint that really signs, for tests of what the wallet does when something
// goes wrong on the way. It answers `fetch`; a test can lose a response after
// the mint has done its part (`loseResponse`), which is what a dropped
// connection or a closed tab looks like to the wallet.
import {
  createBlindSignature,
  createNewMintKeys,
  hashToCurve,
  pointFromHex,
  serializeMintKeys,
} from "@cashu/cashu-ts";
import { vi } from "vitest";

type Output = { amount: number | string; id: string; B_: string };
type Signature = { amount: number | string; id: string; C_: string };
type Quote = Record<string, any> & { quote: string; state?: string };

export type FakeKeyset = {
  id: string;
  unit: string;
  active: boolean;
  input_fee_ppk: number;
  keys: Record<string, string>;
  privKeys: Record<string, Uint8Array>;
};

export class FakeMint {
  readonly keysets: FakeKeyset[] = [];
  readonly mintQuotes = new Map<string, Quote>();
  readonly meltQuotes = new Map<string, Quote>();
  readonly spent = new Set<string>();
  readonly pending = new Set<string>();
  readonly signed = new Map<string, Signature>();
  /** `METHOD /path` of every request, in order. */
  readonly requests: string[] = [];
  info: Record<string, any>;
  private lost: string[] = [];
  private refused: string[] = [];

  constructor(readonly url: string, units: string[] = ["sat"]) {
    units.forEach((unit) => this.addKeyset(unit));
    const methods = units.map((unit) => ({ method: "bolt11", unit }));
    this.info = {
      name: "Fake mint",
      version: "Fake/1",
      nuts: {
        4: { methods, disabled: false },
        5: { methods, disabled: false },
        7: { supported: true },
        9: { supported: true },
        10: { supported: true },
        11: { supported: true },
      },
    };
  }

  addKeyset(unit: string) {
    const pair = createNewMintKeys(20, undefined, { unit });
    this.keysets.push({
      id: pair.keysetId,
      unit,
      active: true,
      input_fee_ppk: 0,
      keys: serializeMintKeys(pair.pubKeys),
      privKeys: pair.privKeys,
    });
  }

  addMintQuote(quote: string, amount: number, rest: Record<string, any> = {}) {
    this.mintQuotes.set(quote, {
      quote,
      request: fakeInvoice(amount, quote),
      amount,
      unit: this.keysets[0].unit,
      state: "PAID",
      expiry: Math.floor(Date.now() / 1000) + 3600,
      ...rest,
    });
    return this.mintQuotes.get(quote)!;
  }

  /** The mint as the wallet stores it once it knows its keys. */
  stored(): any {
    return structuredClone({
      url: this.url,
      info: this.info,
      keys: this.keysets.map(({ id, unit, keys }) => ({ id, unit, keys })),
      keysets: this.keysets.map(({ id, unit, active, input_fee_ppk }) => ({
        id,
        unit,
        active,
        input_fee_ppk,
      })),
      lastKeysetsUpdated: new Date().toISOString(),
    });
  }

  /** Do the work of the next request to `path`, but lose the answer. */
  loseResponse(path: string) {
    this.lost.push(path);
  }

  /** Do not let the next request to `path` reach the mint. */
  refuseConnection(path: string) {
    this.refused.push(path);
  }

  isSpent(secret: string) {
    return this.spent.has(yOf(secret));
  }

  /** Promise to answer a repeated request to `path` from a cache (NUT-19). */
  advertiseCache(path: string) {
    this.info.nuts[19] = {
      ttl: 60,
      cached_endpoints: [{ method: "POST", path }],
    };
  }

  count(request: string) {
    return this.requests.filter((r) => r.startsWith(request)).length;
  }

  handle(method: string, path: string, body: any): any {
    const [, , head, second, third, fourth] = path.split("/");
    if (head === "info") return this.info;
    if (head === "keysets") {
      return {
        keysets: this.keysets.map(({ keys, privKeys, ...meta }) => meta),
      };
    }
    if (head === "keys") {
      const wanted = second
        ? this.keysets.filter((k) => k.id === second)
        : this.keysets.filter((k) => k.active);
      return { keysets: wanted.map(({ privKeys, ...rest }) => rest) };
    }
    if (head === "checkstate") {
      return {
        states: body.Ys.map((Y: string) => ({
          Y,
          state: this.spent.has(Y)
            ? "SPENT"
            : this.pending.has(Y)
            ? "PENDING"
            : "UNSPENT",
          witness: null,
        })),
      };
    }
    if (head === "restore") {
      const outputs = body.outputs.filter((o: Output) => this.signed.has(o.B_));
      return {
        outputs,
        signatures: outputs.map((o: Output) => this.signed.get(o.B_)),
      };
    }
    if (head === "swap") {
      this.spend(body.inputs, body.outputs);
      return { signatures: this.sign(body.outputs) };
    }
    if (head === "mint" && second === "quote" && fourth === "check") {
      return body.quotes.map((id: string) =>
        this.quote(this.mintQuotes, "GET", id)
      );
    }
    if (head === "mint" && second === "quote") {
      return this.quote(this.mintQuotes, method, fourth);
    }
    if (head === "melt" && second === "quote") {
      return this.quote(this.meltQuotes, method, fourth);
    }
    if (head === "mint") {
      const quotes = (third === "batch" ? body.quotes : [body.quote]).map(
        (id: string) => this.quote(this.mintQuotes, "GET", id)
      );
      if (quotes.some((quote: Quote) => quote.state === "ISSUED"))
        throw new MintError(20002, "Tokens already issued for quote");
      if (quotes.some((quote: Quote) => quote.state !== "PAID"))
        throw new MintError(20001, "quote not paid");
      const signatures = this.sign(body.outputs);
      for (const quote of quotes) quote.state = "ISSUED";
      return { signatures };
    }
    throw new MintError(404, `no such endpoint: ${method} ${path}`);
  }

  private quote(quotes: Map<string, Quote>, method: string, id?: string) {
    const quote = quotes.get(id ?? "");
    if (method !== "GET" || !quote)
      throw new MintError(20000, "quote not found");
    return quote;
  }

  private spend(inputs: any[], outputs: Output[]) {
    const ys = inputs.map((p) => yOf(p.secret));
    if (ys.some((y) => this.spent.has(y) || this.pending.has(y)))
      throw new MintError(11001, "Token already spent.");
    const sum = (list: { amount: number | string }[]) =>
      list.reduce((s, { amount }) => s + +amount, 0);
    if (sum(inputs) !== sum(outputs))
      throw new MintError(11002, "Transaction is not balanced");
    if (outputs.some((o) => this.signed.has(o.B_)))
      throw new MintError(11003, "outputs already signed");
    ys.forEach((y) => this.spent.add(y));
  }

  private sign(outputs: Output[]): Signature[] {
    if (outputs.some((o) => this.signed.has(o.B_)))
      throw new MintError(11003, "outputs already signed");
    return outputs.map(({ amount, id, B_ }) => {
      const keyset = this.keysets.find((k) => k.id === id);
      if (!keyset) throw new MintError(12001, "keyset not found");
      const { C_ } = createBlindSignature(
        pointFromHex(B_),
        keyset.privKeys[String(amount)],
        id
      );
      const signature = { amount: +amount, id, C_: C_.toHex(true) };
      this.signed.set(B_, signature);
      return signature;
    });
  }

  async fetch(input: any, init: any = {}): Promise<Response> {
    const url = String(input?.url ?? input);
    const path = url.slice(this.url.length);
    const method = init.method ?? "GET";
    this.requests.push(`${method} ${path}`);
    if (take(this.refused, path)) throw new TypeError("Failed to fetch");
    let status = 200;
    let answer: any;
    try {
      answer = this.handle(
        method,
        path,
        init.body ? JSON.parse(init.body) : undefined
      );
    } catch (error) {
      if (!(error instanceof MintError)) throw error;
      status = 400;
      answer = { code: error.code, detail: error.message };
    }
    if (take(this.lost, path)) throw new TypeError("Failed to fetch");
    return new Response(JSON.stringify(answer), {
      status,
      headers: { "Content-Type": "application/json" },
    });
  }
}

class MintError extends Error {
  constructor(readonly code: number, message: string) {
    super(message);
  }
}

/** Not payable, but with the amount where a bolt11 invoice has it. */
export function fakeInvoice(sats: number, id: string) {
  const data = [...id].map((c) => c.charCodeAt(0).toString(16)).join("");
  return `lnbc${sats * 10}n1${data.replaceAll("1", "x")}`;
}

function take(list: string[], path: string) {
  const index = list.findIndex((prefix) => path.startsWith(prefix));
  if (index >= 0) list.splice(index, 1);
  return index >= 0;
}

export function yOf(secret: string) {
  return hashToCurve(new TextEncoder().encode(secret)).toHex(true);
}

/** Answer `fetch` from these mints; any other address is an error. */
export function serveMints(...mints: FakeMint[]) {
  const fetch = vi.fn(async (input: any, init?: any) => {
    const url = String(input?.url ?? input);
    const mint = mints.find((m) => url.startsWith(`${m.url}/`));
    if (!mint) throw new TypeError(`unexpected request to ${url}`);
    return mint.fetch(input, init);
  });
  vi.stubGlobal("fetch", fetch);
  return fetch;
}
