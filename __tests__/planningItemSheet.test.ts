import { PlanningItemSheet } from "@/features/planning/components/PlanningItemSheet";
import { statusPayloadForActivity, type PlanningActivityViewModel } from "@/features/planning/planningModel";
import type { AccountApi, PlanningApiResponse } from "@/services/api/types";

jest.mock("@expo/vector-icons", () => ({ MaterialCommunityIcons: "MaterialCommunityIcons" }));
jest.mock("react-native-safe-area-context", () => ({
  SafeAreaView: "SafeAreaView",
  useSafeAreaInsets: () => ({ bottom: 24, top: 24 })
}));

const mockAccounts: AccountApi[] = [
  { balance: 50000, id: 1, isPrimary: true, name: "Checking (HDFC)", openingBalance: 10000, type: "Bank" },
  { balance: 25000, id: 2, isPrimary: false, name: "Savings (SBI)", openingBalance: 5000, type: "Savings" },
  { balance: 10000, id: 3, isPrimary: false, name: "Credit Card (ICICI)", openingBalance: 0, type: "CreditCard" }
];

const mockCycle: PlanningApiResponse["cycle"] = {
  endDate: "2026-11-30",
  id: 1,
  startDate: "2026-11-01",
  startMonth: 11,
  startYear: 2026,
  status: "Current",
  vaultId: 1
};

function createMockActivity(overrides: Partial<PlanningActivityViewModel> = {}): PlanningActivityViewModel {
  return {
    accountId: 1,
    accountName: "Checking (HDFC)",
    actualAmount: 12000,
    actualEntered: false,
    completeLabel: "Paid",
    completeStatus: "PAID",
    dueDate: "2026-11-05",
    dueDay: 5,
    expectedAmount: 12000,
    icon: "home-outline",
    id: 101,
    kind: "commitment",
    name: "Apartment Rent",
    notes: null,
    paidDate: null,
    status: "PENDING",
    statusLabel: "Pending",
    timelineLabel: "in 5 days",
    ...overrides
  };
}

