import { test, describe, expect, vi } from "vitest";
import {
  Amount,
  decodePaymentRequest,
  getEncodedToken,
  PaymentRequest,
  PaymentRequestTransportType,
} from "@cashu/cashu-ts";
import { nip19 } from "nostr-tools";

// The wallet store grabs `t` from useI18n() in its state initializer, which
// only works inside a component setup context.
vi.mock("vue-i18n", async (importOriginal) => ({
  ...(await importOriginal<typeof import("vue-i18n")>()),
  useI18n: () => ({ t: (key: string) => key }),
}));

const notifyWarning = vi.hoisted(() => vi.fn());
vi.mock("src/js/notify", async (importOriginal) => ({
  ...(await importOriginal<typeof import("src/js/notify")>()),
  notifyWarning,
}));

import { usePRStore } from "src/stores/payment-request";
import { useWalletStore } from "src/stores/wallet";
import { useP2PKStore } from "src/stores/p2pk";
import { useNostrStore } from "src/stores/nostr";
import { useReceiveTokensStore } from "src/stores/receiveTokensStore";

describe("prStore.paymentSatisfiesRequest", () => {
  const setup = (check: () => boolean) => {
    const prStore = usePRStore();
    const request = new PaymentRequest(undefined, "pr1", 21, "sat");
    prStore.ourPaymentRequests = [
      {
        id: "pr1",
        encoded: request.toEncodedRequest(),
        createdAt: "",
        receivedPaymentIds: [],
      },
    ];
    const isPaymentRequestSatisfied = vi.fn(check);
    const mintWallet = vi
      .spyOn(useWalletStore(), "mintWallet")
      .mockResolvedValue({ isPaymentRequestSatisfied } as any);
    useP2PKStore().p2pkKeys = [
      { publicKey: "pub", privateKey: "priv", used: false, usedCount: 0 },
    ];
    const payload = {
      id: "pr1",
      mint: "https://mint.example",
      unit: "sat",
      proofs: [],
    };
    return { prStore, payload, isPaymentRequestSatisfied, mintWallet };
  };

  test("checks the payment against our stored request", async () => {
    const { prStore, payload, isPaymentRequestSatisfied, mintWallet } = setup(
      () => true
    );
    await expect(prStore.paymentSatisfiesRequest(payload)).resolves.toBe(true);
    expect(mintWallet).toHaveBeenCalledWith(
      "https://mint.example",
      "sat",
      true
    );
    const [request, , floor, opts] = isPaymentRequestSatisfied.mock
      .calls[0] as any[];
    expect(request.id).toBe("pr1");
    expect(request.amount.toNumber()).toBe(21);
    expect(floor).toBe(0);
    expect(opts).toEqual({ privkeys: ["priv"] });
  });

  test("is false for an underpaid or inadmissible payment", async () => {
    const { prStore, payload } = setup(() => {
      throw new Error("wrong lock");
    });
    await expect(prStore.paymentSatisfiesRequest(payload)).resolves.toBe(false);
  });

  test("is false for a payment to a request we don't know", async () => {
    const { prStore, payload, mintWallet } = setup(() => true);
    await expect(
      prStore.paymentSatisfiesRequest({ ...payload, id: "other" })
    ).resolves.toBe(false);
    expect(mintWallet).not.toHaveBeenCalled();
  });
});

