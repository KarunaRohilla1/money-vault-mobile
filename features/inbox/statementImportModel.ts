import type {
  CaptureApproveRequestApi,
  CaptureDraftCreateRequestApi,
  CategoryApi,
  DraftTransactionApi,
  ExtractedTransactionApi
} from "@/services/api/types";
import {
  ALLOCATION_EQUAL,
  ALLOCATION_FIXED,
  ALLOCATION_PERCENTAGE,
  filterTransactionCategories,
  type ExpenseScope,
  type SplitParticipant,
  type SplitType
} from "@/features/transactions/transactionFormModel";

export const HIGH_CONFIDENCE_THRESHOLD = 85;
export const MEDIUM_CONFIDENCE_THRESHOLD = 60;

// ---------------------------------------------------------------------------
// Copy constants
// ---------------------------------------------------------------------------

export const STATEMENT_IMPORT_COPY = {
  accountLabel: "Associated Account",
  accountPlaceholder: "Choose account",
  continueButton: "Extract Transactions",
  dateEndLabel: "End Date",
  dateStartLabel: "Start Date",
  dateRangeSection: "Date Range",
  duplicateBadge: "Possible duplicate",
  emptyExtracted: "No transactions found in the selected date range.",
  errorDateRange: "Start date must be on or before the end date.",
  errorEndRequired: "End date is required.",
  errorStartRequired: "Start date is required.",
  errorNoAccount: "Please choose an account for this statement.",
  errorNoFile: "Please choose a PDF statement file.",
  errorPasswordRequired: "This PDF is password-protected. Please enter the password to import.",
  errorIncorrectPassword: "Incorrect password for this PDF.",
  errorUnsupportedEncryption: "Unsupported PDF encryption format.",
  extractionFailed: "Could not extract transactions from this file. Try a different file or paste text instead.",
  passwordLabel: "PDF Password (Optional)",
  passwordPlaceholder: "Enter statement password if protected",
  importTitle: "Import Statement",
  importSubtitle: "Extract transactions from a PDF statement.",
  reviewTitle: "Review Transactions",
  reviewSubtitle: "Classify and configure transactions before final approval.",
  selectAll: "Select All",
  deselectAll: "Deselect All",
  supportedFormats: ["PDF statements"] as const,

  // Shared expense and bulk action copy
  scopePersonal: "Personal",
  scopeShared: "Shared",
  bulkActionsTitle: "Bulk Actions",
  bulkMarkPersonal: "Mark Personal",
  bulkMarkShared: "Mark Shared",
  bulkConfigureSharedTitle: "Configure Shared Split",
  bulkOverwriteConfirmTitle: "Overwrite Configuration?",
  bulkOverwriteConfirmMessage: (count: number) =>
    `This will reset ${count} shared transaction${count === 1 ? "" : "s"} to Personal. Any existing split configuration will be removed.`,
  bulkSharedOverwriteWarning: (count: number, total: number) =>
    `${count} of ${total} selected transaction${total === 1 ? "" : "s"} already ${total === 1 ? "has a" : "have"} split configuration. Applying this will overwrite them.`,
  summaryTitle: "Review Summary",
  summaryTotal: "Total",
  summaryPersonal: "Personal",
  summaryShared: "Shared",
  summaryDebits: "Debits",
  summaryCredits: "Credits",
  summaryNeedsAttention: (count: number) =>
    `${count} transaction${count === 1 ? "" : "s"} require configuration`,
  incompleteSharedWarning: "Resolve incomplete shared configurations before final approval.",
  approveButton: (count: number) => `Approve & Import ${count} transaction${count === 1 ? "" : "s"}`,
  importButton: (count: number) => `Import (${count})`,
  importAndApproveButton: (count: number) => `Import & Approve (${count})`
} as const;

// ---------------------------------------------------------------------------
// Transaction Review & Shared Classification Types
// ---------------------------------------------------------------------------

export interface ReviewTransactionItem extends ExtractedTransactionApi {
  accountId?: number | null | undefined;
  accountName?: string | null | undefined;
  allocationAmounts?: Record<string, string> | undefined;
  allocationPercentages?: Record<string, string> | undefined;
  categoryId?: number | null | undefined;
  participantVaults?: number[] | undefined;
  scope: ExpenseScope;
  sharedVaultId?: number | undefined;
  splitType?: SplitType | undefined;
}

export interface ReviewSummary {
  canApprove: boolean;
  needsConfigurationCount: number;
  personalCount: number;
  selectedCount: number;
  sharedCount: number;
  totalCount: number;
  totalCreditAmount: number;
  totalDebitAmount: number;
}

