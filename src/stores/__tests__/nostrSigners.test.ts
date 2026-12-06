import { createPinia, setActivePinia } from "pinia";
import type { Event, EventTemplate, Filter } from "nostr-tools";
import { nextTick } from "vue";
import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  expect,
  it,
  vi,
} from "vitest";

const { walletSeed } = vi.hoisted(() => ({
  walletSeed: new Uint8Array(64).fill(1),
}));
vi.mock("src/stores/wallet", () => ({
  useWalletStore: () => ({ mnemonic: "fixture", seed: walletSeed }),
}));

const relay = "wss://signer.example/";
const otherRelay = "wss://default.example/";
const bunkerKey = new Uint8Array(32).fill(2);
const accountKey = new Uint8Array(32).fill(3);
const template: EventTemplate = {
  kind: 1,
  created_at: 1,
  tags: [],
  content: "Test message",
};
const storageKeys = [
  "pubkey",
  "signerType",
  "nip46Token",
  "nip46ClientKey",
  "privateKeySignerPrivateKey",
  "seedSignerPrivateKey",
  "seedSignerPublicKey",
].map((key) => `cashu.ndk.${key}`);

let nostr: typeof import("nostr-tools");
let ndk: typeof import("@nostr-dev-kit/ndk");
let store: typeof import("src/stores/nostr");

type RpcRequest = { id: string; method: string; params: string[] };

class LocalSignerRelay {
  sockets = new Set<RelaySocket>();
  requests: (RpcRequest & { client: string; url: string })[] = [];
  allowed = new Set<string>();
  modern = true;
  respond = true;
  onConnect?: () => Promise<void>;

  get key() {
    return this.modern ? bunkerKey : accountKey;
  }
  get pubkey() {
    return nostr.getPublicKey(this.key);
  }

  async handle(socket: RelaySocket, event: Event) {
    socket.receive(["OK", event.id, true, ""]);
    const legacy = this.modern
      ? undefined
      : new ndk.NDKPrivateKeySigner(nostr.utils.bytesToHex(this.key));
    const client = new ndk.NDKUser({ pubkey: event.pubkey });
    const conversation = nostr.nip44.v2.utils.getConversationKey(
      this.key,
      event.pubkey
    );
    const text = legacy
      ? await legacy.decrypt(client, event.content)
      : nostr.nip44.v2.decrypt(event.content, conversation);
    const request: RpcRequest = JSON.parse(text);
    this.requests.push({ ...request, client: event.pubkey, url: socket.url });
    if (!this.respond) return;

    const reply = async (result?: string, error?: string) => {
      const plain = JSON.stringify({ id: request.id, result, error });
      const content = legacy
        ? await legacy.encrypt(client, plain)
        : nostr.nip44.v2.encrypt(plain, conversation);
      const response = nostr.finalizeEvent(
        { kind: 24133, tags: [["p", event.pubkey]], content, created_at: 1 },
        this.key
      );
      for (const peer of this.sockets) peer.event(response);
    };
    if (request.method === "connect") {
      if (this.onConnect) {
        await reply("auth_url", "https://signer.example/approve");
        await this.onConnect();
      }
      this.allowed.add(event.pubkey);
      await reply("ack");
    } else if (!this.allowed.has(event.pubkey)) {
      await reply(undefined, "Unknown client");
    } else if (request.method === "get_public_key") {
      await reply(nostr.getPublicKey(accountKey));
    } else if (request.method === "sign_event") {
      const draft = JSON.parse(request.params[0]);
      if (legacy) {
        const signed = new ndk.NDKEvent(undefined, draft);
        await signed.sign(legacy);
        await reply(JSON.stringify(signed.rawEvent()));
      } else {
        await reply(JSON.stringify(nostr.finalizeEvent(draft, accountKey)));
      }
    }
  }
}

let fixture: LocalSignerRelay;

class RelaySocket {
  static CLOSED = 3;
  static CLOSING = 2;
  readyState = 0;
  onopen: (() => void) | null = null;
  onmessage: ((message: { data: string }) => void) | null = null;
  filters = new Map<string, Filter>();
  relay = fixture;