describe("nostrStore.parseMessageForEcash with a payment payload", () => {
  const C =
    "02a9acc1e48c25eeeb9289b5031cc57da9fe72f3fe2861d264bdc074209b107ba2";

  const receive = async (requestId: string, satisfied: boolean) => {
    notifyWarning.mockClear();
    const prStore = usePRStore();
    prStore.receivePaymentRequestsAutomatically = true;
    prStore.ourPaymentRequests = [
      { id: "ours", encoded: "", createdAt: "", receivedPaymentIds: [] },
    ];
    const check = vi
      .spyOn(prStore, "paymentSatisfiesRequest")
      .mockResolvedValue(satisfied);
    const receiveStore = useReceiveTokensStore();
    vi.spyOn(receiveStore, "knowThisMintOfTokenJson").mockReturnValue(true);
    const autoReceive = vi
      .spyOn(receiveStore, "receiveIfDecodes")
      .mockResolvedValue(true);
    const nostr = useNostrStore();
    const addPending = vi
      .spyOn(nostr, "addPendingTokenToHistory")
      .mockReturnValue("history-id");
    const message = new PaymentRequest(
      undefined,
      requestId,
      21,
      "sat"
    ).encodePayload("https://mint.example", [
      { id: "009a1f293253e41e", amount: 21 as any, secret: "s1", C },
    ]);
    await nostr.parseMessageForEcash(message);
    return { check, autoReceive, receiveStore, prStore, addPending };
  };

  test("auto-receives a payment that satisfies our request", async () => {
    const { check, autoReceive, prStore, addPending } = await receive(
      "ours",
      true
    );
    expect(check).toHaveBeenCalled();
    expect(autoReceive).toHaveBeenCalled();
    expect(notifyWarning).not.toHaveBeenCalled();
    expect(prStore.ourPaymentRequests[0].receivedPaymentIds).toEqual([
      "history-id",
    ]);
    expect(addPending).toHaveBeenCalledWith(expect.any(String), false, "ours");
  });

  test("warns and leaves a mismatched payment for manual receive without marking the request paid", async () => {
    const { autoReceive, receiveStore, prStore, addPending } = await receive(
      "ours",
      false
    );
    expect(autoReceive).not.toHaveBeenCalled();
    expect(receiveStore.showReceiveTokens).toBe(true);
    expect(notifyWarning).toHaveBeenCalledWith(
      "Payment does not match the request"
    );
    expect(prStore.ourPaymentRequests[0].receivedPaymentIds).toEqual([]);
    expect(addPending).toHaveBeenCalledWith(
      expect.any(String),
      false,
      undefined
    );
  });

  test("auto-receives a payment for a request stored elsewhere", async () => {
    const { check, autoReceive } = await receive("other-device", false);
    expect(check).not.toHaveBeenCalled();
    expect(autoReceive).toHaveBeenCalled();
    expect(notifyWarning).not.toHaveBeenCalled();
  });

  test("receives a plain Cashu token embedded in a message", async () => {
    const token = getEncodedToken({
      mint: "https://mint.example",
      unit: "sat",
      proofs: [
        {
          id: "009a1f293253e41e",
          amount: Amount.from(21),
          secret: "fixture",
          C,
        },
      ],
    });
    const nostr = useNostrStore();
    const addPending = vi
      .spyOn(nostr, "addPendingTokenToHistory")
      .mockResolvedValue("history-id");
    await nostr.parseMessageForEcash(`Fixture message\n${token}`);
    expect(addPending).toHaveBeenCalledExactlyOnceWith(token);
    expect(useReceiveTokensStore().receiveData.tokensBase64).toBe(token);
  });
});

describe("prStore request list", () => {
  const OUR_PUBKEY =
    "02a9acc1e48c25eeeb9289b5031cc57da9fe72f3fe2861d264bdc074209b107ba2".slice(
      2
    );
  const OTHER_PUBKEY =
    "e0d21f5a0158ee5eafcd25f31036ff2b9ea23bda56c81b883c5b41d3d9b56b39";
  const requestTo = (pubkey: string, id: string) =>
    new PaymentRequest(
      [
        {
          type: PaymentRequestTransportType.NOSTR,
          target: nip19.nprofileEncode({ pubkey, relays: [] }),
        },
      ],
      id
    ).toEncodedRequest();
  const stored = (encoded: string, id: string, paid = false) => ({
    id,
    encoded,
    createdAt: "",
    receivedPaymentIds: paid ? ["history-id"] : [],
  });

  test("replaces an unpaid request when its terms change", () => {
    useNostrStore().seedSignerPublicKey = OUR_PUBKEY;
    const prStore = usePRStore();
    prStore.ourPaymentRequests = [
      stored(requestTo(OUR_PUBKEY, "paid"), "paid", true),
      stored(requestTo(OUR_PUBKEY, "draft"), "draft"),
    ];
    prStore.selectedPRIndex = 1;
    prStore.updatePaymentRequest(50);
    expect(prStore.ourPaymentRequests).toHaveLength(2);
    // The request keeps its id and place, so a payment of the old terms is still checked
    expect(prStore.ourPaymentRequests.map((r) => r.id)).toEqual([
      "paid",
      "draft",
    ]);
    const shown = decodePaymentRequest(prStore.showPRKData);
    expect(shown.id).toBe("draft");
    expect(shown.amount?.toNumber()).toBe(50);
    expect(prStore.currentPaymentRequest?.encoded).toBe(prStore.showPRKData);

    // A paid request is kept, and the new terms get a request of their own
    prStore.selectedPRIndex = 0;
    prStore.updatePaymentRequest(60);
    expect(prStore.ourPaymentRequests.map((r) => r.id)).toContain("paid");
    expect(prStore.ourPaymentRequests).toHaveLength(3);
    expect(decodePaymentRequest(prStore.showPRKData).id).not.toBe("paid");
  });

  test("keeps the current unpaid request if replacement creation fails", () => {
    useNostrStore().seedSignerPublicKey = OUR_PUBKEY;
    const prStore = usePRStore();
    const draft = stored(requestTo(OUR_PUBKEY, "draft"), "draft");
    prStore.ourPaymentRequests = [draft];
    prStore.selectedPRIndex = 0;
    prStore.showPRKData = draft.encoded;

    expect(() => prStore.updatePaymentRequest(19.99 * 100)).toThrow();
    expect(prStore.ourPaymentRequests.map((r) => r.id)).toEqual(["draft"]);
    expect(prStore.showPRKData).toBe(draft.encoded);
  });

  test("rounds float amounts and ignores redundant blur after Enter in finishEditingAmount", async () => {
    (globalThis as any).windowMixin = {};
    const PaymentRequestDialog = (
      await import("src/components/PaymentRequestDialog.vue")
    ).default;
    useNostrStore().seedSignerPublicKey = OUR_PUBKEY;
    const prStore = usePRStore();
    prStore.ourPaymentRequests = [
      stored(requestTo(OUR_PUBKEY, "draft"), "draft"),
    ];
    prStore.selectedPRIndex = 0;

    const context: any = {
      isEditingAmount: true,
      amountInputValue: "19.99",
      amountLabelDefault: "Add amount",
      amountLabel: "Add amount",
      paymentRequestAmount: undefined,
      unit: "usd",
      activeUnit: "usd",
      activeUnitCurrencyMultiplyer: 100,
      memo: "",
      chosenMintUrl: undefined,
      locked: false,
      updatePaymentRequest: (...args: any[]) =>
        (prStore.updatePaymentRequest as any)(...args),
    };

    PaymentRequestDialog.methods.finishEditingAmount.call(context);
    expect(context.paymentRequestAmount).toBe(1999);
    expect(context.isEditingAmount).toBe(false);
    expect(decodePaymentRequest(prStore.showPRKData).amount?.toNumber()).toBe(
      1999
    );

    // Simulates blur firing right after keyup.enter with cleared input
    PaymentRequestDialog.methods.finishEditingAmount.call(context);
    expect(context.paymentRequestAmount).toBe(1999);
    expect(decodePaymentRequest(prStore.showPRKData).amount?.toNumber()).toBe(
      1999
    );
  });
});

