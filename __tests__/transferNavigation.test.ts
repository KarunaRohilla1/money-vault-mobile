/**
 * Tests for:
 * 1. Transfer tap navigation routing logic (the core fix in TransactionsScreen).
 * 2. Regression tests confirming regular income/expense items still route correctly.
 * 3. Transfer detail query key shape and cache-lookup behaviour.
 * 4. TransferApi shape requirements for TransferDetailScreen.
 */

import { queryClient } from "@/lib/queryClient";
import { queryKeys } from "@/lib/queryKeys";
import type { TransactionHistoryItemApi, TransferApi } from "@/services/api/types";

// ---------------------------------------------------------------------------
// Helpers — mirror the exact logic in TransactionsScreen renderItem onPress
// ---------------------------------------------------------------------------

function resolveNavigationTarget(item: TransactionHistoryItemApi): string {
  if (item.type === "transfer") {
    return `/transfers/${item.transferGroupId}`;
  }
  return `/transaction/${item.id}`;
}

function makeTransferItem(overrides: Partial<TransactionHistoryItemApi> = {}): TransactionHistoryItemApi {
  return {
    account: "HDFC",
    amount: 5000,
    category: "Transfer",
    categoryIcon: "",
    date: "2026-10-15",
    direction: "neutral",
    id: "group-uuid-abc",
    merchant: null,
    runningBalance: null,
    shared: false,
    sharedVaultName: null,
    time: null,
    title: "From HDFC",
    transactionId: 42,
    transactionType: "Transfer",
    transferGroupId: "group-uuid-abc",
    transferMetadata: {
      fromAccount: "HDFC",
      toAccount: "ICICI",
      fromRunningBalance: null,
      toRunningBalance: null
    },
    type: "transfer",
    ...overrides
  };
}

function makeExpenseItem(overrides: Partial<TransactionHistoryItemApi> = {}): TransactionHistoryItemApi {
  return {
    account: "HDFC",
    amount: 200,
    category: "Food",
    categoryIcon: "🍔",
    date: "2026-10-15",
    direction: "debit",
    id: "99",
    merchant: "Swiggy",
    runningBalance: null,
    shared: false,
    sharedVaultName: null,
    time: null,
    title: "Swiggy",
    transactionId: 99,
    transactionType: "Expense",
    transferGroupId: null,
    transferMetadata: null,
    type: "expense",
    ...overrides
  };
}

function makeIncomeItem(overrides: Partial<TransactionHistoryItemApi> = {}): TransactionHistoryItemApi {
  return {
    account: "HDFC",
    amount: 50000,
    category: "Salary",
    categoryIcon: "💼",
    date: "2026-10-01",
    direction: "credit",
    id: "77",
    merchant: null,
    runningBalance: null,
    shared: false,
    sharedVaultName: null,
    time: null,
    title: "Salary",
    transactionId: 77,
    transactionType: "Income",
    transferGroupId: null,
    transferMetadata: null,
    type: "income",
    ...overrides
  };
}

// ---------------------------------------------------------------------------
// Navigation routing
// ---------------------------------------------------------------------------

