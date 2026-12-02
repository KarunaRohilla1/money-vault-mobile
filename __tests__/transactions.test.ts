import * as XLSX from "xlsx";

import { invalidateTransactionDependents } from "@/features/transactions/api";
import { transactionIconName } from "@/features/transactions/transactionIconModel";
import {
  activeFilterCount,
  applyDatePreset,
  clearFilters,
  dedupeCategoriesById,
  EMPTY_FILTERS,
  filterCategoriesForSearch,
  filterValidationError,
  selectedCategories,
  toApiFilters,
  toggleId,
  transactionDisplayText
} from "@/features/transactions/transactionFilterModel";
import {
  adjacentMonth,
  buildMonths,
  filterTransactionsByDateRange,
  groupMonthsByYear,
  monthDateBounds,
  transactionsToCsv,
  transactionsToXlsxBase64,
  transactionXlsxFilename,
  validateExportDateRange
} from "@/features/transactions/transactionHistoryModel";
import { transactionLayout, transactionRowWidthRules, transactionSpacing, transactionWidthRules } from "@/features/transactions/transactionLayout";
import {
  ALLOCATION_EQUAL,
  ALLOCATION_FIXED,
  ALLOCATION_PERCENTAGE,
  amountError,
  buildTransactionPayload,
  defaultSplitValues,
  rebalanceTwoParticipantAmounts,
  rebalanceTwoParticipantPercentages,
  splitPreview,
  transactionFormErrors,
  type SplitParticipant,
  type TransactionFormValues
} from "@/features/transactions/transactionFormModel";
import { queryClient } from "@/lib/queryClient";
import { queryKeys } from "@/lib/queryKeys";
import type { AccountApi, CategoryApi, TransactionHistoryItemApi } from "@/services/api/types";

const participants: SplitParticipant[] = [
  { id: 4, isCurrent: true, name: "Karuna Rohilla" },
  { id: 5, name: "Asfar Sharief" }
];

const validForm: TransactionFormValues = {
  accountId: 1,
  allocationAmounts: { "4": "225", "5": "225" },
  allocationPercentages: { "4": "50", "5": "50" },
  amount: "450",
  categoryId: 2,
  date: "2026-07-10",
  expenseScope: "Personal",
  notes: "Coffee",
  sharedVaultId: 40,
  splitType: ALLOCATION_EQUAL,
  transactionType: "Expense"
};

