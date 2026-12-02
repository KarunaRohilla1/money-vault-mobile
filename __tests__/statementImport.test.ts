import {
  applyBulkPersonal,
  applyBulkShared,
  buildApprovePayload,
  buildInitialReviewTransactions,
  calculateReviewSummary,
  countConfiguredShared,
  countMissingCategory,
  detectDuplicates,
  extractedToDraftPayload,
  filterByDateRange,
  getMediumConfidenceSuggestion,
  initialReviewNotes,
  isSharedConfigValid,
  resolveInitialSuggestedCategoryId,
  resolveValidCategoryId,
  sanitizeTransactionDescription,
  STATEMENT_IMPORT_COPY,
  validateDateRange,
  type ReviewTransactionItem
} from "@/features/inbox/statementImportModel";
import { filterTransactionCategories } from "@/features/transactions/transactionFormModel";
import type { CategoryApi, ExtractedTransactionApi } from "@/services/api/types";

describe("statementImportModel", () => {
  describe("validateDateRange", () => {
    it("accepts a valid start and end date range", () => {
      expect(validateDateRange("2026-09-01", "2026-09-30")).toBeNull();
    });

    it("accepts equal start and end date (single day range)", () => {
      expect(validateDateRange("2026-09-15", "2026-09-15")).toBeNull();
    });

    it("rejects invalid range where start date > end date", () => {
      const error = validateDateRange("2026-10-01", "2026-09-01");
      expect(error).toBe(STATEMENT_IMPORT_COPY.errorDateRange);
    });

    it("rejects missing start date", () => {
      expect(validateDateRange("", "2026-09-30")).toBe(STATEMENT_IMPORT_COPY.errorStartRequired);
      expect(validateDateRange("   ", "2026-09-30")).toBe(STATEMENT_IMPORT_COPY.errorStartRequired);
    });

    it("rejects missing end date", () => {
      expect(validateDateRange("2026-09-01", "")).toBe(STATEMENT_IMPORT_COPY.errorEndRequired);
      expect(validateDateRange("2026-09-01", "  ")).toBe(STATEMENT_IMPORT_COPY.errorEndRequired);
    });
  });

  describe("filterByDateRange", () => {
    const sampleTransactions: ExtractedTransactionApi[] = [
      { amount: 100, date: "2026-09-01", description: "First of month", direction: "debit", rawLine: "1" },
      { amount: 250, date: "2026-09-15", description: "Mid-month groceries", direction: "debit", rawLine: "2" },
      { amount: 500, date: "2026-09-30", description: "End of month salary", direction: "credit", rawLine: "3" },
      { amount: 75, date: "2026-08-31", description: "Previous month", direction: "debit", rawLine: "4" },
      { amount: 120, date: "2026-10-01", description: "Next month", direction: "debit", rawLine: "5" }
    ];

    it("includes transactions on boundary dates inclusively", () => {
      const filtered = filterByDateRange(sampleTransactions, "2026-09-01", "2026-09-30");
      expect(filtered).toHaveLength(3);
      expect(filtered.map((t) => t.date)).toEqual(["2026-09-01", "2026-09-15", "2026-09-30"]);
    });

    it("excludes transactions strictly before start date or after end date", () => {
      const filtered = filterByDateRange(sampleTransactions, "2026-09-10", "2026-09-20");
      expect(filtered).toHaveLength(1);
      expect(filtered[0]?.description).toBe("Mid-month groceries");
    });

    it("returns empty list if no transactions match the range", () => {
      const filtered = filterByDateRange(sampleTransactions, "2026-07-01", "2026-07-31");
      expect(filtered).toHaveLength(0);
    });

    it("handles ISO timestamps with time component by slicing YYYY-MM-DD", () => {
      const txWithTimestamp: ExtractedTransactionApi[] = [
        { amount: 45, date: "2026-09-15T14:30:00Z", description: "Coffee", direction: "debit", rawLine: "Coffee" }
      ];
      const filtered = filterByDateRange(txWithTimestamp, "2026-09-15", "2026-09-15");
      expect(filtered).toHaveLength(1);
    });
  });

  describe("detectDuplicates", () => {
    it("flags extracted transactions that match existing drafts by date and amount", () => {
      const extracted: ExtractedTransactionApi[] = [
        { amount: 500, date: "2026-09-15", description: "Grocery Store", direction: "debit", rawLine: "tx 1" },
        { amount: 1200, date: "2026-09-16", description: "Electricity Bill", direction: "debit", rawLine: "tx 2" },
        { amount: 300, date: "2026-09-17", description: "Dinner", direction: "debit", rawLine: "tx 3" }
      ];

      const existingDrafts = [
        { amount: 500, date: "2026-09-15" },
        { amount: 80, date: "2026-09-15" } // same date, different amount
      ];

      const result = detectDuplicates(extracted, existingDrafts);
      expect(result[0]?.isDuplicate).toBe(true);
      expect(result[1]?.isDuplicate).toBe(false);
      expect(result[2]?.isDuplicate).toBe(false);
    });

    it("leaves all transactions unmarked when there are no existing drafts", () => {
      const extracted: ExtractedTransactionApi[] = [
        { amount: 100, date: "2026-09-01", description: "Tea", direction: "debit", rawLine: "tx" }
      ];
      const result = detectDuplicates(extracted, []);
      expect(result[0]?.isDuplicate).toBe(false);
    });

    it("does not mutate original transactions", () => {
      const original: ExtractedTransactionApi = {
        amount: 200,
        date: "2026-09-10",
        description: "Cab",
        direction: "debit",
        rawLine: "tx"
      };
      const result = detectDuplicates([original], [{ amount: 200, date: "2026-09-10" }]);
      expect(result[0]?.isDuplicate).toBe(true);
      expect(original.isDuplicate).toBeUndefined();
    });

    it("preserves backend-flagged isDuplicate when local matching also applies", () => {
      // This simulates the case where the backend already set isDuplicate: true
      // (e.g., for a rejected draft) and local detection also agrees
      const extracted: ExtractedTransactionApi[] = [
        { amount: 500, date: "2026-09-15", description: "Swiggy", direction: "debit", isDuplicate: true, rawLine: "tx" }
      ];
      const result = detectDuplicates(extracted, [{ amount: 500, date: "2026-09-15" }]);
      expect(result[0]?.isDuplicate).toBe(true);
    });

    it("preserves backend-flagged isDuplicate even when local matching has no match", () => {
      // Backend flagged it (e.g., rejected draft exists), local set has no match
      const extracted: ExtractedTransactionApi[] = [
        { amount: 500, date: "2026-09-15", description: "Swiggy", direction: "debit", isDuplicate: true, rawLine: "tx" }
      ];
      const result = detectDuplicates(extracted, []);  // empty local set
      expect(result[0]?.isDuplicate).toBe(true);
    });

    it("does not falsely flag non-matching transaction as duplicate", () => {
      const extracted: ExtractedTransactionApi[] = [
        { amount: 300, date: "2026-09-20", description: "New item", direction: "debit", isDuplicate: false, rawLine: "tx" }
      ];
      const result = detectDuplicates(extracted, []);
      expect(result[0]?.isDuplicate).toBe(false);
    });
  });

  describe("extractedToDraftPayload", () => {
    it("maps debit direction to Expense draft payload", () => {
      const tx: ExtractedTransactionApi = {
        amount: 350.5,
        date: "2026-09-12",
        description: "Supermarket Purchase",
        direction: "debit",
        rawLine: "12-Sep-2026 Supermarket 350.50 DR"
      };

      const payload = extractedToDraftPayload(tx, 42);
      expect(payload).toEqual({
        accountId: 42,
        accountName: null,
        amount: 350.5,
        date: "2026-09-12",
        merchant: "Supermarket Purchase",
        notes: null,
        rawText: "12-Sep-2026 Supermarket 350.50 DR",
        source: "statement-import",
        transactionType: "Expense"
      });
    });

    it("persists and carries accountId and accountName in draft payload", () => {
      const tx: ExtractedTransactionApi = {
        accountId: 5,
        accountName: "HDFC Salary",
        amount: 1500,
        date: "2026-09-15",
        description: "Grocery Store",
        direction: "debit",
        rawLine: "15-Sep-2026 Grocery Store 1500.00 DR"
      };

      const payload = extractedToDraftPayload(tx, 5, "HDFC Salary");
      expect(payload.accountId).toBe(5);
      expect(payload.accountName).toBe("HDFC Salary");
    });

    it("maps separate description and notes fields correctly", () => {
      const tx: ExtractedTransactionApi = {
        amount: 500,
        date: "2026-09-12",
        description: "Starbucks Coffee",
        direction: "debit",
        notes: "Card payment at Terminal #402",
        rawLine: "2026-09-12 Starbucks Coffee Card payment at Terminal #402 500.00 DR"
      };

      const payload = extractedToDraftPayload(tx, 42);
      expect(payload.merchant).toBe("Starbucks Coffee");
      expect(payload.notes).toBe("Card payment at Terminal #402");
      expect(payload.rawText).toBe("2026-09-12 Starbucks Coffee Card payment at Terminal #402 500.00 DR");
    });

    it("maps credit direction to Income draft payload", () => {
      const tx: ExtractedTransactionApi = {
        amount: 25000,
        date: "2026-09-30",
        description: "Monthly Salary Deposit",
        direction: "credit",
        rawLine: "30-Sep-2026 Salary 25000.00 CR"
      };

      const payload = extractedToDraftPayload(tx, 10);
      expect(payload.transactionType).toBe("Income");
      expect(payload.amount).toBe(25000);
      expect(payload.accountId).toBe(10);
      expect(payload.source).toBe("statement-import");
    });

    it("never creates approved or posted transactions directly (draft creation invariant)", () => {
      const tx: ExtractedTransactionApi = {
        amount: 100,
        date: "2026-09-01",
        description: "Test",
        direction: "debit",
        rawLine: "test"
      };
      const payload = extractedToDraftPayload(tx, 1);
      // Ensure no auto-approval flag is sent in create payload
      expect((payload as unknown as Record<string, unknown>).approvedAt).toBeUndefined();
      expect((payload as unknown as Record<string, unknown>).status).toBeUndefined();
    });

    it("handles long merchant descriptions and large amounts cleanly", () => {
      const longDescription =
        "ACH Electronic Withdrawal - Consolidated Superstore Retail Group LLC Store #84920 Point of Sale";
      const largeAmount = 1450000.75;
      const tx: ExtractedTransactionApi = {
        amount: largeAmount,
        date: "2026-09-20",
        description: longDescription,
        direction: "debit",
        rawLine: `20-Sep-2026 ${longDescription} 1,450,000.75 DR`
      };

      const payload = extractedToDraftPayload(tx, 99);
      expect(payload.merchant).toBe(longDescription);
      expect(payload.amount).toBe(largeAmount);
      expect(payload.accountId).toBe(99);
      expect(payload.transactionType).toBe("Expense");
    });

    it("preserves alphanumeric references and transaction IDs in merchant and notes", () => {
      const tx: ExtractedTransactionApi = {
        amount: 1200,
        date: "2026-08-14",
        description: "UPI/428919248291/Merchant Payment",
        direction: "debit",
        notes: "Ref#98765",
        rawLine: "2026-08-14 UPI/428919248291/Merchant Payment Ref#98765 1200.00 DR"
      };

      const payload = extractedToDraftPayload(tx, 5);
      expect(payload.merchant).toBe("UPI/428919248291/Merchant Payment");
      expect(payload.notes).toBe("Ref#98765");
      expect(payload.rawText).toBe("2026-08-14 UPI/428919248291/Merchant Payment Ref#98765 1200.00 DR");
    });

    it("strips leading dots, bullets, and list numbers when constructing draft payloads", () => {
      const txWithLeadingDot: ExtractedTransactionApi = {
        amount: 350,
        date: "2026-08-10",
        description: ". Swiggy Order",
        direction: "debit",
        rawLine: "2026-08-10 . Swiggy Order 350.00 DR"
      };
      const payloadDot = extractedToDraftPayload(txWithLeadingDot, 1);
      expect(payloadDot.merchant).toBe("Swiggy Order");

      const txWithBullet: ExtractedTransactionApi = {
        amount: 250,
        date: "2026-08-11",
        description: "• Uber Rides",
        direction: "debit",
        rawLine: "2026-08-11 • Uber Rides 250.00 DR"
      };
      const payloadBullet = extractedToDraftPayload(txWithBullet, 1);
      expect(payloadBullet.merchant).toBe("Uber Rides");

      const txWithListNum: ExtractedTransactionApi = {
        amount: 500,
        date: "2026-08-12",
        description: "1. Amazon Store",
        direction: "debit",
        rawLine: "1. 2026-08-12 Amazon Store 500.00 DR"
      };
      const payloadListNum = extractedToDraftPayload(txWithListNum, 1);
      expect(payloadListNum.merchant).toBe("Amazon Store");
    });
  });

  describe("sanitizeTransactionDescription", () => {
    it("strips leading dots without touching internal dots in domains or abbreviations", () => {
      expect(sanitizeTransactionDescription(". Swiggy Order")).toBe("Swiggy Order");
      expect(sanitizeTransactionDescription(".. Swiggy Order")).toBe("Swiggy Order");
      expect(sanitizeTransactionDescription(".Swiggy")).toBe("Swiggy");
      expect(sanitizeTransactionDescription("Amazon.com Store")).toBe("Amazon.com Store");
      expect(sanitizeTransactionDescription("St. Marks Road Cafe")).toBe("St. Marks Road Cafe");
      expect(sanitizeTransactionDescription("U.S. Polo Assn.")).toBe("U.S. Polo Assn");
    });

    it("strips bullets and middle dots", () => {
      expect(sanitizeTransactionDescription("• Netflix Subscription")).toBe("Netflix Subscription");
      expect(sanitizeTransactionDescription("· Starbucks Coffee")).toBe("Starbucks Coffee");
      expect(sanitizeTransactionDescription("● Zepto Delivery")).toBe("Zepto Delivery");
    });

    it("strips leading list item numbers", () => {
      expect(sanitizeTransactionDescription("1. Swiggy Order")).toBe("Swiggy Order");
      expect(sanitizeTransactionDescription("12) Uber Rides")).toBe("Uber Rides");
      expect(sanitizeTransactionDescription("3. Starbucks")).toBe("Starbucks");
    });

    it("preserves legitimate numeric IDs, slashes, and colon references", () => {
      expect(sanitizeTransactionDescription("UPI/428919248291/Merchant")).toBe("UPI/428919248291/Merchant");
      expect(sanitizeTransactionDescription("Ref#12345 Payment")).toBe("Ref#12345 Payment");
      expect(sanitizeTransactionDescription("REF:987654321 Annual Interest")).toBe("REF:987654321 Annual Interest");
    });
  });

  describe("Shared Expense Support in Statement Import", () => {
    const sampleItems: ReviewTransactionItem[] = [
      {
        amount: 500,
        date: "2026-09-15",
        description: "Dinner with flatmates",
        direction: "debit",
        rawLine: "Dinner",
        scope: "Personal"
      },
      {
        amount: 1200,
        date: "2026-09-16",
        description: "Electricity Bill",
        direction: "debit",
        rawLine: "Electricity",
        scope: "Personal"
      },
      {
        amount: 3000,
        date: "2026-09-17",
        description: "Groceries",
        direction: "debit",
        rawLine: "Groceries",
        scope: "Personal"
      },
      {
        amount: 50000,
        date: "2026-09-20",
        description: "Salary",
        direction: "credit",
        rawLine: "Salary",
        scope: "Personal"
      }
    ];

    describe("isSharedConfigValid", () => {
      it("considers Personal transactions always valid", () => {
        expect(isSharedConfigValid(sampleItems[0]!)).toBe(true);
      });

      it("rejects Shared transactions without a shared vault ID", () => {
        const item: ReviewTransactionItem = {
          ...sampleItems[0]!,
          scope: "Shared",
          sharedVaultId: 0
        };
        expect(isSharedConfigValid(item)).toBe(false);
      });

      it("validates Equal split when shared vault is selected", () => {
        const item: ReviewTransactionItem = {
          ...sampleItems[0]!,
          scope: "Shared",
          sharedVaultId: 10,
          splitType: "Equal"
        };
        expect(isSharedConfigValid(item)).toBe(true);
      });

      it("validates Percentage split when percentages total exactly 100%", () => {
        const validItem: ReviewTransactionItem = {
          ...sampleItems[0]!,
          allocationPercentages: { "1": "60", "2": "40" },
          scope: "Shared",
          sharedVaultId: 10,
          splitType: "Percentage"
        };
        expect(isSharedConfigValid(validItem)).toBe(true);

        const invalidItem: ReviewTransactionItem = {
          ...sampleItems[0]!,
          allocationPercentages: { "1": "50", "2": "40" },
          scope: "Shared",
          sharedVaultId: 10,
          splitType: "Percentage"
        };
        expect(isSharedConfigValid(invalidItem)).toBe(false);
      });

      it("validates Fixed Amount split when share amounts total the transaction amount", () => {
        const validItem: ReviewTransactionItem = {
          ...sampleItems[0]!, // amount: 500
          allocationAmounts: { "1": "250", "2": "250" },
          scope: "Shared",
          sharedVaultId: 10,
          splitType: "Fixed Amount"
        };
        expect(isSharedConfigValid(validItem)).toBe(true);

        const invalidItem: ReviewTransactionItem = {
          ...sampleItems[0]!,
          allocationAmounts: { "1": "200", "2": "200" }, // totals 400 != 500
          scope: "Shared",
          sharedVaultId: 10,
          splitType: "Fixed Amount"
        };
        expect(isSharedConfigValid(invalidItem)).toBe(false);
      });
    });

    describe("calculateReviewSummary", () => {
      it("computes accurate summary statistics across personal and shared classifications", () => {
        const items: ReviewTransactionItem[] = [
          { ...sampleItems[0]!, scope: "Personal" }, // debit 500
          { ...sampleItems[1]!, scope: "Shared", sharedVaultId: 10, splitType: "Equal" }, // debit 1200
          { ...sampleItems[3]!, scope: "Personal" } // credit 50000
        ];
        const selected = { 0: true, 1: true, 2: true };

        const summary = calculateReviewSummary(items, selected);
        expect(summary.totalCount).toBe(3);
        expect(summary.selectedCount).toBe(3);
        expect(summary.personalCount).toBe(2);
        expect(summary.sharedCount).toBe(1);
        expect(summary.totalDebitAmount).toBe(1700);
        expect(summary.totalCreditAmount).toBe(50000);
        expect(summary.needsConfigurationCount).toBe(0);
        expect(summary.canApprove).toBe(true);
      });

      it("flags incomplete shared transactions and prevents approval", () => {
        const items: ReviewTransactionItem[] = [
          { ...sampleItems[0]!, scope: "Personal" },
          {
            ...sampleItems[1]!,
            allocationPercentages: { "1": "50" }, // incomplete, only 50%
            scope: "Shared",
            sharedVaultId: 10,
            splitType: "Percentage"
          }
        ];
        const selected = { 0: true, 1: true };

        const summary = calculateReviewSummary(items, selected);
        expect(summary.sharedCount).toBe(1);
        expect(summary.needsConfigurationCount).toBe(1);
        expect(summary.canApprove).toBe(false); // approval prevented!
      });
    });

    describe("Bulk classification and configuration", () => {
      it("applies bulk Personal classification and clears split fields", () => {
        const items: ReviewTransactionItem[] = [
          { ...sampleItems[0]!, scope: "Shared", sharedVaultId: 10, splitType: "Equal" },
          { ...sampleItems[1]!, scope: "Shared", sharedVaultId: 10, splitType: "Equal" }
        ];
        const selected = { 0: true, 1: true };

        const result = applyBulkPersonal(items, selected);
        expect(result[0]?.scope).toBe("Personal");
        expect(result[0]?.sharedVaultId).toBeUndefined();
        expect(result[1]?.scope).toBe("Personal");
        expect(result[1]?.sharedVaultId).toBeUndefined();
      });

      it("applies bulk Shared configuration to all selected transactions", () => {
        const selected = { 0: true, 1: true, 2: false };
        const result = applyBulkShared(sampleItems, selected, {
          participantVaults: [101, 102],
          sharedVaultId: 5,
          splitType: "Equal"
        });

        expect(result[0]?.scope).toBe("Shared");
        expect(result[0]?.sharedVaultId).toBe(5);
        expect(result[0]?.splitType).toBe("Equal");
        expect(result[0]?.participantVaults).toEqual([101, 102]);

        expect(result[1]?.scope).toBe("Shared");
        expect(result[1]?.sharedVaultId).toBe(5);

        // Unselected transaction remains unchanged
        expect(result[2]?.scope).toBe("Personal");
        expect(result[2]?.sharedVaultId).toBeUndefined();
      });

      it("counts configured shared transactions accurately for overwrite confirmation", () => {
        const items: ReviewTransactionItem[] = [
          { ...sampleItems[0]!, scope: "Shared", sharedVaultId: 5 },
          { ...sampleItems[1]!, scope: "Personal" },
          { ...sampleItems[2]!, scope: "Shared", sharedVaultId: 5 }
        ];
        expect(countConfiguredShared(items, { 0: true, 1: true, 2: true })).toBe(2);
        expect(countConfiguredShared(items, { 1: true })).toBe(0);
      });
    });

    describe("Individual overrides after bulk actions", () => {
      it("allows individual customization of a transaction after bulk configuration", () => {
        // Step 1: Apply bulk Equal split to both transactions
        const bulkConfigured = applyBulkShared(sampleItems.slice(0, 2), { 0: true, 1: true }, {
          participantVaults: [101, 102],
          sharedVaultId: 5,
          splitType: "Equal"
        });

        expect(bulkConfigured[0]?.splitType).toBe("Equal");
        expect(bulkConfigured[1]?.splitType).toBe("Equal");

        // Step 2: Override item 0 to Percentage split individually
        const overridden = [...bulkConfigured];
        overridden[0] = {
          ...overridden[0]!,
          allocationPercentages: { "101": "70", "102": "30" },
          splitType: "Percentage"
        };

        // Item 0 is overridden
        expect(overridden[0]?.splitType).toBe("Percentage");
        expect(overridden[0]?.allocationPercentages).toEqual({ "101": "70", "102": "30" });

        // Item 1 remains with bulk Equal split
        expect(overridden[1]?.splitType).toBe("Equal");
      });
    });

    describe("Different transaction amounts under common split configuration", () => {
      it("supports different amounts under a common Percentage split configuration", () => {
        const txA: ReviewTransactionItem = {
          amount: 500,
          date: "2026-09-01",
          description: "Lunch",
          direction: "debit",
          rawLine: "Lunch",
          scope: "Personal"
        };
        const txB: ReviewTransactionItem = {
          amount: 2400,
          date: "2026-09-02",
          description: "Hotel",
          direction: "debit",
          rawLine: "Hotel",
          scope: "Personal"
        };

        const configured = applyBulkShared([txA, txB], { 0: true, 1: true }, {
          allocationPercentages: { "1": "60", "2": "40" },
          participantVaults: [1, 2],
          sharedVaultId: 8,
          splitType: "Percentage"
        });

        const payloadA = buildApprovePayload(configured[0]!, 1);
        const payloadB = buildApprovePayload(configured[1]!, 1);

        expect(payloadA.amount).toBe(500);
        expect(payloadA.percentageAllocations).toEqual({ "1": 60, "2": 40 });

        expect(payloadB.amount).toBe(2400);
        expect(payloadB.percentageAllocations).toEqual({ "1": 60, "2": 40 });
      });
    });

    describe("Duplicate detection across classifications", () => {
      it("flags potential duplicates regardless of Personal or Shared classification without deleting them", () => {
        const personalTx: ExtractedTransactionApi = {
          amount: 450,
          date: "2026-09-10",
          description: "Coffee Shop",
          direction: "debit",
          rawLine: "Coffee"
        };
        const sharedTx: ExtractedTransactionApi = {
          amount: 1500,
          date: "2026-09-12",
          description: "Shared Dinner",
          direction: "debit",
          rawLine: "Dinner"
        };

        const existingDrafts = [
          { amount: 450, date: "2026-09-10" },
          { amount: 1500, date: "2026-09-12" }
        ];

        const annotated = detectDuplicates([personalTx, sharedTx], existingDrafts);
        expect(annotated[0]?.isDuplicate).toBe(true);
        expect(annotated[1]?.isDuplicate).toBe(true);

        // Neither transaction was removed or skipped
        expect(annotated).toHaveLength(2);
      });
    });

    describe("buildApprovePayload", () => {
      it("builds a clean Personal approve payload without shared fields", () => {
        const item: ReviewTransactionItem = {
          amount: 350,
          date: "2026-09-15",
          description: "Book Store",
          direction: "debit",
          notes: "Store #104 order",
          rawLine: "Book Store Store #104 order 350.00 DR",
          scope: "Personal"
        };

        const payload = buildApprovePayload(item, 7, 3);
        expect(payload).toEqual({
          accountId: 7,
          amount: 350,
          categoryId: 3,
          date: "2026-09-15",
          merchant: "Book Store",
          notes: "Store #104 order",
          transactionType: "Expense"
        });
        expect(payload.beneficiaryVaultId).toBeUndefined();
        expect(payload.allocationMethod).toBeUndefined();
      });

      it("handles null notes cleanly when approving", () => {
        const item: ReviewTransactionItem = {
          amount: 150,
          date: "2026-09-15",
          description: "Bakery",
          direction: "debit",
          rawLine: "Bakery 150.00 DR",
          scope: "Personal"
        };

        const payload = buildApprovePayload(item, 7, 3);
        expect(payload.notes).toBeNull();
      });

      it("preserves individual item accountId when building approve payload", () => {
        const item: ReviewTransactionItem = {
          accountId: 9,
          accountName: "Savings Account",
          amount: 800,
          date: "2026-09-18",
          description: "Utility Bill",
          direction: "debit",
          rawLine: "18-Sep-2026 Utility Bill 800.00 DR",
          scope: "Personal"
        };

        const payload = buildApprovePayload(item, 1);
        expect(payload.accountId).toBe(9);
      });

      it("builds a complete Shared approve payload with beneficiary and split fields", () => {
        const item: ReviewTransactionItem = {
          allocationPercentages: { "1": "50", "2": "50" },
          amount: 1000,
          date: "2026-09-16",
          description: "WiFi Bill",
          direction: "debit",
          participantVaults: [1, 2],
          rawLine: "WiFi Bill 1000.00 DR",
          scope: "Shared",
          sharedVaultId: 20,
          splitType: "Percentage"
        };

        const payload = buildApprovePayload(item, 7, 3);
        expect(payload.beneficiaryVaultId).toBe(20);
        expect(payload.allocationMethod).toBe("Percentage");
        expect(payload.participantVaults).toEqual([1, 2]);
        expect(payload.percentageAllocations).toEqual({ "1": 50, "2": 50 });
      });
    });

    describe("Statement review form alignment helpers", () => {
      it("preserves explicit notes and falls back to sanitized description when notes are empty", () => {
        expect(initialReviewNotes("• Swiggy Order", null)).toBe("Swiggy Order");
        expect(initialReviewNotes("Starbucks Coffee", "Card payment at Terminal #402")).toBe(
          "Card payment at Terminal #402"
        );
        expect(initialReviewNotes("", null)).toBeNull();
      });

      it("initializes Shared scope for debit transactions when active vault is Shared, keeping credits Personal", () => {
        const extracted: ExtractedTransactionApi[] = [
          { amount: 500, date: "2026-09-10", description: "• Dinner", direction: "debit", rawLine: "Dinner" },
          { amount: 2500, date: "2026-09-11", description: "Refund", direction: "credit", rawLine: "Refund" }
        ];

        const sharedVaultItems = buildInitialReviewTransactions(extracted, 10, "Joint Card", true, 55);
        expect(sharedVaultItems[0]?.scope).toBe("Shared");
        expect(sharedVaultItems[0]?.sharedVaultId).toBe(55);
        expect(sharedVaultItems[0]?.splitType).toBe("Equal");
        expect(sharedVaultItems[0]?.notes).toBe("Dinner");
        expect(sharedVaultItems[1]?.scope).toBe("Personal");
        expect(sharedVaultItems[1]?.sharedVaultId).toBeUndefined();
      });

      it("counts selected transactions missing a valid categoryId", () => {
        const items: ReviewTransactionItem[] = [
          { amount: 100, categoryId: 4, date: "2026-09-01", description: "A", direction: "debit", rawLine: "A", scope: "Personal" },
          { amount: 200, date: "2026-09-02", description: "B", direction: "debit", rawLine: "B", scope: "Personal" },
          { amount: 300, categoryId: 0, date: "2026-09-03", description: "C", direction: "debit", rawLine: "C", scope: "Personal" }
        ];

        expect(countMissingCategory(items, { 0: true, 1: true, 2: false })).toBe(1);
        expect(countMissingCategory(items, { 0: true, 1: true, 2: true })).toBe(2);
        expect(countMissingCategory(items, { 0: true })).toBe(0);
      });

      it("filters categories by transaction type, shared system restriction, and search query", () => {
        const categories: CategoryApi[] = [
          { categoryType: "Expense", emoji: "🍔", id: 1, isSystem: true, name: "Food", parentCategory: "Dining" },
          { categoryType: "Expense", emoji: "🎮", id: 2, isSystem: false, name: "Custom Gaming", parentCategory: null },
          { categoryType: "Income", emoji: "💼", id: 3, isSystem: true, name: "Salary", parentCategory: null }
        ];

        expect(filterTransactionCategories(categories, "Income", "Personal").map((c) => c.id)).toEqual([3]);
        expect(filterTransactionCategories(categories, "Expense", "Personal").map((c) => c.id)).toEqual([1, 2]);
        expect(filterTransactionCategories(categories, "Expense", "Shared").map((c) => c.id)).toEqual([1]);
        expect(filterTransactionCategories(categories, "Expense", "Personal", "gaming").map((c) => c.id)).toEqual([2]);
      });
    });

    describe("Smart categorisation suggestions", () => {
      const categories: CategoryApi[] = [
        { categoryType: "Expense", emoji: "🛵", id: 1, isSystem: true, name: "Food Delivery", parentCategory: "Food & Drinks" },
        { categoryType: "Expense", emoji: "🧋", id: 2, isSystem: false, name: "Custom Boba", parentCategory: null },
        { categoryType: "Expense", emoji: "🛒", id: 3, isSystem: true, name: "Groceries", parentCategory: "Household" },
        { categoryType: "Income", emoji: "💼", id: 4, isSystem: true, name: "Salary", parentCategory: null }
      ];

      it("preselects only high-confidence (85+) valid suggestions and leaves medium/low uncategorised", () => {
        const extracted: ExtractedTransactionApi[] = [
          {
            amount: 450,
            categoryConfidence: 90,
            date: "2026-09-10",
            description: "Swiggy",
            direction: "debit",
            rawLine: "Swiggy",
            suggestedCategoryId: 1,
            suggestedCategoryName: "Food Delivery",
            suggestionSource: "history"
          },
          {
            amount: 600,
            categoryConfidence: 78,
            date: "2026-09-11",
            description: "Blinkit",
            direction: "debit",
            rawLine: "Blinkit",
            suggestedCategoryId: 3,
            suggestedCategoryName: "Groceries",
            suggestionSource: "keyword"
          },
          {
            amount: 200,
            categoryConfidence: 35,
            date: "2026-09-12",
            description: "UPI PhonePe",
            direction: "debit",
            rawLine: "UPI PhonePe",
            suggestedCategoryId: 1,
            suggestedCategoryName: "Food Delivery",
            suggestionSource: "ambiguous_upi"
          }
        ];

        const items = buildInitialReviewTransactions(extracted, 1, "HDFC", false, null, categories);
        expect(items[0]?.categoryId).toBe(1);
        expect(items[1]?.categoryId).toBeNull();
        expect(items[2]?.categoryId).toBeNull();

        expect(getMediumConfidenceSuggestion(items[0]!, categories)).toBeNull();
        expect(getMediumConfidenceSuggestion(items[1]!, categories)).toEqual({
          categoryId: 3,
          categoryName: "Groceries",
          confidence: 78
        });
        expect(getMediumConfidenceSuggestion(items[2]!, categories)).toBeNull();
      });

      it("rejects custom categories on Shared Vaults and incompatible Income/Expense categories", () => {
        const customForShared: ExtractedTransactionApi = {
          amount: 250,
          categoryConfidence: 92,
          date: "2026-09-10",
          description: "Boba",
          direction: "debit",
          rawLine: "Boba",
          suggestedCategoryId: 2,
          suggestedCategoryName: "Custom Boba",
          suggestionSource: "history"
        };
        const expenseOnCredit: ExtractedTransactionApi = {
          amount: 250,
          categoryConfidence: 92,
          date: "2026-09-10",
          description: "Refund",
          direction: "credit",
          rawLine: "Refund",
          suggestedCategoryId: 1,
          suggestedCategoryName: "Food Delivery",
          suggestionSource: "history"
        };

        expect(resolveInitialSuggestedCategoryId(customForShared, "Shared", categories)).toBeNull();
        expect(resolveInitialSuggestedCategoryId(customForShared, "Personal", categories)).toBe(2);
        expect(resolveInitialSuggestedCategoryId(expenseOnCredit, "Personal", categories)).toBeNull();
      });

      it("revalidates and clears custom categories when bulk-switching from Personal to Shared", () => {
        const items: ReviewTransactionItem[] = [
          {
            amount: 300,
            categoryId: 2, // Custom non-system category
            date: "2026-09-10",
            description: "Boba",
            direction: "debit",
            rawLine: "Boba",
            scope: "Personal"
          },
          {
            amount: 500,
            categoryId: 1, // System category
            date: "2026-09-10",
            description: "Swiggy",
            direction: "debit",
            rawLine: "Swiggy",
            scope: "Personal"
          }
        ];

        const updated = applyBulkShared(
          items,
          { 0: true, 1: true },
          { participantVaults: [1, 2], sharedVaultId: 20, splitType: "Equal" },
          categories
        );

        expect(updated[0]?.categoryId).toBeNull();
        expect(updated[1]?.categoryId).toBe(1);
        expect(resolveValidCategoryId(4, "credit", "Personal", categories)).toBe(4);
      });
    });
  });
});
