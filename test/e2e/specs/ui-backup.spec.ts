import { matchFilter, verifyEvent, type Event, type Filter } from "nostr-tools";
import { expect, test } from "../fixtures/test";
import { MINT_A_URL, MINT_B_URL, MINT_C_URL } from "../fixtures/mint";
import { WalletUi } from "../pages/WalletUi";

async function importBackup(
  wallet: WalletUi,
  buffer: Buffer,
  expectReload = true,
  navigate = true
) {
  if (navigate) await wallet.settings("advanced");
  await wallet.page.getByText("Import wallet backup", { exact: true }).click();
  const chooser = wallet.page.waitForEvent("filechooser");
  await wallet.page
    .getByRole("button", { name: "IMPORT WALLET BACKUP", exact: true })
    .click();
  const reloaded = expectReload
    ? wallet.page.waitForEvent("load")
    : Promise.resolve();
  await (
    await chooser
  ).setFiles({
    name: "test-wallet.json",
    mimeType: "application/json",
    buffer,
  });
  await reloaded;
}

for (const repeatImport of [false, true]) {
  test(
    repeatImport
      ? "reimporting the same backup preserves funds without an unhandled error"
      : "exports and imports a funded wallet with history and spendable funds",
    async ({ page, browser }) => {
      const wallet = new WalletUi(page);
      await wallet.onboard(MINT_B_URL);
      await wallet.mintBolt11(80);
      await wallet.settings("advanced");
      const downloaded = page.waitForEvent("download");
      await page.getByText("Export wallet data", { exact: true }).click();
      const download = await downloaded;
      expect(download.suggestedFilename()).toMatch(/\.json$/);
      const stream = await download.createReadStream();
      const chunks: Buffer[] = [];
      for await (const chunk of stream!) chunks.push(Buffer.from(chunk));
      const backup = Buffer.concat(chunks);
      expect(
        Object.hasOwn(JSON.parse(backup.toString()), "cashu.dexie.db.proofs")
      ).toBe(true);
      const context = await browser.newContext({
        permissions: ["clipboard-read", "clipboard-write"],
        serviceWorkers: "block",
      });
      try {
        const restored = new WalletUi(await context.newPage());
        await restored.onboard(MINT_B_URL);
        await importBackup(restored, backup);
        await restored.home("History");
        await expect.poll(() => restored.balanceSats()).toBe(80);
        await expect(restored.page.getByTestId("history-row")).toHaveCount(1);
        if (repeatImport) {
          const errors: string[] = [];
          restored.page.on("pageerror", (error) => errors.push(error.name));
          let reloaded = false;
          // Subscribe after opening Settings so only the import reload is counted.
          await restored.settings("advanced");
          restored.page.once("load", () => {
            reloaded = true;
          });
          await importBackup(restored, backup, false, false);
          await expect.poll(() => reloaded || errors.length > 0).toBe(true);
          test.fail(
            true,
            "UI-008: importing the same proofs twice raises an unhandled ConstraintError"
          );
          expect(errors).toEqual([]);
          await restored.home("History");
          await expect.poll(() => restored.balanceSats()).toBe(80);
          await expect(restored.page.getByTestId("history-row")).toHaveCount(1);
        }
        await restored.sendEcash(10);
        await expect.poll(() => restored.balanceSats()).toBe(70);
      } finally {
        await context.close();
      }
    }
  );
}

test("rejects invalid backup JSON without damaging current funds", async ({
  page,
}) => {
  const wallet = new WalletUi(page);
  await wallet.onboard(MINT_B_URL);
  await wallet.mintBolt11(30);
  await importBackup(wallet, Buffer.from("{ not valid JSON"), false);
  await expect(
    page.getByText("Invalid backup file format", { exact: true })
  ).toBeVisible();
  await wallet.home();
  await expect.poll(() => wallet.balanceSats()).toBe(30);
});

test("reveals and copies a seed and restores spendable funds in a fresh wallet", async ({
  page,
  browser,
}) => {
  const wallet = new WalletUi(page);
  await wallet.onboard(MINT_B_URL);
  await wallet.mintBolt11(64);
  await wallet.settings("backup");
  await expect(page.locator("textarea")).toHaveValue(/\*/);
  await page.getByTestId("reveal-seed").click();
  const mnemonic = await page.locator("textarea").inputValue();
  expect(mnemonic.split(" ")).toHaveLength(12);
  await page.getByTestId("copy-seed").click();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(
    mnemonic
  );
  await page.reload();
  await expect(page.locator("textarea")).toHaveValue(/\*/);
  const context = await browser.newContext({
    permissions: ["clipboard-read", "clipboard-write"],
    serviceWorkers: "block",
  });
  try {
    const restored = new WalletUi(await context.newPage());
    await restored.onboard(MINT_B_URL);
    await restored.page.goto("/restore");
    await restored.page.locator("textarea").fill("invalid seed phrase");
    await expect(
      restored.page.getByRole("button", { name: /Restore.*mint/i }).first()
    ).toBeDisabled();
    await restored.page.locator("textarea").fill(mnemonic);
    await restored.page
      .getByRole("button", { name: "Select All", exact: true })
      .click();
    await restored.page
      .getByRole("button", { name: /Restore.*mint/i })
      .first()
      .click();
    await expect(
      restored.page.getByText("Successfully restored 1 mint(s)", {
        exact: true,
      })
    ).toBeVisible({ timeout: 60000 });
    await restored.home();
    await expect.poll(() => restored.balanceSats(), { timeout: 3000 }).toBe(64);
    await restored.sendEcash(4);
    await expect.poll(() => restored.balanceSats()).toBe(60);
  } finally {
    await context.close();
  }
});