// ---------------------------------------------------------------------------
// Date range validation
// ---------------------------------------------------------------------------

/**
 * Returns a user-visible error string when the range is invalid, or null if valid.
 * Both dates must be ISO 8601 date strings (YYYY-MM-DD).
 */
export function validateDateRange(startDate: string, endDate: string): string | null {
  if (!startDate.trim()) {
    return STATEMENT_IMPORT_COPY.errorStartRequired;
  }

  if (!endDate.trim()) {
    return STATEMENT_IMPORT_COPY.errorEndRequired;
  }

  // Lexicographic comparison is safe for ISO date strings.
  if (startDate > endDate) {
    return STATEMENT_IMPORT_COPY.errorDateRange;
  }

  return null;
}

// ---------------------------------------------------------------------------
// Date-range filtering
// ---------------------------------------------------------------------------

/**
 * Filters extracted transactions to only include those whose date falls within
 * the inclusive range [startDate, endDate].
 * Transactions with an invalid or missing date are excluded.
 */
export function filterByDateRange(
  transactions: ExtractedTransactionApi[],
  startDate: string,
  endDate: string
): ExtractedTransactionApi[] {
  return transactions.filter((tx) => {
    const date = (tx.date ?? "").slice(0, 10); // ensure YYYY-MM-DD comparison
    return date >= startDate && date <= endDate;
  });
}

// ---------------------------------------------------------------------------
// Duplicate detection
// ---------------------------------------------------------------------------

/**
 * Returns a normalised key used to identify potential duplicates.
 * Two transactions with the same date (YYYY-MM-DD) and amount are considered
 * potential duplicates.
 */
function duplicateKey(date: string, amount: number): string {
  return `${date.slice(0, 10)}:${amount}`;
}

/**
 * Marks extracted transactions as potential duplicates when a draft with the
 * same date and amount already exists in `existingDrafts`.
 *
 * Does NOT mutate the originals; returns a new array.
 */
export function detectDuplicates(
  transactions: ExtractedTransactionApi[],
  existingDrafts: Pick<DraftTransactionApi, "date" | "amount">[]
): ExtractedTransactionApi[] {
  const existingKeys = new Set(
    existingDrafts
      .filter((d) => d.date && d.amount != null)
      .map((d) => duplicateKey(d.date!, d.amount!))
  );

  return transactions.map((tx) => ({
    ...tx,
    isDuplicate: Boolean(tx.isDuplicate) || existingKeys.has(duplicateKey(tx.date, tx.amount))
  }));
}

// ---------------------------------------------------------------------------
// Description sanitization
// ---------------------------------------------------------------------------

/**
 * Strips leading dots, bullets, column separators, list numbers, and trailing punctuation
 * from parsed transaction descriptions, while preserving internal dots (e.g. Amazon.com, St. Marks).
 */
export function sanitizeTransactionDescription(description: string): string {
  if (!description) return "Transaction";
  return description
    // Strip leading list numbers like "1." or "1)"
    .replace(/^\d+[\.)]\s*/, "")
    // Strip leading dots, bullets, column separators, whitespace
    .replace(/^[\s\t\-,;|/:\.·•●◦▪▫]+/, "")
    // Strip trailing punctuation/bullets/separators
    .replace(/[\s\t\-,;|/:\.·•●◦▪▫]+$/, "")
    // Collapse whitespace
    .replace(/\s+/g, " ")
    .trim() || "Transaction";
}

export function initialReviewNotes(description: string, notes?: string | null): string | null {
  const trimmedNotes = notes?.trim();
  if (trimmedNotes) {
    return trimmedNotes;
  }

  const cleanDescription = sanitizeTransactionDescription(description);
  return cleanDescription === "Transaction" ? null : cleanDescription;
}

export function resolveValidCategoryId(
  categoryId: number | null | undefined,
  direction: "debit" | "credit",
  scope: ExpenseScope,
  categories: CategoryApi[] = []
): number | null {
  if (!categoryId || categoryId <= 0) {
    return null;
  }
  if (categories.length === 0) {
    return categoryId;
  }
  const txType = direction === "credit" ? "Income" : "Expense";
  const valid = filterTransactionCategories(categories, txType, scope);
  return valid.some((c) => c.id === categoryId) ? categoryId : null;
}

