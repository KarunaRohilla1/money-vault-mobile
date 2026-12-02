import { create } from "zustand";

interface TransactionUpdateBannerState {
  updatedTransactionId: number | null;
  markTransactionUpdated: (transactionId: number) => void;
  clearUpdatedTransaction: () => void;
}

export const useTransactionUpdateBannerStore = create<TransactionUpdateBannerState>((set) => ({
  updatedTransactionId: null,
  markTransactionUpdated: (transactionId) => set({ updatedTransactionId: transactionId }),
  clearUpdatedTransaction: () => set({ updatedTransactionId: null })
}));
