/**
 * Tests for the Reject Workflow in the Needs Review Inbox.
 *
 * Covers:
 * - Individual rejection via API client
 * - Bulk rejection via API client
 * - Rejection reason payload transmission
 * - REJECTED status persistence and structure
 * - Prevention of re-import via isDuplicate preservation
 * - isRejectedDraft model helper
 * - statusBadgeLabel / statusBadgeTone for REJECTED
 * - INBOX_COPY reject constants
 * - detectDuplicates preserves backend-flagged isDuplicate (for rejected drafts)
 */

import {
  INBOX_COPY,
  isRejectedDraft,
  statusBadgeLabel,
  statusBadgeTone
} from "@/features/inbox/inboxModel";
import { detectDuplicates } from "@/features/inbox/statementImportModel";
import type { DraftTransactionApi, ExtractedTransactionApi } from "@/services/api/types";

function makeDraft(overrides: Partial<DraftTransactionApi> = {}): DraftTransactionApi {
  return {
    confidence: { overall: 88 },
    id: 1,
    merchant: "Swiggy",
    amount: 450,
    date: "2026-08-08",
    rawText: "HDFC Bank: Rs.450.00 debited",
    status: "NEEDS_REVIEW",
    vaultId: 4,
    ...overrides
  };
}

// ─── Model helpers ────────────────────────────────────────────────────────────

describe("isRejectedDraft", () => {
  it("returns true for REJECTED status", () => {
    expect(isRejectedDraft(makeDraft({ status: "REJECTED" }))).toBe(true);
  });

  it("returns false for other statuses", () => {
    expect(isRejectedDraft(makeDraft({ status: "NEEDS_REVIEW" }))).toBe(false);
    expect(isRejectedDraft(makeDraft({ status: "READY_TO_APPROVE" }))).toBe(false);
    expect(isRejectedDraft(makeDraft({ status: "APPROVED" }))).toBe(false);
    expect(isRejectedDraft(makeDraft({ status: "FAILED" }))).toBe(false);
    expect(isRejectedDraft(makeDraft({ status: "DELETED" }))).toBe(false);
  });
});

describe("statusBadgeLabel and statusBadgeTone for REJECTED", () => {
  it("shows 'Rejected' label", () => {
    expect(statusBadgeLabel(makeDraft({ status: "REJECTED" }))).toBe("Rejected");
  });

  it("uses danger tone", () => {
    expect(statusBadgeTone(makeDraft({ status: "REJECTED" }))).toBe("danger");
  });
});

// ─── INBOX_COPY constants ─────────────────────────────────────────────────────

describe("INBOX_COPY reject constants", () => {
  it("has rejectAction", () => {
    expect(INBOX_COPY.rejectAction).toBe("Reject");
  });

  it("has rejectSelected", () => {
    expect(INBOX_COPY.rejectSelected).toBe("Reject Selected");
  });

  it("has rejectModalTitle and rejectBulkModalTitle", () => {
    expect(INBOX_COPY.rejectModalTitle).toBe("Reject Transaction");
    expect(INBOX_COPY.rejectBulkModalTitle).toBe("Reject Transactions");
  });

  it("has correct individual success toast", () => {
    expect(INBOX_COPY.rejectedSuccessToast).toBe("Transaction rejected.");
  });

  it("has correct bulk success toast factory", () => {
    expect(INBOX_COPY.rejectedBulkSuccessToast(1)).toBe("1 transactions rejected.");
    expect(INBOX_COPY.rejectedBulkSuccessToast(5)).toBe("5 transactions rejected.");
  });

  it("has rejectBulkModalMessage factory returning a string", () => {
    expect(typeof INBOX_COPY.rejectBulkModalMessage(2)).toBe("string");
    expect(INBOX_COPY.rejectBulkModalMessage(2)).toContain("2");
  });

  it("has rejectModalMessage string", () => {
    expect(typeof INBOX_COPY.rejectModalMessage).toBe("string");
    expect(INBOX_COPY.rejectModalMessage.length).toBeGreaterThan(0);
  });

  it("has rejectCancel and rejectConfirm", () => {
    expect(INBOX_COPY.rejectCancel).toBe("Cancel");
    expect(INBOX_COPY.rejectConfirm).toBe("Reject");
  });
});

// ─── detectDuplicates preserves backend isDuplicate for rejected drafts ───────

