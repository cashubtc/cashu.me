import "fake-indexeddb/auto";
import { createPinia, setActivePinia } from "pinia";
import { finalizeEvent, type EventTemplate } from "nostr-tools";
import { beforeEach, expect, it, vi } from "vitest";
import { nextTick } from "vue";
import { queryRelayEvents } from "src/js/nostr-relays";
import { useMintRecommendationsStore } from "src/stores/mintRecommendations";
import { useNostrUserStore } from "src/stores/nostrUser";

const { relays } = vi.hoisted(() => ({ relays: ["wss://relay.example/"] }));
vi.mock("src/stores/nostr", () => ({ useNostrStore: () => ({ relays }) }));
vi.mock("src/js/nostr-relays", () => ({ queryRelayEvents: vi.fn() }));

const mint = "https://mint.example";
const otherMint = "https://other-mint.example";
const key = new Uint8Array(32).fill(2);

function sign(
  event: Partial<EventTemplate> & Pick<EventTemplate, "kind" | "tags">
) {
  return finalizeEvent({ created_at: 1, content: "", ...event }, key);
}

beforeEach(() => {
  vi.resetAllMocks();
  localStorage.removeItem("cashu.nostrUser.pubkey");
  localStorage.removeItem("cashu.ndk.mintRecommendations");
  setActivePinia(createPinia());
});

it("uses the newest follows and keeps the saved list when relays have no event", async () => {
  const user = useNostrUserStore();
  await user.clearAllDatabases();
  const older = sign({ kind: 3, tags: [["p", "old-follow"]] });
  const newest = sign({
    kind: 3,
    created_at: 2,
    tags: [
      ["p", "new-follow"],
      ["p", "new-follow"],
    ],
  });
  user.setPubkey(newest.pubkey);
  vi.mocked(queryRelayEvents).mockResolvedValueOnce([newest, older, newest]);

  await user.fetchFollows();
  expect(queryRelayEvents).toHaveBeenCalledWith(relays, {
    kinds: [3],
    authors: [newest.pubkey],
    limit: 1,
  });
  expect(user.follows).toEqual(["new-follow"]);
  expect(user.getHop("new-follow")).toBe(1);

  vi.mocked(queryRelayEvents).mockResolvedValueOnce([]);
  await user.fetchFollows();
  expect(user.follows).toEqual(["new-follow"]);

  setActivePinia(createPinia());
  const reopened = useNostrUserStore();
  await reopened.ensureDbInitialized();
  expect(reopened.follows).toEqual(["new-follow"]);

  const unfollowed = sign({ kind: 3, created_at: 3, tags: [] });
  vi.mocked(queryRelayEvents).mockResolvedValueOnce([unfollowed]);
  await reopened.fetchFollows();
  expect(reopened.follows).toEqual([]);
});

it("uses cached follows only for the account that fetched them", async () => {
  const user = useNostrUserStore();
  await user.clearAllDatabases();
  const contacts = sign({ kind: 3, tags: [["p", "saved-follow"]] });
  user.setPubkey(contacts.pubkey);
  vi.mocked(queryRelayEvents).mockResolvedValueOnce([contacts]);
  await user.fetchFollows();
  expect(user.follows).toEqual(["saved-follow"]);

  user.setPubkey("another-account");
  expect(user.follows).toEqual([]);
  vi.mocked(queryRelayEvents).mockResolvedValueOnce([]);
  await user.fetchFollows();
  expect(user.follows).toEqual([]);

  await nextTick();
  setActivePinia(createPinia());
  const reopened = useNostrUserStore();
  await reopened.ensureDbInitialized();
  expect(reopened.pubkey).toBe("another-account");
  expect(reopened.follows).toEqual([]);
});

