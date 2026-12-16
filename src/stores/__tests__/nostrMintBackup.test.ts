import { sha256 } from "@noble/hashes/sha2.js";
import { concatBytes, utf8ToBytes } from "@noble/hashes/utils.js";
import { mnemonicToSeedSync } from "@scure/bip39";
import { nip44, verifyEvent } from "nostr-tools";
import { afterEach, expect, it, vi } from "vitest";
import { publishRelayEvent, queryRelayEvents } from "src/js/nostr-relays";
import legacy from "src/stores/__tests__/fixtures/mint-backup.json";
import { useMintsStore } from "src/stores/mints";
import { useNostrMintBackupStore } from "src/stores/nostrMintBackup";
import { useSettingsStore } from "src/stores/settings";
import { useWalletStore } from "src/stores/wallet";

vi.mock("src/js/nostr-relays", () => ({
  publishRelayEvent: vi.fn(),
  queryRelayEvents: vi.fn(),
}));
vi.mock("src/js/notify", () => ({ notify: vi.fn() }));

afterEach(() => {
  vi.resetAllMocks();
  vi.restoreAllMocks();
  localStorage.clear();
});

it("restores an encrypted mint list from the previous version", async () => {
  const relays = ["wss://backup.example"];
  useSettingsStore().defaultNostrRelays = relays;
  expect(verifyEvent({ ...legacy.event })).toBe(true);
  vi.mocked(queryRelayEvents).mockResolvedValueOnce([legacy.event]);

  const store = useNostrMintBackupStore();
  await expect(store.searchMintsOnNostr(legacy.mnemonic)).resolves.toEqual(
    legacy.expectedBackup.mints.map((url) => ({
      url,
      timestamp: legacy.expectedBackup.timestamp,
      selected: false,
    }))
  );
  expect(queryRelayEvents).toHaveBeenCalledExactlyOnceWith(relays, {
    kinds: [30078],
    authors: [legacy.event.pubkey],
    "#d": ["mint-list"],
    limit: 10,
  });
});

it("publishes in the previous format and restores each mint URL once", async () => {
  const url = "https://new-mint.example";
  const mints = [url, url];
  const timestamp = legacy.expectedBackup.timestamp + 60;
  vi.spyOn(Date, "now").mockReturnValue(timestamp * 1000);
  const settings = useSettingsStore();
  settings.nostrMintBackupEnabled = true;
  settings.defaultNostrRelays = ["wss://backup.example"];
  useWalletStore().mnemonic = legacy.mnemonic;
  useMintsStore().mints = mints.map((url) => ({ url, keys: [], keysets: [] }));

  const store = useNostrMintBackupStore();
  await store.backupMintsToNostr();

  const [[relays, event]] = vi.mocked(publishRelayEvent).mock.calls;
  expect(relays).toEqual(settings.defaultNostrRelays);
  expect(verifyEvent({ ...event })).toBe(true);
  expect(event).toMatchObject({
    kind: legacy.event.kind,
    pubkey: legacy.event.pubkey,
    tags: legacy.event.tags,
    created_at: timestamp,
  });
  const privateKey = sha256(
    concatBytes(
      mnemonicToSeedSync(legacy.mnemonic),
      utf8ToBytes("cashu-mint-backup")
    )
  );
  const legacyKey = nip44.v2.utils.getConversationKey(privateKey, event.pubkey);
  expect(JSON.parse(nip44.v2.decrypt(event.content, legacyKey))).toEqual({
    mints,
    timestamp,
  });

  vi.mocked(queryRelayEvents).mockResolvedValueOnce([event, legacy.event]);
  await expect(store.searchMintsOnNostr(legacy.mnemonic)).resolves.toEqual([
    { url, timestamp, selected: false },
  ]);
});