test("restores the latest Nostr mint backup and keeps its timestamp after relay rejection", async ({
  page,
  browser,
}) => {
  const wallet = new WalletUi(page);
  const relays = ["wss://stale.example/", "wss://latest.example/"];
  const timestampKey = "cashu.nostrMintBackup.lastBackupTimestamp";
  const backupSetting = "Backup mint list on Nostr";
  const first = Date.UTC(2026, 0, 1, 12) / 1000;
  const latest = first + 86_400;
  const stored = new Map<string, Event>();
  const rejected = new Set<string>();
  const requests: Filter[] = [];

  const configureBackupRelays = async (wallet: WalletUi) => {
    await wallet.page.addInitScript((urls) => {
      if (localStorage.getItem("cashu.settings.defaultNostrRelays")) return;
      localStorage.setItem(
        "cashu.settings.defaultNostrRelays",
        JSON.stringify(urls)
      );
      localStorage.setItem("cashu.settings.nostrMintBackupEnabled", "false");
      // The relay settings already include the migration's changes.
      localStorage.setItem("cashu.migrations.version", "2");
    }, relays);
  };

  const interceptBackups = async (wallet: WalletUi) => {
    await wallet.page.routeWebSocket("wss://**/*", (socket) => {
      const relay = socket.url();
      if (!relays.includes(relay)) return socket.close();
      socket.onMessage((message) => {
        const frame = JSON.parse(message.toString()) as
          | ["REQ", string, Filter]
          | ["CLOSE", string]
          | ["EVENT", Event];
        if (frame[0] === "REQ") {
          const [, id, filter] = frame;
          if (filter.kinds?.includes(30078)) requests.push(filter);
          const backup = stored.get(relay);
          if (backup && matchFilter(filter, backup))
            socket.send(JSON.stringify(["EVENT", id, backup]));
          socket.send(JSON.stringify(["EOSE", id]));
        } else if (frame[0] === "EVENT") {
          const event = frame[1];
          const ok =
            event.created_at === first ||
            (event.created_at === latest && relay === relays[1]);
          if (ok) {
            stored.set(relay, event);
          } else if (event.created_at > latest) {
            rejected.add(relay);
          }
          socket.send(
            JSON.stringify(["OK", event.id, ok, ok ? "" : "blocked: fixture"])
          );
        }
      });
    });
  };

  await configureBackupRelays(wallet);
  await wallet.onboard(MINT_A_URL);
  await interceptBackups(wallet);
  await wallet.addMint(MINT_B_URL);
  await page.clock.setFixedTime(first * 1000);
  await wallet.settings("privacy");
  await wallet.toggleSetting(backupSetting, true);
  await expect.poll(() => stored.size).toBe(2);
  await expect.poll(() => wallet.stored(timestampKey)).toBe(String(first));

  await page.clock.setFixedTime(latest * 1000);
  await wallet.removeMint(MINT_B_URL);
  await expect.poll(() => wallet.stored(timestampKey)).toBe(String(latest));
  expect(stored.get(relays[0])?.created_at).toBe(first);
  const backup = stored.get(relays[1])!;
  expect(backup.created_at).toBe(latest);
  expect(verifyEvent({ ...backup })).toBe(true);

  await wallet.settings("privacy");
  await wallet.toggleSetting(backupSetting, false);
  await page.clock.setFixedTime((latest + 60) * 1000);
  await page
    .locator(".q-item")
    .filter({ has: page.getByText(backupSetting, { exact: true }) })
    .getByRole("switch")
    .click();
  await expect.poll(() => [...rejected].sort()).toEqual([...relays].sort());
  await expect(
    page.getByText("Failed to enable Nostr mint backup")
  ).toBeVisible();
  expect(await wallet.stored(timestampKey)).toBe(String(latest));

  const mnemonic = await wallet.stored("cashu.mnemonic");
  const context = await browser.newContext({ serviceWorkers: "block" });
  try {
    const restored = new WalletUi(await context.newPage());
    await configureBackupRelays(restored);
    await restored.onboard(MINT_C_URL);
    await interceptBackups(restored);
    await restored.page.goto("/restore");
    await restored.page.locator("textarea").fill(mnemonic!);
    await restored.page
      .getByRole("button", { name: "Search for Mint Backups" })
      .click();
    const results = restored.page.locator(".discovered-mints-list");
    await expect(results.locator(".mint-url")).toHaveText([MINT_A_URL]);
    expect(requests).toEqual(
      relays.map(() => ({
        kinds: [30078],
        authors: [backup.pubkey],
        "#d": ["mint-list"],
        limit: 10,
      }))
    );
    await results.getByRole("checkbox").click();
    await restored.page
      .getByRole("button", { name: "Add Selected (1)" })
      .click();
    await expect(
      restored.page.getByText("Added 1 mint(s) to your wallet", { exact: true })
    ).toBeVisible();
    await restored.home("Mints");
    await expect(restored.mintCard(MINT_A_URL)).toBeVisible();
    await expect(restored.mintCard(MINT_B_URL)).toHaveCount(0);
  } finally {
    await context.close();
  }
});