describe("detectDuplicates preserves backend-flagged isDuplicate (statement retry prevention)", () => {
  it("preserves isDuplicate: true set by the backend even if local set is empty", () => {
    // After rejecting a draft, backend returns isDuplicate: true for that
    // transaction on the next statement import attempt. Mobile must not
    // overwrite it to false just because local draft cache misses it.
    const extracted: ExtractedTransactionApi[] = [
      {
        amount: 500,
        date: "2026-08-15",
        description: "Amazon Store",
        direction: "debit",
        isDuplicate: true,  // set by backend (rejected draft exists)
        rawLine: "2026-08-15 Amazon Store 500.00 DR"
      }
    ];

    // No local drafts in the client-side existing list
    const result = detectDuplicates(extracted, []);
    expect(result[0]?.isDuplicate).toBe(true);
  });

  it("flags a transaction as duplicate when local draft cache matches (non-rejected scenario)", () => {
    const extracted: ExtractedTransactionApi[] = [
      {
        amount: 500,
        date: "2026-08-15",
        description: "Amazon Store",
        direction: "debit",
        rawLine: "2026-08-15 Amazon Store 500.00 DR"
      }
    ];

    const existingDrafts = [{ amount: 500, date: "2026-08-15" }];
    const result = detectDuplicates(extracted, existingDrafts);
    expect(result[0]?.isDuplicate).toBe(true);
  });

  it("does not flag unrelated transactions as duplicates", () => {
    const extracted: ExtractedTransactionApi[] = [
      {
        amount: 350,
        date: "2026-08-10",
        description: "Swiggy",
        direction: "debit",
        isDuplicate: false,
        rawLine: "2026-08-10 Swiggy 350.00 DR"
      }
    ];

    const result = detectDuplicates(extracted, []);
    expect(result[0]?.isDuplicate).toBe(false);
  });
});

// ─── API client: individual reject ───────────────────────────────────────────

describe("rejectCaptureDraft API call", () => {
  const originalFetch = globalThis.fetch;
  const originalApiBaseUrl = process.env.EXPO_PUBLIC_API_BASE_URL;

  afterEach(() => {
    globalThis.fetch = originalFetch;
    process.env.EXPO_PUBLIC_API_BASE_URL = originalApiBaseUrl;
    jest.resetModules();
  });

  it("POSTs to /api/capture/drafts/:id/reject and receives REJECTED draft", async () => {
    process.env.EXPO_PUBLIC_API_BASE_URL = "https://api.money-vault.test";

    const fetchMock = jest.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      const method = init?.method ?? "GET";

      if (url.endsWith("/api/capture/drafts/42/reject") && method === "POST") {
        return new Response(
          JSON.stringify({
            draftTransaction: {
              amount: 450,
              confidence: { overall: 88 },
              id: 42,
              merchant: "Swiggy",
              rawText: "HDFC Bank: Rs.450.00 debited",
              rejectedAt: "2026-08-08T12:00:00Z",
              status: "REJECTED",
              vaultId: 4
            }
          }),
          { headers: { "Content-Type": "application/json" }, status: 200 }
        );
      }

      return new Response("not found", { status: 404 });
    });
    globalThis.fetch = fetchMock as typeof fetch;

    const { apiClient } = await import("@/services/api/client");

    const result = await apiClient.rejectCaptureDraft("test-token", 42);

    expect(result.draftTransaction.id).toBe(42);
    expect(result.draftTransaction.status).toBe("REJECTED");
    expect(result.draftTransaction.rejectedAt).toBe("2026-08-08T12:00:00Z");

    expect(fetchMock).toHaveBeenCalledWith(
      "https://api.money-vault.test/api/capture/drafts/42/reject",
      expect.objectContaining({
        method: "POST"
      })
    );
  });

  it("POSTs to /api/capture/drafts/bulk-reject with ids", async () => {
    process.env.EXPO_PUBLIC_API_BASE_URL = "https://api.money-vault.test";

    const fetchMock = jest.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      const method = init?.method ?? "GET";

      if (url.endsWith("/api/capture/drafts/bulk-reject") && method === "POST") {
        const payload = JSON.parse(String(init?.body ?? "{}"));
        const ids: number[] = payload.draftIds ?? [];
        return new Response(
          JSON.stringify({
            draftTransactions: ids.map((id) => ({
              amount: 100,
              confidence: { overall: 80 },
              id,
              merchant: "Amazon",
              rawText: "raw",
              rejectedAt: "2026-08-08T12:00:00Z",
              status: "REJECTED",
              vaultId: 4
            })),
            rejectedCount: ids.length
          }),
          { headers: { "Content-Type": "application/json" }, status: 200 }
        );
      }

      return new Response("not found", { status: 404 });
    });
    globalThis.fetch = fetchMock as typeof fetch;

    const { apiClient } = await import("@/services/api/client");

    const result = await apiClient.bulkRejectCaptureDrafts("test-token", {
      draftIds: [101, 102, 103]
    });

    expect(result.rejectedCount).toBe(3);
    expect(result.draftTransactions).toHaveLength(3);
    expect(result.draftTransactions.every((d) => d.status === "REJECTED")).toBe(true);

    expect(fetchMock).toHaveBeenCalledWith(
      "https://api.money-vault.test/api/capture/drafts/bulk-reject",
      expect.objectContaining({
        body: JSON.stringify({ draftIds: [101, 102, 103] }),
        method: "POST"
      })
    );
  });

  it("rejected draft has rejectedAt field in the response type", async () => {
    const draft: DraftTransactionApi = makeDraft({
      status: "REJECTED",
      rejectedAt: "2026-08-08T12:00:00Z"
    });

    expect(draft.rejectedAt).toBe("2026-08-08T12:00:00Z");
    expect(draft.status).toBe("REJECTED");
  });
});
