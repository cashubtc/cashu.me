import {
  Amount,
  getEncodedToken,
  PaymentRequest,
  PaymentRequestTransportType,
} from "@cashu/cashu-ts";
import {
  getEventHash,
  getPublicKey,
  nip04,
  nip17,
  nip19,
  nip44,
  utils,
  verifyEvent,
  type Event,
} from "nostr-tools";
import { createPinia, setActivePinia } from "pinia";
import { nextTick } from "vue";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import {
  publishRelayEvent,
  subscribeToBackdatedRelayEvents,
  subscribeToRelayEvents,
} from "src/js/nostr-relays";
import { useNostrStore } from "src/stores/nostr";
import { usePRStore } from "src/stores/payment-request";
import { useMintsStore } from "src/stores/mints";
import legacy from "src/stores/__tests__/fixtures/nostr-messages.json";

const wallet = vi.hoisted(() => ({
  mnemonic: "synthetic wallet",
  seed: new Uint8Array(64),
}));
vi.mock("src/stores/wallet", () => ({ useWalletStore: () => wallet }));
vi.mock("src/js/nostr-relays", async (load) => ({
  ...(await load<typeof import("src/js/nostr-relays")>()),
  publishRelayEvent: vi.fn(),
  subscribeToBackdatedRelayEvents: vi.fn(),
  subscribeToRelayEvents: vi.fn(),
}));
vi.mock("src/js/notify", () => ({
  notifySuccess: vi.fn(),
  notifyError: vi.fn(),
}));

const relay = "wss://default.example/";
const hint = "wss://recipient.example/";
const recipientKey = utils.hexToBytes(legacy.nip17.recipientKeyHex);
const recipient = getPublicKey(recipientKey);
const senderKey = new Uint8Array(32).fill(2);
const publish = vi.mocked(publishRelayEvent);
const subscribe = vi.mocked(subscribeToBackdatedRelayEvents);
const close = vi.fn(async () => {});

beforeEach(() => {
  localStorage.clear();
  vi.resetAllMocks();
  vi.useFakeTimers();
  vi.setSystemTime(legacy.nip17.expectedRumor.created_at * 1000);
  wallet.seed.set(recipientKey);
  publish.mockResolvedValue(undefined);
  subscribe.mockReturnValue({ close });
  vi.mocked(subscribeToRelayEvents).mockReturnValue({ close });
  useNostrStore().relays = [relay];
});

afterEach(async () => {
  useNostrStore().stopPaymentRequestListener();
  await nextTick();
  vi.useRealTimers();
});

it("exchanges NIP-04 messages with the pre-migration wire format", async () => {
  const store = useNostrStore();
  const receive = vi.spyOn(store, "parseMessageForEcash").mockResolvedValue();
  const listener = store.subscribeToNip04DirectMessages();
  const [relays, filter, onevent] = vi.mocked(subscribeToRelayEvents).mock
    .calls[0];
  expect(relays).toEqual([relay]);
  expect(filter).toEqual({
    kinds: [4],
    "#p": [recipient],
    since: legacy.nip04.event.created_at,
  });
  expect(verifyEvent({ ...legacy.nip04.event })).toBe(true);
  await onevent(legacy.nip04.event);
  expect(receive).toHaveBeenCalledWith(legacy.nip04.expectedMessage);
  await listener.close();

  await store.sendNip04DirectMessage(recipient, "Fixture reply");
  const [targets, event] = publish.mock.calls[0];
  expect(targets).toEqual([relay]);
  expect(event).toMatchObject({ kind: 4, tags: [["p", recipient]] });
  expect(verifyEvent({ ...event })).toBe(true);
  expect(
    nip04.decrypt(
      utils.hexToBytes(legacy.nip04.recipientKeyHex),
      event.pubkey,
      event.content
    )
  ).toBe("Fixture reply");
});

it("receives a pre-migration gift wrap once across relays and reload", async () => {
  const store = useNostrStore();
  const now = legacy.nip17.expectedRumor.created_at;
  store.lastEventTimestamp = now - 3 * 86400;
  const receive = vi.spyOn(store, "parseMessageForEcash").mockResolvedValue();
  const listener = store.subscribeToNip17DirectMessages();
  const [relayList, filter, onevent] = subscribe.mock.calls[0];
  expect(relayList).toEqual([relay]);
  const catchUpFilter = {
    kinds: [1059],
    "#p": [recipient],
    since: now - 5 * 86400,
  };
  expect(filter()).toEqual(catchUpFilter);
  expect(verifyEvent({ ...legacy.nip17.event })).toBe(true);
  await Promise.all([onevent(legacy.nip17.event), onevent(legacy.nip17.event)]);
  expect(receive).toHaveBeenCalledExactlyOnceWith(
    legacy.nip17.expectedRumor.content
  );
  expect(store.lastEventTimestamp).toBe(now);
  expect(filter()).toEqual(catchUpFilter);
  await listener.close();
  await nextTick();

  setActivePinia(createPinia());
  const restored = useNostrStore();
  const restoredReceive = vi
    .spyOn(restored, "parseMessageForEcash")
    .mockResolvedValue();
  restored.subscribeToNip17DirectMessages();
  const [, restoredFilter, restoredEvent] = subscribe.mock.calls[1];
  expect(restoredFilter()).toEqual({ ...catchUpFilter, since: now - 172800 });
  await restoredEvent(legacy.nip17.event);
  expect(restoredReceive).not.toHaveBeenCalled();
  expect(restored.lastEventTimestamp).toBe(
    legacy.nip17.expectedRumor.created_at
  );
});