  constructor(readonly url: string) {
    this.relay.sockets.add(this);
    setTimeout(() => {
      if (this.readyState === RelaySocket.CLOSED) return;
      this.readyState = 1;
      this.onopen?.();
    }, 0);
  }
  close() {
    this.readyState = RelaySocket.CLOSED;
    this.relay.sockets.delete(this);
  }
  send(message: string) {
    const frame = JSON.parse(message) as
      | ["EVENT", Event]
      | ["REQ", string, Filter]
      | ["CLOSE", string];
    switch (frame[0]) {
      case "REQ":
        this.filters.set(frame[1], frame[2]);
        this.receive(["EOSE", frame[1]]);
        break;
      case "CLOSE":
        this.filters.delete(frame[1]);
        break;
      case "EVENT":
        void this.relay.handle(this, frame[1]);
        break;
    }
  }
  receive(frame: unknown[]) {
    this.onmessage?.({ data: JSON.stringify(frame) });
  }
  event(event: Event) {
    for (const [id, filter] of this.filters) {
      if (nostr.matchFilter(filter, event)) this.receive(["EVENT", id, event]);
    }
  }
}

beforeAll(async () => {
  vi.stubGlobal("WebSocket", RelaySocket);
  nostr = await import("nostr-tools");
  ndk = await import("@nostr-dev-kit/ndk");
  store = await import("src/stores/nostr");
});

beforeEach(() => {
  for (const key of [...storageKeys, "cashu.nostr.relays"])
    localStorage.removeItem(key);
  setActivePinia(createPinia());
  fixture = new LocalSignerRelay();
  store.useNostrStore().relays = [relay];
});

afterEach(async () => {
  await store.useNostrStore().signer?.close?.();
  await nextTick();
  vi.useRealTimers();
  vi.restoreAllMocks();
  Reflect.deleteProperty(window, "nostr");
});

afterAll(() => vi.unstubAllGlobals());

it("preserves the seed identity and signs with a newly imported or saved private key", async () => {
  const user = store.useNostrStore();
  const seedKey = walletSeed.slice(0, 32);
  for (const key of [seedKey, accountKey]) {
    const old = new ndk.NDKPrivateKeySigner(nostr.utils.bytesToHex(key));
    const expectedPubkey = (await old.user()).pubkey;
    const previous = new ndk.NDKEvent(undefined, template);
    await previous.sign(old);
    expect(nostr.verifyEvent(previous.rawEvent() as Event)).toBe(true);
    if (key === seedKey) await user.initWalletSeedPrivateKeySigner();
    else await user.initPrivateKeySigner(nostr.nip19.nsecEncode(key));
    expect(user.pubkey).toBe(expectedPubkey);
    const signed = await user.signer!.signEvent(template);
    expect(signed.id).toBe(previous.id);
    expect(nostr.verifyEvent(signed)).toBe(true);
  }

  await nextTick();
  setActivePinia(createPinia());
  const restored = store.useNostrStore();
  await restored.initSignerIfNotSet();
  expect(restored.signerType).toBe(store.SignerType.PRIVATEKEY);
  expect((await restored.signer!.signEvent(template)).pubkey).toBe(
    nostr.getPublicKey(accountKey)
  );
  await restored.resetPrivateKeySigner();
  expect(restored.pubkey).toBe(nostr.getPublicKey(seedKey));
});

it("delegates to NIP-07, keeps the selected account on denial, and switches back to seed", async () => {
  const user = store.useNostrStore();
  vi.useFakeTimers();
  const available = user.checkNip07Signer();
  await vi.advanceTimersByTimeAsync(1000);
  await expect(available).resolves.toBe(false);
  vi.useRealTimers();
  await user.initWalletSeedPrivateKeySigner();
  const seedSigner = user.signer;
  const extension = {
    getPublicKey: vi.fn(async () => nostr.getPublicKey(accountKey)),
    signEvent: vi.fn(async (draft: EventTemplate) =>
      nostr.finalizeEvent(draft, accountKey)
    ),
  };
  Object.defineProperty(window, "nostr", {
    configurable: true,
    value: extension,
  });
  extension.getPublicKey.mockRejectedValueOnce(new Error("Permission denied"));
  await expect(user.initNip07Signer()).rejects.toThrow("Permission denied");
  expect(user.signer).toBe(seedSigner);
  await expect(user.checkNip07Signer()).resolves.toBe(true);
  await user.initNip07Signer();
  const extensionSigner = user.signer;
  vi.spyOn(ndk.default.prototype, "connect").mockResolvedValue(undefined);
  user.initNdkReadOnly();
  expect(user.signer).toBe(extensionSigner);
  const signed = await user.signer!.signEvent(template);
  expect(extension.signEvent).toHaveBeenCalledWith(template);
  expect(signed.pubkey).toBe(nostr.getPublicKey(accountKey));
  expect(nostr.verifyEvent(signed)).toBe(true);
  extension.signEvent.mockRejectedValueOnce(new Error("Signature denied"));
  await expect(user.signer!.signEvent(template)).rejects.toThrow(
    "Signature denied"
  );
  await user.initWalletSeedPrivateKeySigner();
  expect(user.signerType).toBe(store.SignerType.SEED);
});

