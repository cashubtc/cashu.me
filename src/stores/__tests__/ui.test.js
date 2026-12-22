import { describe, expect, it } from "vitest";
import { useMintsStore } from "src/stores/mints";
import { useUiStore } from "src/stores/ui";

describe("ui store", () => {
  it("distinguishes custom, ISO, and cent-based units", () => {
    const ui = useUiStore();
    const mints = useMintsStore();
    const gbp = new Intl.NumberFormat(navigator.language, {
      style: "currency",
      currency: "gbp",
    }).format(12.5);

    mints.activeUnit = "tst";
    expect(mints.activeUnitCurrencyMultiplyer).toBe(1);
    expect(ui.formatCurrency(25, "tst")).toBe("25 TST");
    expect(ui.formatCurrency(12.5, "gbp")).toBe(gbp);
    expect(ui.formatCurrency(1234, "usd")).toContain("12.34");
  });

  it("formats large metadata limits without losing cents", () => {
    expect(
      useUiStore().formatCurrency(18446744073709551615n, "usd", true)
    ).toBe("$184,467,440,737,095,516.15");
    expect(
      useUiStore().formatCurrency(18446744073709551615n, "tst", true)
    ).toBe("18,446,744,073,709,551,615 TST");
  });

  it("runs a queued foreground payment before background work", async () => {
    const ui = useUiStore();
    const order = [];

    await ui.lockMutex();
    const background = ui
      .lockMutex("background")
      .then(() => order.push("background"));

    ui.beginForegroundPayment();
    const foreground = ui
      .lockMutex("foreground")
      .then(() => order.push("foreground"));

    ui.unlockMutex();
    await foreground;

    expect(order).toEqual(["foreground"]);

    ui.unlockMutex();
    ui.endForegroundPayment();
    await background;

    expect(order).toEqual(["foreground", "background"]);
    ui.unlockMutex();
  });

  it("keeps background work out of the gap between foreground mutex sections", async () => {
    const ui = useUiStore();
    const order = [];

    ui.beginForegroundPayment();
    await ui.lockMutex("foreground");
    const background = ui
      .lockMutex("background")
      .then(() => order.push("background"));

    ui.unlockMutex();
    await Promise.resolve();
    expect(order).toEqual([]);
    expect(ui.globalMutexLock).toBe(false);

    await ui.lockMutex("foreground");
    order.push("foreground");
    ui.unlockMutex();
    ui.endForegroundPayment();
    await background;

    expect(order).toEqual(["foreground", "background"]);
    ui.unlockMutex();
  });
});