describe("prStore request tools", () => {
  const OUR_PUBKEY =
    "a9acc1e48c25eeeb9289b5031cc57da9fe72f3fe2861d264bdc074209b107ba2";

  test("locks a request to the newest P2PK key, creating one if needed", () => {
    useNostrStore().seedSignerPublicKey = OUR_PUBKEY;
    const prStore = usePRStore();
    const p2pk = useP2PKStore();
    prStore.ourPaymentRequests = [];
    p2pk.p2pkKeys = [];
    const first = decodePaymentRequest(
      prStore.createPaymentRequest(21, "coffee", undefined, true)
    );
    expect(p2pk.p2pkKeys).toHaveLength(1);
    expect(first.nut10).toEqual({
      kind: "P2PK",
      data: p2pk.p2pkKeys[0].publicKey,
      tags: [],
    });
    expect(first.description).toBe("coffee");
    expect(first.toP2PKOptions()).toMatchObject({
      pubkey: p2pk.p2pkKeys[0].publicKey,
    });

    p2pk.generateKeypair();
    const second = decodePaymentRequest(
      prStore.createPaymentRequest(undefined, "", undefined, true)
    );
    expect(second.nut10?.data).toBe(p2pk.p2pkKeys[1].publicKey);
    expect(second.description).toBeUndefined();
    const unlocked = decodePaymentRequest(prStore.createPaymentRequest());
    expect(unlocked.nut10).toBeUndefined();
  });

  test("deletes a request and keeps one on screen", () => {
    useNostrStore().seedSignerPublicKey = OUR_PUBKEY;
    const prStore = usePRStore();
    prStore.ourPaymentRequests = [];
    prStore.createPaymentRequest(1);
    prStore.createPaymentRequest(2);
    const [a, b] = prStore.ourPaymentRequests.map((r) => r.id);
    prStore.deletePaymentRequest(b);
    expect(prStore.ourPaymentRequests.map((r) => r.id)).toEqual([a]);
    expect(prStore.showPRKData).toBe(prStore.ourPaymentRequests[0].encoded);
    prStore.deletePaymentRequest(a);
    expect(prStore.ourPaymentRequests).toHaveLength(1);
    expect(prStore.ourPaymentRequests[0].id).not.toBe(a);
    expect(prStore.showPRKData).toBe(prStore.ourPaymentRequests[0].encoded);
  });

  test("keeps showing the same request when an earlier one is deleted", () => {
    useNostrStore().seedSignerPublicKey = OUR_PUBKEY;
    const prStore = usePRStore();
    prStore.ourPaymentRequests = [];
    prStore.createPaymentRequest(1);
    prStore.createPaymentRequest(2);
    prStore.createPaymentRequest(3);
    const [a, b] = prStore.ourPaymentRequests.map((r) => r.id);
    prStore.selectRequestByIndex(1);
    prStore.deletePaymentRequest(a);
    expect(prStore.currentPaymentRequest?.id).toBe(b);
    expect(prStore.showPRKData).toBe(prStore.currentPaymentRequest?.encoded);
  });
});