describe("transaction form model", () => {
  it("validates amount using the legacy greater-than-zero rule", () => {
    expect(amountError("")).toBe("Amount is required.");
    expect(amountError("abc")).toBe("Amount must be a number.");
    expect(amountError("0")).toBe("Amount must be greater than zero.");
    expect(amountError("-1")).toBe("Amount must be greater than zero.");
    expect(amountError("450")).toBeNull();
  });

  it("validates required account, category, and date selections", () => {
    expect(transactionFormErrors({ ...validForm, accountId: 0 }, participants).accountId).toBe("Choose an account.");
    expect(transactionFormErrors({ ...validForm, categoryId: 0 }, participants).categoryId).toBe("Choose a category.");
    expect(transactionFormErrors({ ...validForm, date: "2026-02-31" }, participants).date).toBe("Date must be a valid calendar date.");
  });

  it("builds a personal expense payload without split fields", () => {
    expect(buildTransactionPayload(validForm, participants, null)).toEqual({
      accountId: 1,
      amount: 450,
      categoryId: 2,
      date: "2026-07-10",
      notes: "Coffee",
      transactionType: "Expense"
    });
  });

  it("builds a personal income payload with the selected income type", () => {
    expect(buildTransactionPayload({ ...validForm, expenseScope: "Personal", transactionType: "Income" }, participants, null)).toMatchObject({
      transactionType: "Income"
    });
  });

  it("previews equal split percentages and amounts live", () => {
    expect(splitPreview(450, ALLOCATION_EQUAL, participants, validForm)).toEqual([
      { amount: 225, id: 4, isCurrent: true, name: "Karuna Rohilla", percentage: 50 },
      { amount: 225, id: 5, isCurrent: false, name: "Asfar Sharief", percentage: 50 }
    ]);
  });

  it("shows shared participants in split preview before an amount is entered", () => {
    expect(splitPreview(0, ALLOCATION_EQUAL, participants, validForm)).toEqual([
      { amount: 0, id: 4, isCurrent: true, name: "Karuna Rohilla", percentage: 50 },
      { amount: 0, id: 5, isCurrent: false, name: "Asfar Sharief", percentage: 50 }
    ]);
  });

  it("requires percentage splits to total 100", () => {
    const invalid = {
      ...validForm,
      allocationPercentages: { "4": "60", "5": "30" },
      expenseScope: "Shared",
      splitType: ALLOCATION_PERCENTAGE
    } satisfies TransactionFormValues;

    expect(transactionFormErrors(invalid, participants).split).toBe("Split percentages must total 100%.");
    expect(transactionFormErrors({ ...invalid, allocationPercentages: { "4": "60", "5": "40" } }, participants).split).toBeUndefined();
  });

  it("requires fixed splits to total the transaction amount", () => {
    const invalid = {
      ...validForm,
      allocationAmounts: { "4": "200", "5": "200" },
      expenseScope: "Shared",
      splitType: ALLOCATION_FIXED
    } satisfies TransactionFormValues;

    expect(transactionFormErrors(invalid, participants).split).toBe("Fixed split amounts must total the transaction amount.");
    expect(transactionFormErrors({ ...invalid, allocationAmounts: { "4": "225", "5": "225" } }, participants).split).toBeUndefined();
  });

  it("builds shared transaction payloads using backend split fields", () => {
    expect(buildTransactionPayload({ ...validForm, expenseScope: "Shared", splitType: ALLOCATION_PERCENTAGE }, participants, null)).toEqual({
      accountId: 1,
      allocationMethod: "Percentage",
      amount: 450,
      beneficiaryVaultId: 40,
      categoryId: 2,
      date: "2026-07-10",
      notes: "Coffee",
      participantVaults: [4, 5],
      percentageAllocations: { "4": 50, "5": 50 },
      transactionType: "Expense"
    });
  });

  it("can force the active shared vault as beneficiary", () => {
    expect(buildTransactionPayload({ ...validForm, expenseScope: "Shared" }, participants, 44).beneficiaryVaultId).toBe(44);
  });

  it("creates default split values for percentage and fixed editors", () => {
    expect(defaultSplitValues(participants, 451)).toEqual({
      allocationAmounts: { "4": "225.5", "5": "225.5" },
      allocationPercentages: { "4": "50", "5": "50" }
    });
  });

  it("auto-balances a two-person percentage split to 100%", () => {
    expect(rebalanceTwoParticipantPercentages(participants, { "4": "50", "5": "50" }, 4, "65")).toEqual({
      "4": "65",
      "5": "35"
    });
  });

  it("caps two-person percentage splits between 0 and 100", () => {
    expect(rebalanceTwoParticipantPercentages(participants, { "4": "50", "5": "50" }, 4, "125")).toEqual({
      "4": "100",
      "5": "0"
    });
    expect(rebalanceTwoParticipantPercentages(participants, { "4": "50", "5": "50" }, 4, "-10")).toEqual({
      "4": "0",
      "5": "100"
    });
  });

  it("auto-balances a two-person fixed split to the transaction amount", () => {
    expect(rebalanceTwoParticipantAmounts(participants, { "4": "225", "5": "225" }, 4, "300", 450)).toEqual({
      "4": "300",
      "5": "150"
    });
  });

  it("does not guess the remaining allocation for larger shared groups", () => {
    const threeParticipants = [...participants, { id: 6, name: "Third Person" }];

    expect(rebalanceTwoParticipantPercentages(threeParticipants, { "4": "33", "5": "33", "6": "34" }, 4, "60")).toEqual({
      "4": "60",
      "5": "33",
      "6": "34"
    });
  });
});