it("preserves relay hints and the signed seal and unsigned rumor of a NIP-17 reply", async () => {
  const store = useNostrStore();
  wallet.seed.set(senderKey);
  const profile = nip19.nprofileEncode({ pubkey: recipient, relays: [hint] });
  await store.sendNip17DirectMessageToNprofile(profile, "Fixture reply");
  const [targets, wrap] = publish.mock.calls[0];
  expect(targets).toEqual([hint]);
  expect(wrap).toMatchObject({ kind: 1059, tags: [["p", recipient]] });
  expect(verifyEvent({ ...wrap })).toBe(true);
  expect(wrap.pubkey).not.toBe(getPublicKey(senderKey));

  // Read the reply using the two decryptions from the pre-migration receiver.
  const decrypt = (event: Event) =>
    JSON.parse(
      nip44.v2.decrypt(
        event.content,
        nip44.v2.utils.getConversationKey(recipientKey, event.pubkey)
      )
    );
  const seal = decrypt(wrap);
  expect(seal).toMatchObject({
    kind: 13,
    tags: [],
    pubkey: getPublicKey(senderKey),
  });
  expect(verifyEvent(seal)).toBe(true);
  const rumor = decrypt(seal);
  expect(rumor).toMatchObject({
    kind: 14,
    content: "Fixture reply",
    tags: [["p", recipient]],
    pubkey: seal.pubkey,
  });
  expect(rumor).not.toHaveProperty("sig");
  expect(rumor.id).toBe(getEventHash(rumor));
  for (const event of [wrap, seal]) {
    expect(event.created_at).toBeGreaterThanOrEqual(rumor.created_at - 172800);
    expect(event.created_at).toBeLessThanOrEqual(rumor.created_at);
  }

  wallet.seed.set(recipientKey);
  const receive = vi.spyOn(store, "parseMessageForEcash").mockResolvedValue();
  await store.subscribeToNip17DirectMessages();
  await subscribe.mock.calls[0][2](wrap);
  expect(receive).toHaveBeenCalledExactlyOnceWith("Fixture reply");

  const noHints = nip19.nprofileEncode({ pubkey: recipient, relays: [] });
  await store.sendNip17DirectMessageToNprofile(noHints, "Default relays");
  expect(publish.mock.calls[1][0]).toEqual([relay]);
});

it("replaces the wallet listener when relays change and closes it when disabled", async () => {
  const store = useNostrStore();
  const requests = usePRStore();
  store.startPaymentRequestListener();
  store.startPaymentRequestListener();
  expect(subscribe).toHaveBeenCalledOnce();
  store.relays = [hint];
  await nextTick();
  expect(close).toHaveBeenCalledOnce();
  expect(subscribe.mock.calls[1][0]).toEqual([hint]);
  requests.enablePaymentRequest = false;
  await nextTick();
  expect(close).toHaveBeenCalledTimes(2);
  expect(subscribe).toHaveBeenCalledTimes(2);
  requests.enablePaymentRequest = true;
  await nextTick();
  expect(subscribe).toHaveBeenCalledTimes(3);
  store.stopPaymentRequestListener();
  expect(close).toHaveBeenCalledTimes(3);
});

it("waits for the relay publish result before completing a NUT-18 delivery", async () => {
  const mint = "https://mint.example";
  const keysetId = "009a1f293253e41e";
  useMintsStore().mints = [
    { url: mint, keys: [], keysets: [{ id: keysetId, unit: "sat" }] } as any,
  ];
  const proof = {
    id: keysetId,
    amount: Amount.from(21),
    secret: "fixture",
    C: "02a9acc1e48c25eeeb9289b5031cc57da9fe72f3fe2861d264bdc074209b107ba2",
  };
  const token = getEncodedToken({ mint, unit: "sat", proofs: [proof] });
  const request = new PaymentRequest(
    [
      {
        type: PaymentRequestTransportType.NOSTR,
        target: nip19.nprofileEncode({ pubkey: recipient, relays: [hint] }),
      },
    ],
    "fixture-request",
    21,
    "sat"
  );
  let acknowledge!: () => void;
  publish.mockImplementationOnce(
    () =>
      new Promise<void>((resolve) => {
        acknowledge = resolve;
      })
  );
  const completed = vi.fn();
  const delivery = usePRStore().parseAndPayPaymentRequest(request, token);
  void delivery.then(completed);
  await vi.waitFor(() => expect(publish).toHaveBeenCalledOnce());
  expect(completed).not.toHaveBeenCalled();
  const payload = PaymentRequest.decodePayload(
    nip17.unwrapEvent(publish.mock.calls[0][1], recipientKey).content
  );
  expect(payload).toMatchObject({ id: "fixture-request", mint, unit: "sat" });
  acknowledge();
  await expect(delivery).resolves.toBe(true);

  publish.mockRejectedValueOnce(new Error("Fixture relay rejected the event"));
  await expect(
    usePRStore().parseAndPayPaymentRequest(request, token)
  ).rejects.toThrow("Could not publish NIP-17 event");
});
