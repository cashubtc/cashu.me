import type { WebSocketRoute } from "@playwright/test";
import {
  finalizeEvent,
  getPublicKey,
  matchFilter,
  type Filter,
  type EventTemplate,
} from "nostr-tools";
import { expect, test } from "../fixtures/test";

const mintUrl = "https://mint.example";
const relayHosts = ["first.example", "second.example"];
const key = new Uint8Array(32).fill(3);

function sign(event: EventTemplate) {
  return finalizeEvent(event, key);
}

test("discovers live reviews, reopens cached ratings, and prefills the current review", async ({
  page,
}) => {
  const tags = [
    ["d", "review"],
    ["k", "38172"],
    ["u", mintUrl, "cashu"],
  ];
  const original = sign({
    kind: 38000,
    tags,
    created_at: 1,
    content: "[1/5] Original review",
  });
  const middle = sign({
    kind: 38000,
    tags,
    created_at: 2,
    content: "[3/5] Earlier edit",
  });
  const latest = sign({
    kind: 38000,
    tags,
    created_at: 3,
    content: "[5/5] Current review",
  });
  const invalid = sign({
    kind: 38000,
    tags,
    created_at: 4,
    content: "[1/5] Invalid signature",
  });
  const mint = sign({
    kind: 38172,
    tags: [
      ["d", "mint"],
      ["u", mintUrl, "cashu"],
    ],
    created_at: 1,
    content: "",
  });
  const oldProfile = sign({
    kind: 0,
    tags: [],
    created_at: 1,
    content: '{"name":"Old profile"}',
  });
  const profile = sign({
    kind: 0,
    tags: [],
    created_at: 2,
    content: '{"display_name":"Fixture Reviewer"}',
  });
  const malformed = sign({ kind: 0, tags: [], created_at: 3, content: "{" });
  const olderFollows = sign({ kind: 3, tags: [], created_at: 1, content: "" });
  const follows = sign({
    kind: 3,
    tags: [["p", getPublicKey(new Uint8Array(32).fill(4))]],
    created_at: 2,
    content: "",
  });
  let history = [middle, original];
  let profiles = [profile, oldProfile];
  const followLists = [follows, olderFollows];
  let online = true;
  const connected = new Set<WebSocketRoute>();
  const live = new Map<WebSocketRoute, { id: string; kind: number }>();

  await page.addInitScript(
    ({ relays, pubkey }) => {
      localStorage.setItem("cashu.nostr.relays", JSON.stringify(relays));
      localStorage.setItem("cashu.ndk.pubkey", pubkey);
    },
    {
      relays: relayHosts.map((host) => `wss://${host}/`),
      pubkey: profile.pubkey,
    }
  );
  await page.route("**/*", (route) => {
    const url = new URL(route.request().url());
    if (url.hostname === "127.0.0.1" || url.hostname === "localhost")
      return route.continue();
    return route.abort("blockedbyclient");
  });
  await page.route(`${mintUrl}/v1/info`, (route) =>
    route.fulfill({
      json: { name: "Fixture Mint", version: "fixture/1.0", nuts: {} },
    })
  );
  await page.routeWebSocket("wss://**/*", (socket) => {
    const relayIndex = relayHosts.indexOf(new URL(socket.url()).hostname);
    if (!online || relayIndex < 0) {
      socket.close();
      return;
    }
    connected.add(socket);
    socket.onClose(() => {
      connected.delete(socket);
      live.delete(socket);
    });
    socket.onMessage((message) => {
      const [type, id, filter] = JSON.parse(message.toString()) as [
        string,
        string,
        Filter
      ];
      if (type === "CLOSE" && live.get(socket)?.id === id) live.delete(socket);
      if (type !== "REQ") return;
      const [kind] = filter.kinds ?? [];
      if (filter.limit === undefined && (kind === 38172 || kind === 38000))
        live.set(socket, { id, kind });
      const stored = [
        mint,
        ...history,
        profiles[relayIndex],
        followLists[relayIndex],
      ];
      for (const event of stored) {
        if (matchFilter(filter, event))
          socket.send(JSON.stringify(["EVENT", id, event]));
      }
      socket.send(JSON.stringify(["EOSE", id]));
    });
  });

  await page.goto("/discoverMints");
  const card = page.locator(".mint-card").filter({ hasText: "Fixture Mint" });
  await expect(card).toContainText("3.0 · 1");
  await expect.poll(() => live.size).toBe(4);
  for (const [socket, { id, kind }] of live) {
    if (kind !== 38000) continue;
    socket.send(JSON.stringify(["EVENT", id, latest]));
    socket.send(
      JSON.stringify(["EVENT", id, { ...invalid, content: "Altered event" }])
    );
  }
  await expect(card).toContainText("5.0 · 1");

  await card.getByText("reviews", { exact: true }).click();
  await expect.poll(() => live.size).toBe(0);
  const review = page.locator(".review-item");
  await expect(review).toHaveCount(1);
  await expect(review).toContainText("Current review");
  await expect(review).toContainText("Fixture Reviewer");

  await page.goBack();
  await expect(card).toContainText("5.0 · 1");
  await expect.poll(() => live.size).toBe(4);

  // A malformed newer profile leaves the usable profile in the session cache.
  profiles = [malformed, oldProfile];
  await card.getByText("reviews", { exact: true }).click();
  await expect(review).toContainText("Fixture Reviewer");
  await expect.poll(() => live.size).toBe(0);
  await page.goBack();
  await expect(card).toContainText("5.0 · 1");

  online = false;
  for (const socket of connected) socket.close();
  await card.getByText("reviews", { exact: true }).click();
  await expect(review).toContainText("Current review");
  await expect(review).toContainText("Fixture Reviewer");

  online = true;
  history = [latest, original];
  profiles = [profile, oldProfile];
  await page.goto(`/createreview?mintUrl=${encodeURIComponent(mintUrl)}`);
  await expect(page.locator("textarea")).toHaveValue("Current review");
  await expect(page.locator(".publisher-info")).toContainText(
    "Fixture Reviewer"
  );
  await expect(page.locator(".submit-btn")).toBeEnabled();

  await page.goto("/settings/nostr");
  await expect(
    page.getByText("Known pubkeys: 1", { exact: true })
  ).toBeVisible();
});