describe("transaction query invalidation", () => {
  afterEach(() => {
    queryClient.clear();
    jest.restoreAllMocks();
  });

  it("invalidates shared queries only when a shared vault id is supplied", () => {
    const invalidateSpy = jest.spyOn(queryClient, "invalidateQueries");

    invalidateTransactionDependents("4", 40);

    expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: queryKeys.transactions.root });
    expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: queryKeys.accounts.root });
    expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: queryKeys.categories.root });
    expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: queryKeys.dashboard.current("4") });
    expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: queryKeys.shared.root });
    expect(invalidateSpy).not.toHaveBeenCalledWith({ queryKey: queryKeys.transfers.root });
  });
});

describe("transaction history helpers", () => {
  it("generates dynamic months from newest to oldest without a fixed cutoff", () => {
    expect(buildMonths("2026-04", "2026-07")).toEqual(["2026-07", "2026-06", "2026-05", "2026-04"]);
  });

  it("groups generated months by year for the month selector", () => {
    expect(groupMonthsByYear(["2026-01", "2025-12"], "en-IN")).toEqual([
      { months: [{ label: "January", value: "2026-01" }], year: "2026" },
      { months: [{ label: "December", value: "2025-12" }], year: "2025" }
    ]);
  });

  it("exports transaction CSV with escaped commas and quotes", () => {
    expect(
      transactionsToCsv([
        {
          date: "2026-07-10",
          label: "10 Jul",
          received: 0,
          spent: 220,
          summary: "Spent 220",
          transactions: [
            {
              account: "HDFC, Salary",
              amount: 220,
              category: "Food",
              categoryIcon: "coffee",
              date: "2026-07-10",
              direction: "debit",
              id: "1",
              merchant: "Starbucks \"Coffee\"",
              runningBalance: 42880,
              shared: false,
              title: "Starbucks",
              transactionId: 1,
              transactionType: "Expense",
              type: "expense"
            }
          ]
        }
      ])
    ).toContain("\"Starbucks \"\"Coffee\"\"\",\"Food\",\"HDFC, Salary\"");
  });

  it("navigates adjacent months within available bounds and computes month date bounds", () => {
    const months = buildMonths("2026-04", "2026-07");
    expect(adjacentMonth(months, "2026-06", "prev")).toBe("2026-05");
    expect(adjacentMonth(months, "2026-06", "next")).toBe("2026-07");
    expect(adjacentMonth(months, "2026-07", "next")).toBeNull();
    expect(adjacentMonth(months, "2026-04", "prev")).toBeNull();
    expect(adjacentMonth(months, "2026-01", "prev")).toBeNull();

    expect(monthDateBounds("2026-02")).toEqual({ startDate: "2026-02-01", endDate: "2026-02-28" });
    expect(monthDateBounds("2024-02")).toEqual({ startDate: "2024-02-01", endDate: "2024-02-29" });
  });

  it("validates export date ranges and inclusively filters boundary dates", () => {
    expect(validateExportDateRange("2026-07-01", "2026-07-31")).toBeNull();
    expect(validateExportDateRange("2026-07-15", "2026-07-15")).toBeNull();
    expect(validateExportDateRange("2026-07-31", "2026-07-01")).toBe("Start date must be on or before the end date.");
    expect(validateExportDateRange("", "2026-07-31")).toBe("Please select valid start and end dates.");

    const sections = [
      {
        date: "2026-07-01",
        label: "01 Jul",
        received: 0,
        spent: 100,
        summary: "",
        transactions: [
          {
            account: "HDFC",
            amount: 100,
            category: "Coffee",
            categoryIcon: "coffee",
            date: "2026-07-01",
            direction: "debit" as const,
            id: "1",
            merchant: "Start Boundary",
            shared: false,
            title: "Start Boundary",
            transactionType: "Expense",
            type: "expense" as const
          },
          {
            account: "HDFC",
            amount: 200,
            category: "Groceries",
            categoryIcon: "cart",
            date: "2026-07-31",
            direction: "debit" as const,
            id: "2",
            merchant: "End Boundary",
            shared: true,
            sharedVaultName: "Home Vault",
            title: "End Boundary",
            transactionType: "Expense",
            type: "expense" as const
          },
          {
            account: "HDFC",
            amount: 300,
            category: "Shopping",
            categoryIcon: "bag",
            date: "2026-08-01",
            direction: "debit" as const,
            id: "3",
            merchant: "Outside Range",
            shared: false,
            title: "Outside Range",
            transactionType: "Expense",
            type: "expense" as const
          }
        ]
      }
    ];

    const filtered = filterTransactionsByDateRange(sections, "2026-07-01", "2026-07-31");
    expect(filtered.map((item) => item.id)).toEqual(["1", "2"]);
    expect(filterTransactionsByDateRange(sections, "2026-09-01", "2026-09-30")).toEqual([]);
  });

  it("generates a genuine XLSX workbook with expected columns and vault expense types", () => {
    const base64 = transactionsToXlsxBase64([
      {
        account: "HDFC Salary",
        amount: 450,
        category: "Food Delivery",
        categoryIcon: "food",
        date: "2026-07-10",
        direction: "debit",
        id: "10",
        merchant: "Swiggy Dinner",
        shared: true,
        sharedVaultName: "Home",
        title: "Swiggy",
        transactionType: "Expense",
        type: "expense"
      },
      {
        account: "ICICI",
        amount: 50000,
        category: "Salary",
        categoryIcon: "cash",
        date: "2026-07-01",
        direction: "credit",
        id: "11",
        merchant: "Acme Corp",
        shared: false,
        title: "Salary",
        transactionType: "Income",
        type: "income"
      }
    ]);

    const workbook = XLSX.read(base64, { type: "base64" });
    expect(workbook.SheetNames).toEqual(["Transactions"]);
    const sheet = workbook.Sheets["Transactions"]!;
    const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet);

    expect(rows).toEqual([
      {
        Account: "HDFC Salary",
        Amount: 450,
        Category: "Food Delivery",
        Date: "2026-07-10",
        "Description/Merchant": "Swiggy Dinner",
        "Expense Type": "Shared (Home)",
        Notes: "Swiggy Dinner",
        Type: "Expense"
      },
      {
        Account: "ICICI",
        Amount: 50000,
        Category: "Salary",
        Date: "2026-07-01",
        "Description/Merchant": "Acme Corp",
        "Expense Type": "Personal",
        Notes: "Acme Corp",
        Type: "Income"
      }
    ]);
    expect(transactionXlsxFilename("2026-07-01", "2026-07-31")).toBe(
      "money-vault-transactions-2026-07-01-to-2026-07-31.xlsx"
    );
  });

  it("scopes transaction queries by active vaultId", () => {
    expect(queryKeys.transactions.list("vault-1", "{}")).not.toEqual(
      queryKeys.transactions.list("vault-2", "{}")
    );
  });

  it("keeps transaction history layout compact without wrapping filter chips", () => {
    expect(transactionLayout.chipRowClassName).not.toContain("flex-wrap");
    expect(transactionLayout.chipRowClassName).toContain("flex-row");
    expect(transactionLayout.dateHeaderClassName).not.toContain("border");
    expect(transactionLayout.dateHeaderClassName).not.toContain("mx-");
    expect(transactionLayout.rowContainerClassName).toBe("");
    expect(transactionLayout.pageClassName).toContain("px-4");
    expect(transactionLayout.listContentClassName).toBe(transactionLayout.bottomPaddingClassName);
    expect(transactionLayout.listContentClassName).not.toContain("px-");
    expect(transactionLayout.listContentClassName).not.toContain("mx-");
    expect(transactionLayout.transactionCardClassName).toContain("min-h-[76px]");
    expect(transactionLayout.transactionCardClassName).toContain("py-3.5");
    expect("transactionDividerClassName" in transactionLayout).toBe(false);
    expect(transactionLayout.sectionFooterDividerClassName).toContain("h-px");
    expect(transactionLayout.sectionFooterDividerClassName).toContain("bg-surface-border/70");
    expect(transactionLayout.sharedBadgeClassName).toContain("px-1.5");
  });

  it("keeps the Transactions page on a single 16dp horizontal grid", () => {
    expect(transactionSpacing.pageHorizontalPadding).toBe(16);
    expect(transactionSpacing.chipGap).toBe(8);
    expect(transactionSpacing.chipHorizontalPadding).toBe(12);
    expect(transactionSpacing.iconContainerSize).toBe(44);
    expect(transactionSpacing.iconToContentGap).toBe(12);
    expect(transactionSpacing.bottomContentPadding).toBe(112);
  });

  it.each([320, 360, 390, 412, 430])("keeps transaction content full-width at %idp", (width) => {
    expect(transactionWidthRules(width)).toMatchObject({
      contentWidth: width - 32,
      pageHorizontalPadding: 16,
      rowUsesFullContentWidth: true
    });
  });

  it("keeps long transaction titles readable at 320dp", () => {
    expect(transactionRowWidthRules(320).titleWidth).toBeGreaterThanOrEqual(86);
  });

  it("keeps Shared badges from consuming the whole title lane at 320dp", () => {
    expect(transactionRowWidthRules(320, { hasSharedBadge: true }).titleWidth).toBeGreaterThanOrEqual(26);
  });

  it("keeps large INR amounts and negative balances in a compact right lane", () => {
    const narrowRules = transactionRowWidthRules(320);
    const wideRules = transactionRowWidthRules(430);

    expect(narrowRules.amountColumnMaxWidth).toBe(103);
    expect(wideRules.amountColumnMaxWidth).toBe(128);
    expect(narrowRules.balanceSharesAmountColumn).toBe(true);
  });

  it("keeps bottom clearance and debug controls aligned with production layout", () => {
    const rules = transactionRowWidthRules(390);

    expect(transactionSpacing.bottomContentPadding).toBeGreaterThanOrEqual(96);
    expect(rules.productionDebugOverlayEnabled).toBe(false);
  });

  it("uses neutral category-appropriate icons instead of category artwork", () => {
    expect(transactionIconName({ category: "Dining", title: "Lunch", transactionType: "Expense", type: "expense" })).toBe("silverware-fork-knife");
    expect(transactionIconName({ category: "Subscriptions", title: "Music plan", transactionType: "Expense", type: "expense" })).toBe("calendar-refresh-outline");
    expect(transactionIconName({ category: "Transfer", title: "Move money", transactionType: "Transfer", type: "transfer" })).toBe("swap-horizontal");
  });
});