it("authorizes a bunker before selecting its account and restores that client after reload", async () => {
  const user = store.useNostrStore();
  await user.initWalletSeedPrivateKeySigner();
  const pubkey = user.pubkey;
  const popup = vi.spyOn(window, "open").mockReturnValue(null);
  let authorize!: () => void;
  const authorization = new Promise<void>((resolve) => {
    authorize = resolve;
  });
  fixture.onConnect = () => authorization;
  const token = `bunker://${fixture.pubkey}?relay=${encodeURIComponent(
    relay
  )}&secret=pair-once`;
  const ready = user.initNip46Signer(token);
  await vi.waitFor(() =>
    expect(popup).toHaveBeenCalledWith(
      "https://signer.example/approve",
      "auth",
      "width=600,height=600,noopener"
    )
  );
  expect(user.pubkey).toBe(pubkey);
  expect(user.nip46Token).toBe("");

  authorize();
  await expect(ready).resolves.toBe(true);
  expect(user.pubkey).toBe(nostr.getPublicKey(accountKey));
  expect(user.pubkey).not.toBe(fixture.pubkey);
  expect(fixture.requests[0].params.slice(0, 2)).toEqual([
    fixture.pubkey,
    "pair-once",
  ]);
  expect(nostr.verifyEvent(await user.signer!.signEvent(template))).toBe(true);

  await nextTick();
  await user.signer!.close!();
  setActivePinia(createPinia());
  const restored = store.useNostrStore();
  await restored.initSignerIfNotSet();
  expect(restored.pubkey).toBe(user.pubkey);
  expect(
    fixture.requests.filter(({ method }) => method === "connect")
  ).toHaveLength(1);
  expect(new Set(fixture.requests.map(({ client }) => client)).size).toBe(1);
  await restored.resetNip46Signer();
  expect(restored.nip46Token).toBe("");
  expect(restored.nip46ClientKey).toBe("");
  expect(fixture.sockets.size).toBe(0);
});

it.each(["hex", "npub", "hex#token", "npub#token", "nip05"])(
  "connects to a saved legacy %s signer over NIP-04",
  async (format) => {
    fixture.modern = false;
    const identifier = format.startsWith("npub")
      ? nostr.nip19.npubEncode(fixture.pubkey)
      : fixture.pubkey;
    const token = format.includes("#") ? "legacy-token" : "";
    let connection = token ? `${identifier}#${token}` : identifier;
    if (format === "nip05") {
      connection = "test@signer.example";
      vi.spyOn(globalThis, "fetch").mockResolvedValue(
        new Response(
          JSON.stringify({
            names: { test: fixture.pubkey },
            nip46: { [fixture.pubkey]: [relay] },
          })
        )
      );
    }
    await nextTick();
    localStorage.setItem("cashu.ndk.signerType", store.SignerType.NIP46);
    localStorage.setItem("cashu.ndk.nip46Token", connection);
    setActivePinia(createPinia());
    const user = store.useNostrStore();
    if (format === "nip05") user.relays = [otherRelay];
    await user.initSignerIfNotSet();
    expect(user.pubkey).toBe(fixture.pubkey);
    expect(fixture.requests[0]).toMatchObject({
      method: "connect",
      params: token ? [fixture.pubkey, token] : [fixture.pubkey],
      url: relay,
    });
    expect(nostr.verifyEvent(await user.signer!.signEvent(template))).toBe(
      true
    );
    await user.resetNip46Signer();
    expect(fixture.sockets.size).toBe(0);
  }
);

it("cancels a pending remote selection and closes a timed-out connection", async () => {
  vi.useFakeTimers();
  fixture.respond = false;
  const user = store.useNostrStore();
  await user.initWalletSeedPrivateKeySigner();
  const prompt = vi.spyOn(window, "prompt").mockReturnValue(null);
  await expect(user.initNip46Signer()).resolves.toBe(false);
  expect(prompt).toHaveBeenCalledOnce();
  const token = `bunker://${fixture.pubkey}?relay=${encodeURIComponent(relay)}`;
  const cancelled = user.initNip46Signer(token);
  await vi.advanceTimersByTimeAsync(1);
  expect(fixture.requests).toHaveLength(1);
  await user.resetNip46Signer();
  await expect(cancelled).resolves.toBe(false);
  expect(fixture.sockets.size).toBe(0);

  const timedOut = expect(user.initNip46Signer(token)).rejects.toThrow(
    /timeout/i
  );
  await vi.advanceTimersByTimeAsync(30_001);
  await timedOut;
  expect(user.signerType).toBe(store.SignerType.SEED);
  expect(user.nip46Token).toBe("");
  expect(fixture.sockets.size).toBe(0);
});