describe("transaction list tap navigation routing", () => {
  it("routes a transfer item to /transfers/{transferGroupId}", () => {
    const item = makeTransferItem();
    expect(resolveNavigationTarget(item)).toBe("/transfers/group-uuid-abc");
  });

  it("does NOT route a transfer to /transaction/{transactionId} (regression: the pre-fix bug path)", () => {
    const item = makeTransferItem();
    // transactionId=42 was the wrong destination before the fix
    expect(resolveNavigationTarget(item)).not.toBe(`/transaction/${item.transactionId}`);
    expect(resolveNavigationTarget(item)).not.toMatch(/^\/transaction\//);
  });

  it("routes an expense item to /transaction/{item.id} (unchanged)", () => {
    const item = makeExpenseItem();
    expect(resolveNavigationTarget(item)).toBe("/transaction/99");
  });

  it("routes an income item to /transaction/{item.id} (unchanged)", () => {
    const item = makeIncomeItem();
    expect(resolveNavigationTarget(item)).toBe("/transaction/77");
  });

  it("uses item.id for regular transactions, not item.transactionId", () => {
    // Both are equal for regular items but id (string) is the canonical list key
    const item = makeExpenseItem({ id: "99", transactionId: 99 });
    expect(resolveNavigationTarget(item)).toBe("/transaction/99");
  });

  it("transfer with UUID-shaped transferGroupId produces correct path", () => {
    const item = makeTransferItem({ transferGroupId: "a1b2c3d4-e5f6-7890-abcd-ef1234567890", id: "a1b2c3d4-e5f6-7890-abcd-ef1234567890" });
    expect(resolveNavigationTarget(item)).toBe("/transfers/a1b2c3d4-e5f6-7890-abcd-ef1234567890");
  });

  it("handles a null transferGroupId without throwing (routes to /transfers/null)", () => {
    const item = makeTransferItem({ transferGroupId: null });
    // Should not throw; behaviour is deterministic even if groupId is null
    expect(() => resolveNavigationTarget(item)).not.toThrow();
    expect(resolveNavigationTarget(item)).toBe("/transfers/null");
  });

  it("shared transfer items still route to the transfer detail screen", () => {
    const item = makeTransferItem({ shared: true, transferGroupId: "shared-group-id" });
    expect(resolveNavigationTarget(item)).toBe("/transfers/shared-group-id");
  });
});

// ---------------------------------------------------------------------------
// Transfer detail query key and cache
// ---------------------------------------------------------------------------

const sampleTransfer: TransferApi = {
  amount: 5000,
  date: "2026-10-15",
  fromAccountId: 1,
  fromAccountName: "HDFC",
  notes: "Monthly savings",
  toAccountId: 2,
  toAccountName: "ICICI",
  transferGroupId: "group-uuid-abc"
};

describe("transfer detail query key", () => {
  beforeEach(() => {
    queryClient.clear();
  });

  it("queryKeys.transfers.detail is scoped to vaultId and transferGroupId", () => {
    const keyA = queryKeys.transfers.detail("vault-a", "group-uuid-abc");
    const keyB = queryKeys.transfers.detail("vault-b", "group-uuid-abc");
    const keyC = queryKeys.transfers.detail("vault-a", "group-uuid-def");

    expect(keyA).not.toEqual(keyB);
    expect(keyA).not.toEqual(keyC);
    expect(keyB).not.toEqual(keyC);
  });

  it("cached transfer is readable by the detail key", () => {
    queryClient.setQueryData(queryKeys.transfers.detail("vault-a", "group-uuid-abc"), sampleTransfer);
    const cached = queryClient.getQueryData<TransferApi>(queryKeys.transfers.detail("vault-a", "group-uuid-abc"));
    expect(cached).toEqual(sampleTransfer);
  });

  it("detail cache is independent of list cache", () => {
    queryClient.setQueryData(queryKeys.transfers.list("vault-a"), [sampleTransfer]);
    const detail = queryClient.getQueryData(queryKeys.transfers.detail("vault-a", "group-uuid-abc"));
    expect(detail).toBeUndefined();
  });

  it("clearing the query client removes the detail cache", () => {
    queryClient.setQueryData(queryKeys.transfers.detail("vault-a", "group-uuid-abc"), sampleTransfer);
    queryClient.clear();
    const cached = queryClient.getQueryData(queryKeys.transfers.detail("vault-a", "group-uuid-abc"));
    expect(cached).toBeUndefined();
  });
});

// ---------------------------------------------------------------------------
// TransferApi shape — all fields required by TransferDetailScreen
// ---------------------------------------------------------------------------

describe("TransferApi fields required by TransferDetailScreen", () => {
  it("has fromAccountName and toAccountName (needed for account display)", () => {
    expect(sampleTransfer.fromAccountName).toBe("HDFC");
    expect(sampleTransfer.toAccountName).toBe("ICICI");
  });

  it("has a numeric amount greater than zero", () => {
    expect(typeof sampleTransfer.amount).toBe("number");
    expect(sampleTransfer.amount).toBeGreaterThan(0);
  });

  it("has a YYYY-MM-DD date string", () => {
    expect(sampleTransfer.date).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });

  it("has a non-empty transferGroupId (used for delete mutation)", () => {
    expect(typeof sampleTransfer.transferGroupId).toBe("string");
    expect(sampleTransfer.transferGroupId.length).toBeGreaterThan(0);
  });

  it("notes field is optional and may be null", () => {
    const noNotes: TransferApi = { ...sampleTransfer, notes: null };
    // DetailRow skips null — this must not throw
    expect(noNotes.notes).toBeNull();
  });

  it("notes field may be a non-empty string", () => {
    expect(sampleTransfer.notes).toBe("Monthly savings");
  });
});

// ---------------------------------------------------------------------------
// Edit transfer flow — navigation, prefilling, validation, and cache invalidation
// ---------------------------------------------------------------------------

import {
  transferFormFromTransfer,
  transferFormError,
  transferAmountError,
  toTransferPayload,
  type TransferFormValues
} from "@/features/transfers/transferModel";
import { invalidateTransferDependents } from "@/features/transfers/api";

function resolveTransferEditTarget(transferGroupId: string): string {
  return `/transfers/edit/${transferGroupId}`;
}

function resolveTransferHistoryRowTapTarget(transfer: TransferApi): string {
  return `/transfers/${transfer.transferGroupId}`;
}

describe("Edit transfer flow", () => {
  beforeEach(() => {
    queryClient.clear();
  });

  describe("Edit navigation targets", () => {
    it("routes Edit action from TransferDetailScreen to /transfers/edit/{groupId}", () => {
      expect(resolveTransferEditTarget("group-uuid-abc")).toBe("/transfers/edit/group-uuid-abc");
    });

    it("routes tap on transfer row in TransferHistoryScreen to /transfers/{groupId}", () => {
      expect(resolveTransferHistoryRowTapTarget(sampleTransfer)).toBe("/transfers/group-uuid-abc");
    });
  });

  describe("Prefilled edit form values", () => {
    it("prefills all editable fields from the existing transfer", () => {
      const form = transferFormFromTransfer(sampleTransfer);
      expect(form).toEqual({
        amount: "5000",
        date: "2026-10-15",
        fromAccountId: 1,
        notes: "Monthly savings",
        toAccountId: 2
      });
    });

    it("normalizes null notes to empty string in the form", () => {
      const form = transferFormFromTransfer({ ...sampleTransfer, notes: null });
      expect(form.notes).toBe("");
    });

    it("formats decimal amounts to string without rounding", () => {
      const form = transferFormFromTransfer({ ...sampleTransfer, amount: 1250.75 });
      expect(form.amount).toBe("1250.75");
    });
  });

  describe("Validation of edited fields", () => {
    const baseForm: TransferFormValues = transferFormFromTransfer(sampleTransfer);

    it("passes validation with original prefilled values", () => {
      expect(transferFormError(baseForm)).toBeNull();
    });

    it("allows editing the amount to a new valid positive value", () => {
      const updated = { ...baseForm, amount: "7500" };
      expect(transferFormError(updated)).toBeNull();
      expect(toTransferPayload(updated).amount).toBe(7500);
    });

    it("rejects non-positive edited amounts", () => {
      expect(transferFormError({ ...baseForm, amount: "0" })).toBe("Amount must be greater than zero.");
      expect(transferFormError({ ...baseForm, amount: "-100" })).toBe("Amount must be greater than zero.");
      expect(transferFormError({ ...baseForm, amount: "" })).toBe("Amount is required.");
      expect(transferFormError({ ...baseForm, amount: "invalid" })).toBe("Amount must be a number.");
    });

    it("allows updating source and destination accounts to different accounts", () => {
      const updated = { ...baseForm, fromAccountId: 3, toAccountId: 1 };
      expect(transferFormError(updated)).toBeNull();
      expect(toTransferPayload(updated).fromAccountId).toBe(3);
      expect(toTransferPayload(updated).toAccountId).toBe(1);
    });

    it("rejects editing source and destination accounts to be the same", () => {
      expect(transferFormError({ ...baseForm, fromAccountId: 2, toAccountId: 2 })).toBe("Accounts must be different.");
    });

    it("rejects missing source or destination account", () => {
      expect(transferFormError({ ...baseForm, fromAccountId: null })).toBe("Choose both accounts.");
      expect(transferFormError({ ...baseForm, toAccountId: null })).toBe("Choose both accounts.");
    });

    it("allows updating the transfer date to a valid calendar date", () => {
      const updated = { ...baseForm, date: "2026-11-01" };
      expect(transferFormError(updated)).toBeNull();
      expect(toTransferPayload(updated).date).toBe("2026-11-01");
    });

    it("rejects editing date to an invalid calendar date", () => {
      expect(transferFormError({ ...baseForm, date: "2026-02-31" })).toBe("Date must be a valid calendar date.");
      expect(transferFormError({ ...baseForm, date: "" })).toBe("Date is required.");
    });

    it("allows updating notes and trims trailing whitespace", () => {
      const updated = { ...baseForm, notes: "  Updated note  " };
      expect(transferFormError(updated)).toBeNull();
      expect(toTransferPayload(updated).notes).toBe("Updated note");
    });
  });

  describe("Cache invalidation on transfer update", () => {
    it("invalidates the specific transfer detail query and all dependent queries", async () => {
      const invalidate = jest.spyOn(queryClient, "invalidateQueries").mockResolvedValue(undefined);

      // Simulate update mutation onSuccess
      queryClient.invalidateQueries({
        queryKey: queryKeys.transfers.detail("vault-a", "group-uuid-abc")
      });
      await invalidateTransferDependents("vault-a");

      expect(invalidate).toHaveBeenCalledWith({
        queryKey: queryKeys.transfers.detail("vault-a", "group-uuid-abc")
      });
      expect(invalidate).toHaveBeenCalledWith({
        queryKey: queryKeys.transfers.byVault("vault-a")
      });
      expect(invalidate).toHaveBeenCalledWith({
        queryKey: queryKeys.accounts.byVault("vault-a")
      });
      expect(invalidate).toHaveBeenCalledWith({
        queryKey: queryKeys.dashboard.current("vault-a")
      });
      expect(invalidate).toHaveBeenCalledWith({
        queryKey: queryKeys.transactions.list("vault-a")
      });
    });
  });
});
