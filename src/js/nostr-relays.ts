import {
  SimplePool,
  sortEvents,
  utils,
  type Event,
  type Filter,
} from "nostr-tools";

export type NostrProfile = {
  name?: string;
  display_name?: string;
  picture?: string;
  image?: string;
  about?: string;
  nip05?: string;
  lud16?: string;
};

const pool = new SimplePool();

function relayUrls(relays: readonly string[]): string[] {
  const urls = new Set<string>();
  for (const relay of relays) {
    try {
      urls.add(utils.normalizeURL(relay));
    } catch {
      // Keep using the other relays when a saved URL or hint is malformed.
    }
  }
  return [...urls];
}

export async function queryRelayEvents(
  relays: readonly string[],
  filter: Filter
) {
  const urls = relayUrls(relays);
  return urls.length ? pool.querySync(urls, filter) : [];
}

export function subscribeToRelayEvents(
  relays: readonly string[],
  filter: Filter,
  onevent: (event: Event) => void,
  oneose?: () => void
) {
  const livePool = new SimplePool({ enableReconnect: true });
  // Reconnect advances each relay's `since` filter independently.
  const requests = relayUrls(relays).map((url) => ({
    url,
    filter: { ...filter },
  }));
  let closing: Promise<void> | undefined;
  const subscription = livePool.subscribeMap(requests, {
    onevent(event) {
      if (!closing) onevent(event);
    },
    oneose() {
      if (!closing) oneose?.();
    },
  });

  // The feature closes this handle before replacing its listener or disabling it.
  return {
    close() {
      return (closing ??= Promise.resolve(subscription.close()).then(() =>
        livePool.destroy()
      ));
    },
  };
}

export function subscribeToBackdatedRelayEvents(
  relays: readonly string[],
  filter: () => Filter,
  onevent: (event: Event) => void
) {
  // Backdated events need the full receive window when a relay reconnects.
  const livePool = new SimplePool();
  let closing: Promise<void> | undefined;
  const stops = relayUrls(relays).map((url) => {
    let retry: ReturnType<typeof setTimeout> | undefined;
    const subscribe = () =>
      livePool.subscribeMany([url], filter(), {
        onevent(event) {
          if (!closing) onevent(event);
        },
        onclose() {
          if (!closing) {
            retry = setTimeout(() => {
              subscription = subscribe();
            }, 10_000);
          }
        },
      });
    let subscription = subscribe();
    return () => {
      clearTimeout(retry);
      return subscription.close();
    };
  });

  return {
    close() {
      return (closing ??= Promise.all(stops.map((stop) => stop())).then(() =>
        livePool.destroy()
      ));
    },
  };
}

export async function publishRelayEvent(
  relays: readonly string[],
  event: Event
) {
  await Promise.any(pool.publish(relayUrls(relays), event));
}

export async function fetchNostrProfile(
  relays: readonly string[],
  pubkey: string
): Promise<NostrProfile | null> {
  const events = await queryRelayEvents(relays, {
    kinds: [0],
    authors: [pubkey],
    limit: 1,
  });
  const [latest] = sortEvents(events);
  if (!latest) return null;

  try {
    const profile = JSON.parse(latest.content);
    return profile && typeof profile === "object" && !Array.isArray(profile)
      ? profile
      : null;
  } catch {
    return null;
  }
}