export function resolveInitialSuggestedCategoryId(
  tx: ExtractedTransactionApi,
  scope: ExpenseScope,
  categories: CategoryApi[] = []
): number | null {
  const confidence = tx.categoryConfidence ?? 0;
  if (confidence < HIGH_CONFIDENCE_THRESHOLD || !tx.suggestedCategoryId) {
    return null;
  }
  return resolveValidCategoryId(tx.suggestedCategoryId, tx.direction, scope, categories);
}

export function getMediumConfidenceSuggestion(
  tx: ReviewTransactionItem,
  categories: CategoryApi[] = []
): { categoryId: number; categoryName: string; confidence: number } | null {
  if (tx.categoryId && tx.categoryId > 0) {
    return null;
  }
  const confidence = tx.categoryConfidence ?? 0;
  if (
    !tx.suggestedCategoryId ||
    confidence < MEDIUM_CONFIDENCE_THRESHOLD ||
    confidence >= HIGH_CONFIDENCE_THRESHOLD
  ) {
    return null;
  }
  const validId = resolveValidCategoryId(tx.suggestedCategoryId, tx.direction, tx.scope, categories);
  if (!validId) {
    return null;
  }
  const matched = categories.find((c) => c.id === validId);
  return {
    categoryId: validId,
    categoryName: matched?.name ?? tx.suggestedCategoryName ?? "Suggested",
    confidence
  };
}

export function buildInitialReviewTransactions(
  rawTransactions: ExtractedTransactionApi[],
  accountId: number | null,
  accountName: string | null,
  isSharedVault: boolean,
  activeSharedVaultId?: number | null,
  categories: CategoryApi[] = []
): ReviewTransactionItem[] {
  return rawTransactions.map((tx) => {
    const isCredit = tx.direction === "credit";
    const scope: ExpenseScope = isSharedVault && !isCredit ? "Shared" : "Personal";
    const cleanDescription = sanitizeTransactionDescription(tx.description);
    const preselectedCategoryId =
      categories.length > 0 ? resolveInitialSuggestedCategoryId(tx, scope, categories) : undefined;
    return {
      ...tx,
      accountId: tx.accountId ?? accountId ?? undefined,
      accountName: tx.accountName ?? accountName ?? undefined,
      categoryId: preselectedCategoryId,
      description: cleanDescription,
      notes: initialReviewNotes(tx.description, tx.notes),
      scope,
      sharedVaultId: scope === "Shared" && activeSharedVaultId ? activeSharedVaultId : undefined,
      splitType: scope === "Shared" ? ALLOCATION_EQUAL : undefined
    };
  });
}

export function countMissingCategory(
  transactions: ReviewTransactionItem[],
  selectedIndices: Record<number, boolean>
): number {
  return transactions.reduce((count, tx, idx) => {
    if (!selectedIndices[idx]) {
      return count;
    }
    return !tx.categoryId || tx.categoryId <= 0 ? count + 1 : count;
  }, 0);
}

// ---------------------------------------------------------------------------
// Payload conversion
// ---------------------------------------------------------------------------

/**
 * Converts a single extracted transaction into a `CaptureDraftCreateRequestApi`
 * payload for the existing `createCaptureDraft` endpoint.
 *
 * Credit transactions → "Income"; debit transactions → "Expense".
 * Preserves existing inbox draft creation behaviour.
 */
export function extractedToDraftPayload(
  tx: ExtractedTransactionApi,
  accountId: number,
  accountName?: string | null
): CaptureDraftCreateRequestApi {
  const cleanDescription = sanitizeTransactionDescription(tx.description);
  return {
    accountId,
    accountName: accountName ?? tx.accountName ?? null,
    amount: tx.amount,
    date: tx.date,
    merchant: cleanDescription,
    notes: tx.notes || null,
    rawText: tx.rawLine || `${tx.date} ${cleanDescription} ${tx.amount}`,
    source: "statement-import",
    transactionType: tx.direction === "credit" ? "Income" : "Expense"
  };
}

// ---------------------------------------------------------------------------
// Account grouping for shared-vault account visibility
// ---------------------------------------------------------------------------

export interface GroupedAccountOption {
  groupLabel: string;
  id: number;
  name: string;
  ownerVaultId?: number;
  subtitle: string;
  type: string;
}

/** Own account (from /api/accounts) shaped for the dropdown list. */
export function ownAccountToOption(account: { id: number; name: string; type: string }): GroupedAccountOption {
  return {
    groupLabel: "My Accounts",
    id: account.id,
    name: account.name,
    subtitle: account.type,
    type: account.type
  };
}

