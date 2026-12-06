import { defineStore } from "pinia";
import { markRaw } from "vue";
import { compareEvents, type Event } from "nostr-tools";
import { queryRelayEvents, subscribeToRelayEvents } from "src/js/nostr-relays";
import { useNostrStore } from "src/stores/nostr";
import { useLocalStorage } from "@vueuse/core";
import Dexie from "dexie";

export type MintReview = {
  eventId: string;
  pubkey: string;
  created_at: number;
  rating: number | null;
  comment: string;
  raw: Event;
};

export type MintRecommendation = {
  url: string;
  reviewsCount: number;
  averageRating: number | null;
  info?: any;
  error?: boolean;
  lastHttpInfoFetchAt?: number; // unix seconds
};

function parseRatingAndComment(content: string): {
  rating: number | null;
  comment: string;
} {
  const m = content.match(/\s*\[(\d)\s*\/\s*5\]\s*(.*)$/s);
  if (!m) return { rating: null, comment: content || "" };
  const rating = parseInt(m[1], 10);
  const comment = (m[2] || "").trim();
  if (isNaN(rating) || rating < 1 || rating > 5)
    return { rating: null, comment };
  return { rating, comment };
}

function mintUrls(event: Event) {
  return event.tags
    .filter(([name, value]) => name === "u" && value?.startsWith("http"))
    .map(([, value]) => value);
}

function identifier(event: Event) {
  return event.tags.find(([name]) => name === "d")?.[1] ?? "";
}

function latestReviewsByMint(rows: ReviewRow[]) {
  const addresses = new Set<string>();
  const grouped = new Map<string, Map<string, MintReview>>();
  for (const { url, ...review } of rows.sort((a, b) =>
    compareEvents(a.raw, b.raw)
  )) {
    const address = `${review.pubkey}:${identifier(review.raw)}`;
    if (addresses.has(address)) continue;
    addresses.add(address);

    // Reviews are replaceable by address and each author contributes once per mint.
    for (const mintUrl of new Set([url, ...mintUrls(review.raw)])) {
      const authors = grouped.get(mintUrl) ?? new Map<string, MintReview>();
      if (!authors.has(review.pubkey)) authors.set(review.pubkey, review);
      grouped.set(mintUrl, authors);
    }
  }
  return new Map(
    [...grouped].map(([url, authors]) => [url, [...authors.values()].reverse()])
  );
}

function latestMintInfos(rows: InfoRow[]) {
  return new Map(
    rows
      .sort(
        (a, b) =>
          a.created_at - b.created_at ||
          (b.eventId ?? "").localeCompare(a.eventId ?? "")
      )
      .map((row) => [`${row.pubkey}:${row.d}`, row])
  );
}

