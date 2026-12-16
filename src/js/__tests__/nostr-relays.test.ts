import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Event, EventTemplate, Filter } from "nostr-tools";

const firstRelay = "wss://first.example/";
const secondRelay = "wss://second.example/";
const syntheticKey = new Uint8Array(32).fill(1);
const notes = { kinds: [1] };
let finalizeEvent: typeof import("nostr-tools").finalizeEvent;

function signedEvent(overrides: Partial<EventTemplate> = {}): Event {
  return finalizeEvent(
    { kind: 1, created_at: 100, content: "Test note", tags: [], ...overrides },
    syntheticKey
  );
}

type ClientFrame =
  | ["REQ", string, Filter]
  | ["CLOSE", string]
  | ["EVENT", Event];
type RelayFrame =
  | ["EVENT", string, Event]
  | ["EOSE", string]
  | ["OK", string, boolean, string];

class RelaySocket {
  static CLOSING = 2;
  static CLOSED = 3;
  static sockets = new Map<string, RelaySocket>();

  readyState = 0;
  onopen: (() => void) | null = null;
  onclose: ((event: CloseEvent) => void) | null = null;
  onmessage: ((message: { data: string }) => void) | null = null;
  sent: ClientFrame[] = [];

  constructor(url: string) {
    RelaySocket.sockets.set(url, this);
  }

  open() {
    this.readyState = 1;
    this.onopen?.();
  }

  close() {
    this.readyState = RelaySocket.CLOSED;
  }

  disconnect() {
    this.close();
    this.onclose?.(new CloseEvent("close"));
  }

  send(message: string) {
    this.sent.push(JSON.parse(message));
  }

  receive(...frame: RelayFrame) {
    this.onmessage?.({ data: JSON.stringify(frame) });
  }

  get request() {
    const frame = this.sent.find((message) => message[0] === "REQ");
    if (!frame) throw new Error("No REQ frame");
    return frame;
  }

  event(event: Event) {
    this.receive("EVENT", this.request[1], event);
  }

  eose() {
    this.receive("EOSE", this.request[1]);
  }
}

async function openRelay(url: string) {
  const socket = RelaySocket.sockets.get(url);
  if (!socket) throw new Error("No socket for test relay");
  socket.open();
  await vi.advanceTimersByTimeAsync(0);
  return socket;
}

