import { useTransactionUpdateBannerStore } from "@/features/transactions/transactionUpdateBannerStore";

describe("transaction update banner store", () => {
  beforeEach(() => {
    useTransactionUpdateBannerStore.getState().clearUpdatedTransaction();
  });

  it("tracks and clears the updated transaction id", () => {
    expect(useTransactionUpdateBannerStore.getState().updatedTransactionId).toBeNull();

    useTransactionUpdateBannerStore.getState().markTransactionUpdated(42);
    expect(useTransactionUpdateBannerStore.getState().updatedTransactionId).toBe(42);

    useTransactionUpdateBannerStore.getState().clearUpdatedTransaction();
    expect(useTransactionUpdateBannerStore.getState().updatedTransactionId).toBeNull();
  });
});
