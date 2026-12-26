import { MintOperationError, NetworkError } from "@cashu/cashu-ts";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  journalIssuance,
  mintJournaled,
  pendingIssuance,
  recoverJournaledIssuance,
  resolveIssuance,
} from "src/js/issuance-journal";

const attempt = {
  quotes: ["q1"],
  mint: "https://mint.invalid",
  keysetId: "01ab",
  start: 40,
  count: 3,
  createdAt: 1,
};
const proof = (secret: string, amount = 1) =>
  ({ id: "01ab", amount, secret, C: "02" + "11".repeat(32) } as any);

beforeEach(() => localStorage.clear());

describe("issuance journal", () => {
  it("recovers the unspent proofs of a journalled range and drops it", async () => {
    journalIssuance(attempt);
    const wallet = {
      restore: vi.fn(async () => ({ proofs: [proof("a", 4), proof("b", 2)] })),
      checkProofsStates: vi.fn(async () => [
        { state: "UNSPENT" },
        { state: "SPENT" },
      ]),
    };
    const stored: any[] = [];
    const recovered = await recoverJournaledIssuance(
      wallet,
      attempt.mint,
      "q1",
      async (p) => {
        stored.push(...p);
      }
    );
    expect(wallet.restore).toHaveBeenCalledWith(40, 3, { keysetId: "01ab" });
    expect(recovered.map((p) => p.secret)).toEqual(["a"]);
    expect(stored.map((p) => p.secret)).toEqual(["a"]);
    expect(pendingIssuance(attempt.mint, "q1")).toEqual([]);
  });

  it("keeps the range when the mint cannot be asked", async () => {
    journalIssuance(attempt);
    const wallet = {
      restore: vi.fn(async () => {
        throw new Error("offline");
      }),
      checkProofsStates: vi.fn(),
    };
    const recovered = await recoverJournaledIssuance(
      wallet as any,
      attempt.mint,
      "q1",
      async () => {}
    );
    expect(recovered).toEqual([]);
    expect(pendingIssuance(attempt.mint, "q1")).toHaveLength(1);
  });

  it("keeps an empty range while its claim may still be on the way", async () => {
    // The mint answers "nothing signed" for a claim it is still working on.
    // Dropping the range then loses the ecash once the mint has signed it.
    const wallet = {
      restore: vi.fn(async () => ({ proofs: [] })),
      checkProofsStates: vi.fn(),
    };
    const recover = () =>
      recoverJournaledIssuance(
        wallet as any,
        attempt.mint,
        "q1",
        async () => {}
      );

    journalIssuance({ ...attempt, createdAt: Date.now() - 60_000 });
    await recover();
    expect(pendingIssuance(attempt.mint, "q1")).toHaveLength(1);

    localStorage.clear();
    journalIssuance({ ...attempt, createdAt: Date.now() - 11 * 60_000 });
    await recover();
    expect(pendingIssuance(attempt.mint, "q1")).toEqual([]);
  });

  it("is scoped to one mint and quote, and resolves exactly one range", () => {
    journalIssuance(attempt);
    journalIssuance(attempt);
    journalIssuance({ ...attempt, mint: "https://other.invalid" });
    journalIssuance({ ...attempt, start: 43 });
    expect(pendingIssuance(attempt.mint, "q1")).toHaveLength(2);
    expect(pendingIssuance(attempt.mint, "q2")).toHaveLength(0);
    resolveIssuance(attempt);
    expect(pendingIssuance(attempt.mint, "q1").map((a) => a.start)).toEqual([
      43,
    ]);
  });

  describe("mintJournaled", () => {
    let reserve: (counters: any) => void;
    const wallet = {
      restore: vi.fn(async () => ({ proofs: [] as any[] })),
      on: {
        countersReserved: (handler: any) => {
          reserve = handler;
          return () => {};
        },
      },
    };
    const request = (outcome: () => Promise<any>) =>
      mintJournaled(
        wallet,
        attempt.mint,
        ["q1", "q2"],
        () => {
          reserve({ keysetId: "01ab", start: 5, count: 2, next: 7 });
          expect(pendingIssuance(attempt.mint, "q2")).toHaveLength(1);
          return outcome();
        },
        async () => {
          expect(pendingIssuance(attempt.mint, "q1")).toHaveLength(1);
        }
      );

    it("keeps the range on record until the proofs are stored", async () => {
      await request(async () => [proof("a")]);
      expect(pendingIssuance(attempt.mint, "q1")).toEqual([]);
    });

    it("keeps it when nobody knows whether the mint signed", async () => {
      await expect(
        request(async () => {
          throw new NetworkError("connection lost");
        })
      ).rejects.toThrow();
      expect(pendingIssuance(attempt.mint, "q1")).toHaveLength(1);
      expect(pendingIssuance(attempt.mint, "q2")).toHaveLength(1);
    });

    it("drops it when the mint refused", async () => {
      await expect(
        request(async () => {
          throw new MintOperationError(11003, "outputs already signed");
        })
      ).rejects.toThrow();
      expect(wallet.restore).toHaveBeenCalledWith(5, 2, { keysetId: "01ab" });
      expect(pendingIssuance(attempt.mint, "q1")).toEqual([]);
    });

    it("keeps it when the outputs are signed, until the quote pays out", async () => {
      wallet.restore.mockResolvedValueOnce({ proofs: [proof("a")] });
      await expect(
        request(async () => {
          throw new MintOperationError(20002, "quote already issued");
        })
      ).rejects.toThrow();
      expect(pendingIssuance(attempt.mint, "q1")).toHaveLength(1);

      // It had not been issued, then: the outputs belong to something else.
      await request(async () => [proof("b")]);
      expect(pendingIssuance(attempt.mint, "q1")).toEqual([]);
    });

    it("keeps it while the mint is still working on it", async () => {
      await expect(
        request(async () => {
          throw new MintOperationError(20005, "quote is pending");
        })
      ).rejects.toThrow();
      expect(pendingIssuance(attempt.mint, "q1")).toHaveLength(1);
    });
  });
});