/**
 * Member account shaped for the dropdown list.
 * Balance is intentionally NOT included per privacy requirements.
 */
export function memberAccountToOption(account: {
  id: number;
  name: string;
  ownerDisplayName: string;
  ownerVaultId: number;
  type: string;
}): GroupedAccountOption {
  return {
    groupLabel: account.ownerDisplayName,
    id: account.id,
    name: account.name,
    ownerVaultId: account.ownerVaultId,
    subtitle: account.type,
    type: account.type
  };
}

/**
 * Combines own accounts and member accounts into a single ordered list
 * suitable for the grouped account picker.
 *
 * Groups: "My Accounts" first, then one group per other member (sorted by name).
 * Member accounts for the current user's own vault are excluded to avoid
 * duplicating entries already in "My Accounts".
 */
export function groupAccountsWithMemberAccounts(
  ownAccounts: { id: number; name: string; type: string }[],
  memberAccounts: { id: number; name: string; ownerDisplayName: string; ownerVaultId: number; type: string }[],
  currentVaultId: number | null
): GroupedAccountOption[] {
  const own = ownAccounts.map(ownAccountToOption);
  const others = memberAccounts
    .filter((account) => currentVaultId == null || account.ownerVaultId !== currentVaultId)
    .map(memberAccountToOption);

  return [...own, ...others];
}

/**
 * Returns true when the shared-vault owner permission allows toggling the
 * member account visibility setting.
 */
export function canToggleAccountVisibility(role: string): boolean {
  return role === "owner" || role === "member";
}

/**
 * Returns the display subtitle for a member account in the picker.
 * Balance is explicitly NOT included.
 */
export function memberAccountDropdownSubtitle(account: { ownerDisplayName: string; type: string }): string {
  return `${account.ownerDisplayName} · ${account.type}`;
}

// ---------------------------------------------------------------------------
// Shared Expense Validation & Review Calculations
// ---------------------------------------------------------------------------

/**
 * Validates whether a transaction item has a complete and valid configuration.
 * Personal transactions are always valid.
 * Shared transactions must have a shared vault selected, and valid split shares.
 */
export function isSharedConfigValid(
  tx: ReviewTransactionItem,
  participants?: SplitParticipant[]
): boolean {
  if (tx.scope !== "Shared") {
    return true;
  }

  // Must select a valid shared vault
  if (!tx.sharedVaultId || tx.sharedVaultId <= 0) {
    return false;
  }

  const splitType = tx.splitType ?? ALLOCATION_EQUAL;

  // Equal split is automatically valid if participants exist
  if (splitType === ALLOCATION_EQUAL) {
    return true;
  }

  // Percentage split: percentages must sum to 100%
  if (splitType === ALLOCATION_PERCENTAGE) {
    if (!tx.allocationPercentages || Object.keys(tx.allocationPercentages).length === 0) {
      return false;
    }

    let total = 0;
    for (const val of Object.values(tx.allocationPercentages)) {
      const num = Number(val);
      if (!Number.isFinite(num) || num < 0) {
        return false;
      }
      total += num;
    }

    return Math.abs(total - 100) < 0.01;
  }

  // Fixed Amount split: amounts must sum to the transaction amount
  if (splitType === ALLOCATION_FIXED) {
    if (!tx.allocationAmounts || Object.keys(tx.allocationAmounts).length === 0) {
      return false;
    }

    let total = 0;
    for (const val of Object.values(tx.allocationAmounts)) {
      const num = Number(val);
      if (!Number.isFinite(num) || num < 0) {
        return false;
      }
      total += num;
    }

    return Math.abs(total - tx.amount) < 0.01;
  }

  return true;
}

/**
 * Calculates review summary statistics for display in the statement review screen.
 */
export function calculateReviewSummary(
  transactions: ReviewTransactionItem[],
  selectedIndices: Record<number, boolean>
): ReviewSummary {
  let selectedCount = 0;
  let personalCount = 0;
  let sharedCount = 0;
  let totalDebitAmount = 0;
  let totalCreditAmount = 0;
  let needsConfigurationCount = 0;

  transactions.forEach((tx, idx) => {
    if (!selectedIndices[idx]) {
      return;
    }

    selectedCount += 1;

    if (tx.scope === "Shared") {
      sharedCount += 1;
      if (!isSharedConfigValid(tx)) {
        needsConfigurationCount += 1;
      }
    } else {
      personalCount += 1;
    }

    if (tx.direction === "credit") {
      totalCreditAmount += tx.amount;
    } else {
      totalDebitAmount += tx.amount;
    }
  });

  return {
    canApprove: selectedCount > 0 && needsConfigurationCount === 0,
    needsConfigurationCount,
    personalCount,
    selectedCount,
    sharedCount,
    totalCount: transactions.length,
    totalCreditAmount: Math.round(totalCreditAmount * 100) / 100,
    totalDebitAmount: Math.round(totalDebitAmount * 100) / 100
  };
}