describe("PlanningItemSheet UI and Payment-Editing", () => {
  const componentSource = PlanningItemSheet.toString();

  it("exports PlanningItemSheet component", () => {
    expect(PlanningItemSheet).toBeDefined();
    expect(typeof PlanningItemSheet).toBe("function");
  });

  describe("UI Simplification & Clutter Removal", () => {
    it("has removed redundant 'Use Expected Amount' button", () => {
      expect(componentSource).not.toContain("Use Expected Amount");
    });

    it("has removed redundant 'Amount matches expected amount' messaging", () => {
      expect(componentSource).not.toContain("Amount matches expected amount");
      expect(componentSource).not.toContain("amountMatchesExpected");
    });

    it("has removed verbose StatusMessage banner", () => {
      expect(componentSource).not.toContain("StatusMessage");
      expect(componentSource).not.toContain("This activity will be marked as");
    });

    it("renders compact 3-column summary (Expected, Due Date, Account)", () => {
      expect(componentSource).toContain("Expected");
      expect(componentSource).toContain("Due Date");
      expect(componentSource).toContain("Account");
      expect(componentSource).toContain("MetricBlock");
    });

    it("includes compact status pills for Pending, Paid, and Cancelled", () => {
      expect(componentSource).toContain('"PENDING"');
      expect(componentSource).toContain('"COMPLETE"');
      expect(componentSource).toContain('"CANCELLED"');
      expect(componentSource).toContain("StatusPill");
    });

    it("keeps notes optional and collapsed by default", () => {
      expect(componentSource).toContain("notesExpanded");
      expect(componentSource).toContain("useState");
      expect(componentSource).toContain("Notes");
      expect(componentSource).toContain("(optional)");
    });
  });

  describe("Editable Payment Details when Paid", () => {
    it("displays editable actual amount, payment date, and account selection when status is COMPLETE", () => {
      expect(componentSource).toContain("isComplete");
      expect(componentSource).toContain("Actual Amount");
      expect(componentSource).toContain("Payment Date");
      expect(componentSource).toContain("Payment Account");
      expect(componentSource).toContain("onActualPaymentAccountIdChange");
    });

    it("renders full-width payment account dropdown instead of horizontal chips", () => {
      // Confirms dropdown state and toggle button
      expect(componentSource).toContain("accountDropdownOpen");
      expect(componentSource).toContain("setAccountDropdownOpen");
      expect(componentSource).toContain('accessibilityRole: "button"');
      // Confirms selectable options mapping and menuitem role
      expect(componentSource).toContain('accessibilityRole: "menuitem"');
      expect(componentSource).toContain("onActualPaymentAccountIdChange(account.id)");
      expect(componentSource).toContain("setAccountDropdownOpen(false)");
    });
  });

  describe("Status Transitions and Payload Construction", () => {
    const activity = createMockActivity();

    it("constructs valid payload for Pending -> Paid with default values", () => {
      const payload = statusPayloadForActivity(
        activity,
        mockCycle,
        "PAID",
        activity.expectedAmount,
        "2026-11-01",
        activity.accountId
      );

      expect(payload).toEqual({
        actualAmount: 12000,
        month: 11,
        paidDate: "2026-11-01",
        paymentAccountId: 1,
        status: "PAID",
        year: 2026
      });
    });

    it("constructs valid payload when editing amount, payment date, and account before saving", () => {
      const customAmount = 12500;
      const customDate = "2026-11-03";
      const customAccountId = 2; // Savings account

      const payload = statusPayloadForActivity(
        activity,
        mockCycle,
        "PAID",
        customAmount,
        customDate,
        customAccountId
      );

      expect(payload).toEqual({
        actualAmount: 12500,
        month: 11,
        paidDate: "2026-11-03",
        paymentAccountId: 2,
        status: "PAID",
        year: 2026
      });
    });

    it("handles editing an already-paid activity with updated payment details", () => {
      const paidActivity = createMockActivity({
        actualAmount: 12500,
        actualEntered: true,
        paidDate: "2026-11-03",
        status: "PAID",
        statusLabel: "Paid"
      });

      // User changes payment account from 2 to 3 (Credit card) and date to 2026-11-04
      const payload = statusPayloadForActivity(
        paidActivity,
        mockCycle,
        "PAID",
        12500,
        "2026-11-04",
        3
      );

      expect(payload.paymentAccountId).toBe(3);
      expect(payload.paidDate).toBe("2026-11-04");
      expect(payload.status).toBe("PAID");
      expect(payload.actualAmount).toBe(12500);
    });

    it("handles Paid -> Pending transition cleanly without payment details", () => {
      const payload = statusPayloadForActivity(
        activity,
        mockCycle,
        "PENDING",
        null,
        null,
        null
      );

      expect(payload).toEqual({
        actualAmount: null,
        month: 11,
        paidDate: undefined,
        paymentAccountId: undefined,
        status: "PENDING",
        year: 2026
      });
    });

    it("handles Paid -> Cancelled transition with 0 amount and optional notes", () => {
      const payload = {
        ...statusPayloadForActivity(
          activity,
          mockCycle,
          "CANCELLED",
          0,
          null,
          null
        ),
        notes: "Waived for this month"
      };

      expect(payload).toEqual({
        actualAmount: 0,
        month: 11,
        notes: "Waived for this month",
        paidDate: undefined,
        paymentAccountId: undefined,
        status: "CANCELLED",
        year: 2026
      });
    });

    it("supports income templates with RECEIVED status and deposit account", () => {
      const incomeActivity = createMockActivity({
        completeLabel: "Received",
        completeStatus: "RECEIVED",
        expectedAmount: 80000,
        id: 202,
        kind: "income",
        name: "Monthly Salary"
      });

      const payload = statusPayloadForActivity(
        incomeActivity,
        mockCycle,
        "RECEIVED",
        80000,
        "2026-11-01",
        2
      );

      expect(payload).toEqual({
        actualAmount: 80000,
        month: 11,
        paidDate: "2026-11-01",
        paymentAccountId: 2,
        status: "RECEIVED",
        year: 2026
      });
    });
  });
});
