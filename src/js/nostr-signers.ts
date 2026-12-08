import {
  SimplePool,
  finalizeEvent,
  getEventHash,
  getPublicKey,
  nip04,
  nip05,
  nip19,
  utils,
  verifyEvent,
  type Event,
  type EventTemplate,
} from "nostr-tools";
import {
  BunkerSigner,
  parseBunkerInput,
  type BunkerPointer,
} from "nostr-tools/nip46";

export interface NostrSigner {
  getPublicKey(): Promise<string>;
  signEvent(event: EventTemplate): Promise<Event>;
}

export type NostrSignerSession = NostrSigner & { close?(): Promise<void> };

export function createLocalNostrSigner(key: Uint8Array): NostrSigner {
  const pubkey = getPublicKey(key);
  return {
    async getPublicKey() {
      return pubkey;
    },
    async signEvent(event) {
      return finalizeEvent(event, key);
    },
  };
}

export async function getNip07Signer(): Promise<NostrSigner> {
  const browser = window as Window & { nostr?: NostrSigner };
  for (let attempt = 0; attempt < 10 && !browser.nostr; attempt++) {
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  const extension = browser.nostr;
  if (!extension) throw new Error("NIP-07 extension not available");
  return {
    getPublicKey: () => extension.getPublicKey(),
    signEvent: (event) => extension.signEvent(event),
  };
}

const NOSTR_CONNECT_KIND = 24133;
const REQUEST_TIMEOUT_MS = 30_000;
const AUTH_TIMEOUT_MS = 300_000;

async function parseLegacyConnection(
  input: string,
  relays: string[],
  signal: AbortSignal
): Promise<BunkerPointer | null> {
  const [identifier, secret = null] = input.split("#");
  if (identifier.startsWith("npub")) {
    const decoded = nip19.decode(identifier);
    if (decoded.type === "npub")
      return { pubkey: decoded.data, secret, relays };
  }
  if (utils.isHex32(identifier)) return { pubkey: identifier, secret, relays };

  const nip05Name = identifier.match(nip05.NIP05_REGEX);
  if (!nip05Name || secret || !identifier.includes(".")) return null;
  const [, name = "_", domain] = nip05Name;
  const url = new URL(`https://${domain}/.well-known/nostr.json`);
  url.searchParams.set("name", name);
  const response = await fetch(url, { signal, redirect: "error" });
  if (!response.ok) return null;
  const profile = await response.json();
  const pubkey = profile.names?.[name.toLowerCase()];
  if (!pubkey || !utils.isHex32(pubkey)) return null;
  return {
    pubkey,
    secret: null,
    relays: profile.nip46?.[pubkey]?.length ? profile.nip46[pubkey] : relays,
  };
}

type LegacyResponse = { id: string; result?: string; error?: string };

// Existing connection strings use NIP-04 and identify the signing account.
function createLegacyNip46Signer(
  pointer: BunkerPointer,
  key: Uint8Array,
  pool: SimplePool,
  onAuth: (url: string) => void
) {
  const pending = new Map<string, (response: LegacyResponse) => void>();
  const subscription = pool.subscribeMany(
    pointer.relays,
    {
      kinds: [NOSTR_CONNECT_KIND, NOSTR_CONNECT_KIND + 1],
      authors: [pointer.pubkey],
      "#p": [getPublicKey(key)],
      limit: 0,
    },
    {
      onevent(event) {
        let response: LegacyResponse;
        try {
          response = JSON.parse(
            nip04.decrypt(key, pointer.pubkey, event.content)
          );
        } catch {
          return;
        }
        pending.get(response?.id)?.(response);
      },
    }
  );

  let closed = false;
  async function request(method: string, params: string[]) {
    if (closed) throw new Error("Remote signer connection closed");
    const id = crypto.randomUUID();
    const event = finalizeEvent(
      {
        kind: NOSTR_CONNECT_KIND,
        created_at: Math.floor(Date.now() / 1000),
        tags: [["p", pointer.pubkey]],
        content: await nip04.encrypt(
          key,
          pointer.pubkey,
          JSON.stringify({ id, method, params })
        ),
      },
      key
    );
    if (closed) throw new Error("Remote signer connection closed");
    return new Promise<string>((resolve, reject) => {
      const onTimeout = () =>
        finish({ id, error: `Remote signer timed out waiting for ${method}` });
      let timer = setTimeout(onTimeout, REQUEST_TIMEOUT_MS);
      function finish({ result, error }: LegacyResponse) {
        clearTimeout(timer);
        if (result === "auth_url" && error) {
          timer = setTimeout(onTimeout, AUTH_TIMEOUT_MS);
          onAuth(error);
          return;
        }
        pending.delete(id);
        if (error || result === undefined)
          reject(new Error(error ?? "Remote signer returned no result"));
        else resolve(result);
      }
      pending.set(id, finish);
      Promise.any(pool.publish(pointer.relays, event)).catch(() => {
        pending.get(id)?.({
          id,
          error: "Could not send request to remote signer",
        });
      });
    });
  }

  return {
    async connect(resuming: boolean) {
      const params = [pointer.pubkey];
      if (!resuming && pointer.secret) params.push(pointer.secret);
      if ((await request("connect", params)) !== "ack")
        throw new Error("Remote signer declined the connection");
    },
    async getPublicKey() {
      return pointer.pubkey;
    },
    async signEvent(event: EventTemplate): Promise<Event> {
      const unsigned = { ...event, pubkey: pointer.pubkey };
      const result = await request("sign_event", [
        JSON.stringify({ ...unsigned, id: getEventHash(unsigned) }),
      ]);
      const signed: Event = JSON.parse(result);
      if (!verifyEvent(signed))
        throw new Error("Remote signer returned an invalid event");
      return signed;
    },
    async close() {
      closed = true;
      for (const [id, finish] of pending)
        finish({ id, error: "Remote signer connection closed" });
      await subscription.close();
    },
  };
}

export async function connectNip46Signer(
  input: string,
  relays: string[],
  key: Uint8Array,
  resuming: boolean,
  signal: AbortSignal,
  onAuth: (url: string) => void
): Promise<{ signer: NostrSignerSession; pubkey: string }> {
  const modern = input.startsWith("bunker://");
  const pointer = modern
    ? await parseBunkerInput(input)
    : await parseLegacyConnection(input, relays, signal);
  if (signal.aborted) throw signal.reason;
  if (!pointer?.relays.length)
    throw new Error("Invalid NIP-46 connection string or missing relays");

  const pool = new SimplePool({ enableReconnect: true });
  const remote = modern
    ? BunkerSigner.fromBunker(key, pointer, { pool, onauth: onAuth })
    : createLegacyNip46Signer(pointer, key, pool, onAuth);
  let closing: Promise<void> | undefined;
  const close = () =>
    (closing ??= remote.close().finally(() => pool.destroy()));
  signal.addEventListener("abort", close, { once: true });
  try {
    // A returning bunker client is already authorized and may have used a one-time secret.
    if (remote instanceof BunkerSigner) {
      if (!resuming) await remote.connect({ name: "Cashu.me" });
    } else {
      await remote.connect(resuming);
    }
    const pubkey = await remote.getPublicKey();
    if (signal.aborted) throw signal.reason;
    if (!utils.isHex32(pubkey))
      throw new Error("Invalid remote signer account key");
    return {
      pubkey,
      signer: {
        getPublicKey: () => remote.getPublicKey(),
        signEvent: (event) => remote.signEvent(event),
        close,
      },
    };
  } catch (error) {
    await close();
    throw error;
  } finally {
    signal.removeEventListener("abort", close);
  }
}
