export type DraftStatusApi = "NEEDS_REVIEW" | "READY_TO_APPROVE" | "FAILED" | "DELETED" | "APPROVED" | "REJECTED";

export interface DraftConfidenceApi {
  fields?: Record<string, number>;
  overall: number;
}

export interface DraftTransactionApi {
  accountId?: number | null;
  accountName?: string | null;
  amount?: number | null;
  approvedAt?: string | null;
  categoryId?: number | null;
  categoryName?: string | null;
  confidence: DraftConfidenceApi;
  createdAt?: string | null;
  currency?: string;
  date?: string | null;
  duplicate?: boolean;
  existingTransactionId?: number | null;
  id?: number | null;
  merchant?: string | null;
  notes?: string | null;
  rawText: string;
  rejectionReason?: string | null;
  rejectedAt?: string | null;
  status: DraftStatusApi | string;
  transactionType?: string | null;
  updatedAt?: string | null;
  vaultId: number;
}

export interface CaptureParseRequestApi {
  rawText: string;
  source?: string;
}

export interface CaptureParseResponseApi {
  draftTransaction: DraftTransactionApi;
}

export interface CaptureDraftCreateRequestApi {
  accountId?: number | null;
  accountName?: string | null;
  allocationMethod?: string | null;
  amount?: number | null;
  amountAllocations?: Record<string, number> | null;
  beneficiaryVaultId?: number | null;
  categoryId?: number | null;
  categoryName?: string | null;
  currency?: string | null;
  date?: string | null;
  merchant?: string | null;
  notes?: string | null;
  participantVaults?: number[] | null;
  percentageAllocations?: Record<string, number> | null;
  rawText: string;
  source?: string;
  transactionType?: string | null;
}

export interface CaptureDraftResponseApi {
  draftTransaction: DraftTransactionApi;
}

export interface CaptureInboxResponseApi {
  failed: DraftTransactionApi[];
  needsReview: DraftTransactionApi[];
  ready: DraftTransactionApi[];
}

export interface CaptureApproveRequestApi {
  accountId?: number | null;
  amount?: number | null;
  categoryId?: number | null;
  date?: string | null;
  merchant?: string | null;
  notes?: string | null;
  transactionType?: string | null;
  beneficiaryVaultId?: number | null;
  allocationMethod?: string | null;
  participantVaults?: number[] | null;
  percentageAllocations?: Record<string, number> | null;
  amountAllocations?: Record<string, number> | null;
}

export interface CaptureApproveResponseApi {
  draftTransaction: DraftTransactionApi;
  transactionId: number;
}

export interface CaptureRejectResponseApi {
  draftTransaction: DraftTransactionApi;
}

export interface CaptureBulkRejectRequestApi {
  draftIds: number[];
}

export interface CaptureBulkRejectResponseApi {
  draftTransactions: DraftTransactionApi[];
  rejectedCount: number;
}

// Feature: statement import
export interface StatementImportRequestApi {
  accountId: number;
  endDate: string;
  /** Base64-encoded file content (PDF or image). Mutually exclusive with rawText. */
  fileBase64?: string | undefined;
  fileName?: string | undefined;
  mimeType?: string | undefined;
  /** Optional password for password-protected PDF statements. */
  password?: string | undefined;
  /** Plain text extracted from the statement. Mutually exclusive with fileBase64. */
  rawText?: string | undefined;
  startDate: string;
}

export interface ExtractedTransactionApi {
  accountId?: number | null | undefined;
  accountName?: string | null | undefined;
  amount: number;
  categoryConfidence?: number | undefined;
  date: string;
  description: string;
  direction: "debit" | "credit";
  /** True when a matching draft already exists in the inbox (same date + amount). */
  isDuplicate?: boolean;
  normalizedMerchant?: string | null | undefined;
  notes?: string | null;
  /** The raw source line from the statement for reference. */
  rawLine: string;
  suggestedCategoryId?: number | null | undefined;
  suggestedCategoryName?: string | null | undefined;
  suggestionSource?: string | null | undefined;
}

export interface StatementImportResponseApi {
  accountId?: number | null | undefined;
  accountName?: string | null | undefined;
  extractedCount: number;
  transactions: ExtractedTransactionApi[];
}