export const useMintRecommendationsStore = defineStore("mintRecommendations", {
  state: () => ({
    // Dexie DB handle
    dbInitialized: false,
    dbHydrated: false,
    db: null as MintReviewsDB | null,
    // Minimal in-memory caches for UI
    urlReviews: new Map() as Map<string, MintReview[]>,
    httpInfoByUrl: new Map() as Map<string, any>,
    infoTimers: new Map() as Map<string, any>,
    inflightInfo: new Set() as Set<string>,
    infoTimeoutMs: 10000,
    httpInfoFetchIntervalSeconds: 60 * 60, // 1 hour
    // Aggregated list by URL (persisted)
    recommendations: useLocalStorage<MintRecommendation[]>(
      "cashu.ndk.mintRecommendations",
      []
    ),
  }),
  actions: {
    initDb: async function () {
      if (this.dbInitialized && this.db) return;
      this.db ??= markRaw(new MintReviewsDB());
      await this.db.open();
      this.dbInitialized = true;
    },
    ensureDbInitialized: async function () {
      if (!this.dbInitialized || !this.db) await this.initDb();
    },
    // Load all reviews from DB into a lightweight cache for instant UI and build aggregates
    hydrateFromDb: async function () {
      if (!this.dbHydrated) await this.rebuildAggregates();
    },
    fetchMintInfos: async function () {
      await this.hydrateFromDb();
      const events = await queryRelayEvents(useNostrStore().relays, {
        kinds: [38172],
        limit: 5000,
      });
      await this.handleMintInfoEvents(events);
    },
    fetchReviews: async function () {
      await this.hydrateFromDb();
      const events = await queryRelayEvents(useNostrStore().relays, {
        kinds: [38000],
        "#k": ["38172"],
        limit: 5000,
      });
      await this.handleReviewEvents(events);
    },
    fetchReviewsForUrl: async function (url: string) {
      try {
        if (!url || typeof url !== "string" || !url.startsWith("http")) return;
        await this.hydrateFromDb();
        const events = await queryRelayEvents(useNostrStore().relays, {
          kinds: [38000],
          "#k": ["38172"],
          "#u": [url],
          limit: 5000,
        });
        await this.handleReviewEvents(events);
      } catch {}
    },
    fetchMintInfoForUrl: async function (url: string) {
      try {
        if (!url || typeof url !== "string" || !url.startsWith("http")) return;
        await this.hydrateFromDb();
        const events = await queryRelayEvents(useNostrStore().relays, {
          kinds: [38172],
          "#u": [url],
          limit: 1000,
        });
        await this.handleMintInfoEvents(events);
      } catch {}
    },
    clearRecommendations: function () {
      this.recommendations.splice(0, this.recommendations.length);
    },
    clearDiscoveryCaches: async function () {
      try {
        await this.ensureDbInitialized();
        // Do NOT clear HTTP info; preserve last known info across reloads
      } catch {}
      this.inflightInfo.clear();
      this.infoTimers.forEach((t) => clearTimeout(t));
      this.infoTimers.clear();
      await this.rebuildAggregates();
    },
    setInfoTimeoutMs: function (ms: number) {
      this.infoTimeoutMs = ms;
    },
    discover: async function (): Promise<MintRecommendation[]> {
      await this.fetchMintInfos();
      await this.fetchReviews();
      return this.recommendations;
    },
    startSubscriptions: function () {
      const relays = useNostrStore().relays;
      const onSaveError = (error: unknown) =>
        console.error("Failed to save mint discovery event", error);
      const infos = subscribeToRelayEvents(
        relays,
        { kinds: [38172] },
        async (event) => {
          try {
            const urls = await this.handleMintInfoEvents([event]);
            if (urls.length)
              void this.scheduleHttpInfoFetches(
                urls,
                20,
                100,
                this.infoTimeoutMs
              );
          } catch (error) {
            onSaveError(error);
          }
        }
      );
      const reviews = subscribeToRelayEvents(
        relays,
        { kinds: [38000] },
        (event) => void this.handleReviewEvent(event).catch(onSaveError)
      );
      return {
        async close() {
          await Promise.all([infos.close(), reviews.close()]);
        },
      };
    },
    requestMintHttpInfo: async function (url: string, timeoutMs?: number) {
      try {
        await this.ensureDbInitialized();
        const existing = await (this.db as MintReviewsDB).httpInfo.get(url);
        const nowSec = Math.floor(Date.now() / 1000);
        const interval = this.httpInfoFetchIntervalSeconds || 0;
        const isFresh =
          !!existing &&
          !!existing.info &&
          !!existing.fetchedAt &&
          nowSec - existing.fetchedAt < interval;
        if (isFresh) {
          await this.rebuildAggregates();
          return;
        }
        if (this.inflightInfo.has(url)) return;
        this.inflightInfo.add(url);
        const ms = timeoutMs ?? this.infoTimeoutMs;
        const tempMint = { url, keys: [], keysets: [] } as any;
        const mod = await import("src/stores/mints");
        console.log("Fetching HTTP info for mint", url);
        // Start timeout timer only when we actually fire the HTTP request
        if (!this.infoTimers.has(url)) {
          const id = setTimeout(async () => {
            try {
              const existing = await (this.db as MintReviewsDB).httpInfo.get(
                url
              );
              const row: HttpInfoRow = {
                url,
                info: existing?.info ?? null,
                fetchedAt: Math.floor(Date.now() / 1000) ?? 0,
                error: false,
              };
              await (this.db as MintReviewsDB).httpInfo.put(row);
              void this.rebuildAggregates();
            } catch {}
            this.infoTimers.delete(url);
          }, ms);
          this.infoTimers.set(url, id);
        }
        const info = await new (mod as any).MintClass(tempMint).api.getInfo();
        console.log("HTTP info for mint", url, info.name);
        const row: HttpInfoRow = {
          url,
          info,
          fetchedAt: Math.floor(Date.now() / 1000),
          error: false,
        };
        // unset error in localstore too:
        await (this.db as MintReviewsDB).httpInfo.put(row);
        // Update in-memory cache only; do not persist info to localStorage
        this.httpInfoByUrl.set(url, info);
        // Rebuild aggregates to reflect fresh fetchedAt and clear error
        await this.rebuildAggregates();
        const t = this.infoTimers.get(url);
        if (t) clearTimeout(t);
        this.infoTimers.delete(url);
        // done
      } catch {
        console.log("Error fetching HTTP info for mint", url);
        // Immediately persist error state (do not wait for timer)
        try {
          const existing = await (this.db as MintReviewsDB).httpInfo.get(url);
          const nowSec = Math.floor(Date.now() / 1000);
          // Failure: keep existing info/fetchedAt if present, only set error
          const row: HttpInfoRow = {
            url,
            info: existing?.info ?? null,
            fetchedAt: existing?.fetchedAt ?? nowSec,
            error: true,
          };
          await (this.db as MintReviewsDB).httpInfo.put(row);
        } catch {}
        const t = this.infoTimers.get(url);
        if (t) clearTimeout(t);
        this.infoTimers.delete(url);
        await this.rebuildAggregates();
      } finally {
        this.inflightInfo.delete(url);
      }
    },
    scheduleHttpInfoFetches: async function (
      urls: string[],
      concurrency: number = 20,
      delayMs: number = 100,
      timeoutMs?: number
    ) {
      try {
        await this.ensureDbInitialized();
        const nowSec = Math.floor(Date.now() / 1000);
        const interval = this.httpInfoFetchIntervalSeconds || 0;
        const seen = new Set<string>();
        const toFetch: string[] = [];
        for (const u of urls) {
          if (typeof u !== "string" || !u.startsWith("http")) continue;
          if (seen.has(u)) continue;
          seen.add(u);
          // Skip if a fetch is already in-flight for this URL
          if (this.inflightInfo.has(u)) continue;
          const existing = await (this.db as MintReviewsDB).httpInfo.get(u);
          const fresh =
            !!existing &&
            !!existing.fetchedAt &&
            nowSec - existing.fetchedAt < interval;
          if (!fresh) toFetch.push(u);
        }
        if (!toFetch.length) return;
        let idx = 0;
        const delay = (ms: number) => new Promise((res) => setTimeout(res, ms));
        const worker = async () => {
          while (true) {
            const i = idx++;
            if (i >= toFetch.length) break;
            const u = toFetch[i];
            try {
              await this.requestMintHttpInfo(u, timeoutMs);
            } catch {}
            await delay(delayMs);
          }
        };
        const workers = Array.from(
          { length: Math.min(concurrency, toFetch.length) },
          () => worker()
        );
        await Promise.all(workers);
      } catch {}
    },
    refetchStaleHttpInfoForKnownMints: async function () {
      try {
        await this.ensureDbInitialized();
        const urls = this.recommendations.map((r) => r.url);
        await this.scheduleHttpInfoFetches(urls, 10, 100);
      } catch {}
    },
    // Expose getters for HTTP info from in-memory cache
    getHttpInfoForUrl: function (url: string): any | undefined {
      return this.httpInfoByUrl.get(url);
    },
    hasHttpInfo: function (url: string): boolean {
      return this.httpInfoByUrl.has(url);
    },
    handleMintInfoEvents: async function (events: Event[]) {
      const rows: InfoRow[] = [];
      for (const event of events) {
        const [url] = mintUrls(event);
        if (event.kind !== 38172 || !url) continue;
        let content: unknown;
        try {
          content = JSON.parse(event.content);
        } catch {}
        rows.push({
          url,
          pubkey: event.pubkey,
          d: identifier(event),
          content,
          created_at: event.created_at,
          eventId: event.id,
        });
      }
      if (!rows.length) return [];

      await this.ensureDbInitialized();
      const db = this.db as MintReviewsDB;
      const urls = await db.transaction("rw", db.infos, () =>
        db.infos.toArray().then((saved) => {
          const current = latestMintInfos(saved);
          const next = latestMintInfos([...current.values(), ...rows]);
          const changes: InfoRow[] = [];
          for (const [address, row] of next) {
            const existing = current.get(address);
            if (row !== existing && row.eventId !== existing?.eventId) {
              changes.push({ ...row, id: existing?.id });
            }
          }
          if (!changes.length) return [];
          return db.infos
            .bulkPut(changes)
            .then(() => changes.map(({ url }) => url));
        })
      );
      if (urls.length) await this.rebuildAggregates();
      return urls;
    },
    handleReviewEvent: async function (event: Event) {
      await this.handleReviewEvents([event]);
    },
    handleReviewEvents: async function (events: Event[]) {
      const rows: ReviewRow[] = [];
      for (const event of events) {
        if (
          event.kind !== 38000 ||
          event.tags.find(([name]) => name === "k")?.[1] !== "38172"
        )
          continue;
        const [url] = mintUrls(event);
        if (!url) continue;
        rows.push({
          eventId: event.id,
          url,
          pubkey: event.pubkey,
          created_at: event.created_at,
          ...parseRatingAndComment(event.content),
          raw: event,
        });
      }
      if (!rows.length) return;

      await this.ensureDbInitialized();
      await (this.db as MintReviewsDB).reviews.bulkPut(rows);
      await this.rebuildAggregates();
    },
    rebuildAggregates: async function () {
      try {
        await this.ensureDbInitialized();
        const db = this.db as MintReviewsDB;
        const [reviews, infos, httpRows] = await db.transaction(
          "r",
          db.reviews,
          db.infos,
          db.httpInfo,
          () =>
            Dexie.Promise.all([
              db.reviews.toArray(),
              db.infos.toArray(),
              db.httpInfo.toArray(),
            ])
        );
        const grouped = latestReviewsByMint(reviews);
        this.urlReviews = grouped;
        const urlSet = new Set(grouped.keys());
        for (const info of latestMintInfos(infos).values())
          urlSet.add(info.url);
        for (const row of httpRows) urlSet.add(row.url);

        const httpByUrl = new Map<string, HttpInfoRow>();
        // Refresh in-memory cache from Dexie and build quick lookups
        this.httpInfoByUrl.clear();
        for (const h of httpRows) {
          httpByUrl.set(h.url, h);
          if (h.info) this.httpInfoByUrl.set(h.url, h.info);
        }

        const recs: MintRecommendation[] = [];
        for (const url of urlSet) {
          const list = grouped.get(url) || [];
          const ratings = list
            .map((r) => r.rating)
            .filter((n): n is number => typeof n === "number");
          const avg = ratings.length
            ? ratings.reduce((a, b) => a + b, 0) / ratings.length
            : null;
          const http = httpByUrl.get(url);
          recs.push({
            url,
            reviewsCount: list.length,
            averageRating: avg,
            info: http?.info ?? undefined,
            error: !!http?.error || false,
            lastHttpInfoFetchAt: http?.fetchedAt ?? undefined,
          });
        }
        recs.sort(
          (a, b) =>
            b.reviewsCount - a.reviewsCount ||
            (b.averageRating || 0) - (a.averageRating || 0)
        );
        this.recommendations = recs;
        this.dbHydrated = true;
      } catch {}
    },
    getReviewsForUrl: async function (url: string): Promise<MintReview[]> {
      await this.hydrateFromDb();
      return this.urlReviews.get(url) ?? [];
    },
    getAverageForUrl: function (url: string): number | null {
      const rec = this.recommendations.find((r) => r.url === url);
      return rec ? rec.averageRating : null;
    },
    getCountForUrl: function (url: string): number {
      const rec = this.recommendations.find((r) => r.url === url);
      return rec ? rec.reviewsCount : 0;
    },
    clearAllDatabases: async function () {
      try {
        await this.ensureDbInitialized();
        await Promise.all([
          (this.db as MintReviewsDB).reviews.clear(),
          (this.db as MintReviewsDB).infos.clear(),
          (this.db as MintReviewsDB).httpInfo.clear(),
        ]);
      } catch {}
      this.urlReviews.clear();
      this.dbHydrated = false;
      await this.rebuildAggregates();
    },
  },
});

// Dexie DB
class MintReviewsDB extends Dexie {
  reviews!: Dexie.Table<ReviewRow, string>;
  infos!: Dexie.Table<InfoRow, number>;
  httpInfo!: Dexie.Table<HttpInfoRow, string>;
  constructor() {
    super("mintReviews");
    this.version(1).stores({
      reviews: "eventId, url, created_at",
    });
    this.version(2).stores({
      infos: "++id, url, created_at",
      httpInfo: "url",
    });
  }
}

type ReviewRow = MintReview & { url: string };

type InfoRow = {
  id?: number;
  eventId?: string;
  url: string;
  pubkey: string;
  d: string;
  content?: unknown;
  created_at: number;
};

type HttpInfoRow = {
  url: string;
  info: any | null;
  fetchedAt: number; // unix seconds
  error?: boolean;
};