/**
 * Counts how many selected transactions are currently configured as Shared.
 */
export function countConfiguredShared(
  transactions: ReviewTransactionItem[],
  selectedIndices: Record<number, boolean>
): number {
  return transactions.reduce((count, tx, idx) => {
    return selectedIndices[idx] && tx.scope === "Shared" ? count + 1 : count;
  }, 0);
}

/**
 * Bulk updates selected transactions to Personal scope.
 */
export function applyBulkPersonal(
  transactions: ReviewTransactionItem[],
  selectedIndices: Record<number, boolean>,
  categories: CategoryApi[] = []
): ReviewTransactionItem[] {
  return transactions.map((tx, idx) => {
    if (!selectedIndices[idx]) {
      return tx;
    }
    return {
      ...tx,
      allocationAmounts: undefined,
      allocationPercentages: undefined,
      categoryId: resolveValidCategoryId(tx.categoryId, tx.direction, "Personal", categories),
      participantVaults: undefined,
      scope: "Personal",
      sharedVaultId: undefined,
      splitType: undefined
    };
  });
}

/**
 * Bulk updates selected transactions to Shared scope with a common configuration.
 */
export function applyBulkShared(
  transactions: ReviewTransactionItem[],
  selectedIndices: Record<number, boolean>,
  config: {
    allocationAmounts?: Record<string, string>;
    allocationPercentages?: Record<string, string>;
    participantVaults: number[];
    sharedVaultId: number;
    splitType: SplitType;
  },
  categories: CategoryApi[] = []
): ReviewTransactionItem[] {
  return transactions.map((tx, idx) => {
    if (!selectedIndices[idx]) {
      return tx;
    }
    const nextScope: ExpenseScope = tx.direction === "credit" ? "Personal" : "Shared";
    return {
      ...tx,
      allocationAmounts: config.allocationAmounts ? { ...config.allocationAmounts } : undefined,
      allocationPercentages: config.allocationPercentages ? { ...config.allocationPercentages } : undefined,
      categoryId: resolveValidCategoryId(tx.categoryId, tx.direction, nextScope, categories),
      participantVaults: nextScope === "Shared" ? [...config.participantVaults] : undefined,
      scope: nextScope,
      sharedVaultId: nextScope === "Shared" ? config.sharedVaultId : undefined,
      splitType: nextScope === "Shared" ? config.splitType : undefined
    };
  });
}

/**
 * Builds the `CaptureApproveRequestApi` payload for final approval of a statement transaction.
 */
export function buildApprovePayload(
  item: ReviewTransactionItem,
  accountId: number,
  defaultCategoryId?: number | null
): CaptureApproveRequestApi {
  const isCredit = item.direction === "credit";
  const isShared = item.scope === "Shared" && !isCredit;
  const cleanDescription = sanitizeTransactionDescription(item.description);

  const payload: CaptureApproveRequestApi = {
    accountId: item.accountId ?? accountId,
    amount: item.amount,
    categoryId: item.categoryId ?? defaultCategoryId ?? null,
    date: item.date,
    merchant: cleanDescription,
    notes: item.notes || null,
    transactionType: isCredit ? "Income" : "Expense"
  };

  if (isShared && item.sharedVaultId) {
    payload.beneficiaryVaultId = item.sharedVaultId;
    payload.allocationMethod = item.splitType ?? ALLOCATION_EQUAL;
    if (item.participantVaults && item.participantVaults.length > 0) {
      payload.participantVaults = item.participantVaults;
    }

    if (item.splitType === ALLOCATION_PERCENTAGE && item.allocationPercentages) {
      payload.percentageAllocations = Object.fromEntries(
        Object.entries(item.allocationPercentages).map(([k, v]) => [k, Number(v) || 0])
      );
    }

    if (item.splitType === ALLOCATION_FIXED && item.allocationAmounts) {
      payload.amountAllocations = Object.fromEntries(
        Object.entries(item.allocationAmounts).map(([k, v]) => [k, Number(v) || 0])
      );
    }
  }

  return payload;
}