it("resumes a paused follow crawl using the saved checkpoint", async () => {
  const user = useNostrUserStore();
  await user.clearAllDatabases();
  user.setPubkey("source");
  await user.ensureDbInitialized();
  user.follows = ["first-follow", "second-follow"];
  vi.mocked(queryRelayEvents).mockImplementationOnce(async () => {
    user.cancelCrawl();
    return [];
  });
  await user.crawlWebOfTrust(2);
  expect(user.hasCrawlCheckpoint).toBe(true);

  setActivePinia(createPinia());
  const reopened = useNostrUserStore();
  await reopened.ensureDbInitialized();
  expect(reopened.hasCrawlCheckpoint).toBe(true);
  vi.mocked(queryRelayEvents).mockClear().mockResolvedValueOnce([]);

  await reopened.crawlWebOfTrust(2);
  expect(queryRelayEvents).toHaveBeenCalledExactlyOnceWith(relays, {
    kinds: [3],
    authors: ["second-follow"],
    limit: 1,
  });
  expect(reopened.hasCrawlCheckpoint).toBe(false);
});

it("uses the same current reviews for the legacy cache, ratings and totals", async () => {
  const store = useMintRecommendationsStore();
  await store.clearAllDatabases();
  const tags = [
    ["k", "38172"],
    ["d", "review"],
    ["u", mint],
  ];
  const old = sign({ kind: 38000, tags, content: "[1/5] Old" });
  const latest = sign({
    kind: 38000,
    created_at: 3,
    tags,
    content: "[5/5] Current",
  });
  const sameAuthor = sign({
    kind: 38000,
    created_at: 2,
    content: "[2/5] Another address",
    tags: [
      ["k", "38172"],
      ["d", "another"],
      ["u", mint],
      ["u", otherMint],
    ],
  });

  // Rows written by older versions are already keyed by event ID.
  await store.db!.reviews.bulkPut(
    [old, latest].map((event) => ({
      eventId: event.id,
      url: mint,
      pubkey: event.pubkey,
      created_at: event.created_at,
      rating: event === old ? 1 : 5,
      comment: event.content,
      raw: event,
    }))
  );
  setActivePinia(createPinia());
  const reopened = useMintRecommendationsStore();
  vi.mocked(queryRelayEvents).mockResolvedValueOnce([]);
  await reopened.fetchReviewsForUrl(mint);
  expect(await reopened.getReviewsForUrl(mint)).toMatchObject([
    { eventId: latest.id },
  ]);
  expect(reopened.getAverageForUrl(mint)).toBe(5);

  await reopened.handleReviewEvents([latest, sameAuthor, old]);
  expect(reopened.getCountForUrl(mint)).toBe(1);
  expect(reopened.getAverageForUrl(mint)).toBe(5);
  expect(await reopened.getReviewsForUrl(otherMint)).toMatchObject([
    { eventId: sameAuthor.id },
  ]);
  expect(await reopened.db!.reviews.get(latest.id)).toMatchObject({
    raw: latest,
  });
  store.db!.close();
  reopened.db!.close();
});

it("keeps the current mint announcement at each address", async () => {
  const store = useMintRecommendationsStore();
  await store.clearAllDatabases();
  const original = sign({
    kind: 38172,
    tags: [
      ["d", "listed-mint"],
      ["u", mint],
    ],
  });
  const updated = sign({
    kind: 38172,
    tags: [
      ["d", "listed-mint"],
      ["u", otherMint],
    ],
    created_at: 2,
  });
  const separate = sign({
    kind: 38172,
    tags: [
      ["d", "another-mint"],
      ["u", "https://third-mint.example"],
    ],
  });

  vi.mocked(queryRelayEvents).mockResolvedValueOnce([
    updated,
    original,
    separate,
    updated,
  ]);
  await store.fetchMintInfos();
  expect(await store.handleMintInfoEvents([original])).toEqual([]);
  expect(store.recommendations.map(({ url }) => url).sort()).toEqual([
    otherMint,
    "https://third-mint.example",
  ]);
  expect(await store.db!.infos.count()).toBe(2);
  store.db!.close();
});