describe("Nostr relays", () => {
  let relays: typeof import("src/js/nostr-relays");

  beforeEach(async () => {
    vi.useFakeTimers();
    vi.resetModules();
    vi.stubGlobal("WebSocket", RelaySocket);
    ({ finalizeEvent } = await import("nostr-tools"));
    relays = await import("src/js/nostr-relays");
  });

  afterEach(() => {
    RelaySocket.sockets.clear();
    vi.clearAllTimers();
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("collects unique events until EOSE and closes the queries", async () => {
    const result = relays.queryRelayEvents(
      [firstRelay, "wss://[", secondRelay],
      notes
    );
    const settled = vi.fn();
    void result.then(settled);
    const first = await openRelay(firstRelay);
    const second = await openRelay(secondRelay);
    const note = signedEvent();

    first.event(note);
    first.eose();
    await vi.advanceTimersByTimeAsync(0);
    expect(settled).not.toHaveBeenCalled();
    second.event(note);
    second.eose();

    await expect(result).resolves.toMatchObject([note]);
    expect(first.sent).toContainEqual(["CLOSE", first.request[1]]);
    expect(second.sent).toContainEqual(["CLOSE", second.request[1]]);
  });

  it("closes a query when a connected relay never sends EOSE", async () => {
    const result = relays.queryRelayEvents([firstRelay], notes);
    const relay = await openRelay(firstRelay);
    const note = signedEvent();
    relay.event(note);

    await vi.advanceTimersByTimeAsync(4_400);

    await expect(result).resolves.toMatchObject([note]);
    expect(relay.sent).toContainEqual(["CLOSE", relay.request[1]]);
  });

  it("returns the available events when another relay never connects", async () => {
    const result = relays.queryRelayEvents([firstRelay, secondRelay], notes);
    const relay = await openRelay(firstRelay);
    const note = signedEvent();
    relay.event(note);
    relay.eose();

    await vi.advanceTimersByTimeAsync(3_000);

    await expect(result).resolves.toMatchObject([note]);
    expect(relay.sent).toContainEqual(["CLOSE", relay.request[1]]);
  });

  it("resolves an empty relay query immediately", async () => {
    await expect(relays.queryRelayEvents([], notes)).resolves.toEqual([]);
  });

  it("keeps delivering unique events after EOSE until the owner closes", async () => {
    const receive = vi.fn();
    const eose = vi.fn();
    const listener = relays.subscribeToRelayEvents(
      [firstRelay, secondRelay],
      notes,
      receive,
      eose
    );
    const first = await openRelay(firstRelay);
    const second = await openRelay(secondRelay);

    first.eose();
    expect(eose).not.toHaveBeenCalled();
    second.eose();
    expect(eose).toHaveBeenCalledOnce();

    const note = signedEvent();
    first.event(note);
    second.event(note);
    expect(receive).toHaveBeenCalledOnce();
    expect(receive.mock.calls[0][0]).toMatchObject(note);

    await listener.close();
    first.event(signedEvent({ created_at: 101 }));
    expect(receive).toHaveBeenCalledOnce();
    expect(first.sent).toContainEqual(["CLOSE", first.request[1]]);
    expect(second.sent).toContainEqual(["CLOSE", second.request[1]]);
    expect(first.readyState).toBe(RelaySocket.CLOSED);
    expect(second.readyState).toBe(RelaySocket.CLOSED);
  });

  it("resubscribes after a disconnect without changing the other relay's filter", async () => {
    const receive = vi.fn();
    const filter = { ...notes, since: 90 };
    const listener = relays.subscribeToRelayEvents(
      [firstRelay, secondRelay],
      filter,
      receive
    );
    const first = await openRelay(firstRelay);
    const second = await openRelay(secondRelay);
    const note = signedEvent();
    first.event(note);
    first.eose();
    second.eose();
    first.disconnect();

    await vi.advanceTimersByTimeAsync(10_000);
    const reconnected = await openRelay(firstRelay);
    expect(reconnected).not.toBe(first);
    expect(reconnected.request[2]).toEqual({ ...notes, since: 101 });
    expect(filter.since).toBe(90);

    const delayed = signedEvent({ created_at: 95 });
    const fresh = signedEvent({ created_at: 101 });
    second.event(note);
    second.event(delayed);
    reconnected.eose();
    reconnected.event(fresh);
    expect(receive.mock.calls.map(([event]) => event.id)).toEqual([
      note.id,
      delayed.id,
      fresh.id,
    ]);
    reconnected.disconnect();
    await listener.close();
    await vi.advanceTimersByTimeAsync(10_000);
    expect(RelaySocket.sockets.get(firstRelay)).toBe(reconnected);
  });

  it("stops delivery when closed while another live relay is still connecting", async () => {
    const receive = vi.fn();
    const listener = relays.subscribeToRelayEvents(
      [firstRelay, secondRelay],
      notes,
      receive
    );
    const first = await openRelay(firstRelay);
    const closed = listener.close();
    first.event(signedEvent());
    expect(receive).not.toHaveBeenCalled();

    await vi.advanceTimersByTimeAsync(3_000);
    await closed;
    expect(first.sent).toContainEqual(["CLOSE", first.request[1]]);
  });

  it("reopens a backdated window after a disconnect and cancels retries on close", async () => {
    const receive = vi.fn();
    let since = 80;
    const listener = relays.subscribeToBackdatedRelayEvents(
      [firstRelay, secondRelay],
      () => ({ kinds: [1059], since }),
      receive
    );
    const first = await openRelay(firstRelay);
    const second = await openRelay(secondRelay);
    first.eose();
    second.eose();
    const current = signedEvent({ kind: 1059, created_at: 110 });
    first.event(current);
    first.disconnect();
    since = 90;

    await vi.advanceTimersByTimeAsync(10_000);
    const reconnected = await openRelay(firstRelay);
    expect(reconnected.request[2]).toEqual({ kinds: [1059], since: 90 });
    expect(second.request[2]).toEqual({ kinds: [1059], since: 80 });
    const backdated = signedEvent({ kind: 1059, created_at: 95 });
    reconnected.eose();
    reconnected.event(backdated);
    expect(receive.mock.calls.map(([event]) => event.id)).toEqual([
      current.id,
      backdated.id,
    ]);

    reconnected.disconnect();
    await listener.close();
    await vi.advanceTimersByTimeAsync(10_000);
    expect(RelaySocket.sockets.get(firstRelay)).toBe(reconnected);
    expect(second.sent).toContainEqual(["CLOSE", second.request[1]]);
  });

  it("publishes successfully on the first positive acknowledgment", async () => {
    const thirdRelay = "wss://third.example/";
    const note = signedEvent();
    const result = relays.publishRelayEvent(
      [firstRelay, secondRelay, thirdRelay],
      note
    );
    const first = await openRelay(firstRelay);
    const second = await openRelay(secondRelay);
    const third = await openRelay(thirdRelay);
    expect(first.sent[0]).toMatchObject(["EVENT", note]);
    expect(second.sent[0]).toMatchObject(["EVENT", note]);
    expect(third.sent[0]).toMatchObject(["EVENT", note]);

    first.receive("OK", note.id, false, "blocked: test rejection");
    second.receive("OK", note.id, true, "");
    await expect(result).resolves.toBeUndefined();
    third.receive("OK", note.id, false, "blocked: test rejection");
  });

  it("rejects publishing when all relays return negative acknowledgments", async () => {
    const note = signedEvent();
    const result = relays.publishRelayEvent([firstRelay, secondRelay], note);
    const outcome = expect(result).rejects.toBeInstanceOf(AggregateError);
    const first = await openRelay(firstRelay);
    const second = await openRelay(secondRelay);

    first.receive("OK", note.id, false, "blocked: test rejection");
    second.receive("OK", note.id, false, "blocked: test rejection");
    await outcome;
  });

  it("rejects publishing when no relay acknowledges before the timeout", async () => {
    const result = relays.publishRelayEvent(
      [firstRelay, secondRelay],
      signedEvent()
    );
    const outcome = expect(result).rejects.toBeInstanceOf(AggregateError);
    await openRelay(firstRelay);
    await openRelay(secondRelay);

    await vi.advanceTimersByTimeAsync(4_400);
    await outcome;
  });

  it("fetches the newest profile across relays", async () => {
    const newer = signedEvent({ kind: 0, content: '{"name":"New"}' });
    const older = signedEvent({
      kind: 0,
      created_at: 99,
      content: '{"name":"Old"}',
    });
    const result = relays.fetchNostrProfile(
      [firstRelay, secondRelay],
      newer.pubkey
    );
    const first = await openRelay(firstRelay);
    const second = await openRelay(secondRelay);

    expect(first.request[2]).toEqual({
      kinds: [0],
      authors: [newer.pubkey],
      limit: 1,
    });
    first.event(newer);
    first.eose();
    second.event(older);
    second.eose();
    await expect(result).resolves.toEqual({ name: "New" });
  });

  it("returns no profile if the latest metadata is malformed", async () => {
    const invalid = signedEvent({ kind: 0, content: "not JSON" });
    const result = relays.fetchNostrProfile([firstRelay], invalid.pubkey);
    const relay = await openRelay(firstRelay);
    relay.event(invalid);
    relay.eose();
    await expect(result).resolves.toBeNull();
  });
});