describe("transaction filters", () => {
  const accounts: AccountApi[] = [
    { balance: 82300, id: 1, isPrimary: true, name: "HDFC Salary", openingBalance: 82300, type: "Savings Account" },
    { balance: 24500, id: 2, isPrimary: false, name: "ICICI Savings", openingBalance: 24500, type: "Savings Account" }
  ];

  const categories: CategoryApi[] = [
    { categoryType: "Expense", emoji: "coffee", id: 10, isSystem: true, name: "Coffee" },
    { categoryType: "Expense", emoji: "dining", id: 11, isSystem: true, name: "Dining" },
    { categoryType: "Expense", emoji: "coffee", id: 12, isSystem: false, name: "Coffee" },
    { categoryType: "Expense", emoji: "coffee", id: 10, isSystem: true, name: "Coffee Duplicate" }
  ];

  it("clears every optional filter into an inactive state", () => {
    expect(clearFilters()).toEqual(EMPTY_FILTERS);
    expect(activeFilterCount(clearFilters(), "All")).toBe(0);
  });

  it("tracks filters by stable ids and dedupes categories by id only", () => {
    expect(toggleId(["10"], "12")).toEqual(["10", "12"]);
    expect(toggleId(["10", "12"], "10")).toEqual(["12"]);
    expect(dedupeCategoriesById(categories).map((category) => `${category.id}:${category.name}`)).toEqual(["10:Coffee", "11:Dining", "12:Coffee"]);
    expect(selectedCategories(categories, ["10", "12"]).map((category) => category.name)).toEqual(["Coffee", "Coffee"]);
  });

  it("searches categories without collapsing same-name categories with different ids", () => {
    expect(filterCategoriesForSearch(categories, "coffee").map((category) => category.id)).toEqual([10, 12]);
  });

  it("keeps draft filters separate from the applied API filter until Apply", () => {
    const applied = clearFilters();
    const draft = { ...clearFilters(), accountIds: ["2"], categoryIds: ["11"], sharedOnly: true };

    expect(toApiFilters({ accounts, categories, filters: applied, month: "2026-07", search: "", transactionType: "All" })).toEqual({
      month: "2026-07",
      sortBy: "Newest",
      transactionType: "All"
    });
    expect(toApiFilters({ accounts, categories, filters: draft, month: "2026-07", search: " coffee ", transactionType: "Expense" })).toMatchObject({
      account: "ICICI Savings",
      category: "Dining",
      month: "2026-07",
      search: "coffee",
      sharedOnly: true,
      transactionType: "Expense"
    });
  });

  it("validates date and amount ranges before applying filters", () => {
    expect(filterValidationError({ ...clearFilters(), dateFrom: "2026-07-31", dateTo: "2026-07-01" })).toBe("From date cannot be after to date.");
    expect(filterValidationError({ ...clearFilters(), amountMin: "-1" })).toBe("Enter a valid non-negative amount.");
    expect(filterValidationError({ ...clearFilters(), amountMin: "500", amountMax: "100" })).toBe("Minimum amount cannot be greater than maximum.");
    expect(filterValidationError({ ...clearFilters(), amountMin: "", amountMax: "100" })).toBeNull();
  });

  it("applies date presets using API-safe date strings", () => {
    expect(applyDatePreset(clearFilters(), "This month", "2026-07").dateFrom).toBe("2026-07-01");
    expect(applyDatePreset(clearFilters(), "This month", "2026-07").dateTo).toBe("2026-07-31");
    expect(applyDatePreset(clearFilters(), "Last month", "2026-07", new Date(2026, 6, 23))).toMatchObject({
      dateFrom: "2026-06-01",
      dateTo: "2026-06-30"
    });
  });
});

describe("transaction row display text", () => {
  const baseItem: TransactionHistoryItemApi = {
    account: "HDFC Salary",
    amount: 220,
    category: "Coffee",
    categoryIcon: "coffee",
    date: "2026-07-10",
    direction: "debit",
    id: "1",
    merchant: null,
    runningBalance: 42880,
    shared: false,
    title: "Coffee",
    transactionId: 1,
    transactionType: "Expense",
    type: "expense"
  };

  it("does not repeat the category as both primary and secondary text", () => {
    expect(transactionDisplayText(baseItem)).toEqual({
      primary: "Coffee",
      secondary: null
    });
  });

  it("uses merchant as primary and category as secondary when both are meaningful", () => {
    expect(transactionDisplayText({ ...baseItem, merchant: "Starbucks" })).toEqual({
      primary: "Starbucks",
      secondary: "Coffee"
    });
  });

  it("falls back to category and then Transaction without inventing placeholder secondary text", () => {
    expect(transactionDisplayText({ ...baseItem, category: "Groceries", title: "" })).toEqual({
      primary: "Groceries",
      secondary: null
    });
    expect(transactionDisplayText({ ...baseItem, category: "", title: "" })).toEqual({
      primary: "Transaction",
      secondary: null
    });
  });
});
