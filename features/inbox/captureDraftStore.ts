import { create } from "zustand";

import type { DraftTransactionApi, ExtractedTransactionApi } from "@/services/api/types";

export type CaptureReviewMode = "create" | "edit";

interface CaptureDraftState {
  approvedDraft: DraftTransactionApi | null;
  approvedTransactionId: number | null;
  clearSession: () => void;
  draft: DraftTransactionApi | null;
  mode: CaptureReviewMode;
  rawText: string;
  setApproved: (transactionId: number, draft: DraftTransactionApi) => void;
  setDraft: (draft: DraftTransactionApi | null, mode?: CaptureReviewMode) => void;
  setRawText: (rawText: string) => void;
  // Feature: statement import
  statementAccountId: number | null;
  statementAccountName: string | null;
  statementTransactions: ExtractedTransactionApi[];
  clearStatementSession: () => void;
  setStatementTransactions: (transactions: ExtractedTransactionApi[], accountId: number, accountName?: string | null) => void;
}

export const useCaptureDraftStore = create<CaptureDraftState>((set) => ({
  approvedDraft: null,
  approvedTransactionId: null,
  draft: null,
  mode: "create",
  rawText: "",
  statementAccountId: null,
  statementAccountName: null,
  statementTransactions: [],
  clearSession: () =>
    set({
      approvedDraft: null,
      approvedTransactionId: null,
      draft: null,
      mode: "create",
      rawText: ""
    }),
  setApproved: (transactionId, draft) =>
    set({
      approvedDraft: draft,
      approvedTransactionId: transactionId
    }),
  setDraft: (draft, mode = "create") => set({ draft, mode }),
  setRawText: (rawText) => set({ rawText }),
  // Feature: statement import
  clearStatementSession: () =>
    set({ statementAccountId: null, statementAccountName: null, statementTransactions: [] }),
  setStatementTransactions: (transactions, accountId, accountName) =>
    set({
      statementAccountId: accountId,
      statementAccountName: accountName ?? null,
      statementTransactions: transactions
    })
}));
