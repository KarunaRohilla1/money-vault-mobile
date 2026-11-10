import {
  canToggleAccountVisibility,
  groupAccountsWithMemberAccounts,
  memberAccountDropdownSubtitle,
  memberAccountToOption,
  ownAccountToOption
} from "@/features/inbox/statementImportModel";
import {
  groupMemberAccountsByOwner,
  resolveSelectedAccountDisplay
} from "@/features/transactions/transactionFormModel";

describe("sharedVaultAccountVisibility", () => {
  describe("permissions and role validation", () => {
    it("allows authorized shared vault members and owners to toggle member account visibility", () => {
      expect(canToggleAccountVisibility("owner")).toBe(true);
      expect(canToggleAccountVisibility("member")).toBe(true);
      expect(canToggleAccountVisibility("viewer")).toBe(false);
      expect(canToggleAccountVisibility("")).toBe(false);
    });
  });

  describe("account ownership grouping", () => {
    const memberAccounts = [
      { id: 101, name: "Alice HDFC", ownerDisplayName: "Alice", ownerVaultId: 2, type: "Checking" },
      { id: 102, name: "Alice ICICI", ownerDisplayName: "Alice", ownerVaultId: 2, type: "Savings" },
      { id: 201, name: "Bob SBI", ownerDisplayName: "Bob", ownerVaultId: 3, type: "Checking" },
      { id: 301, name: "My Own Personal Card", ownerDisplayName: "Charlie (You)", ownerVaultId: 1, type: "Credit Card" }
    ];

    it("groups member accounts by owner display name", () => {
      const grouped = groupMemberAccountsByOwner(memberAccounts);
      expect(grouped).toHaveLength(3);

      const aliceGroup = grouped.find((g) => g.ownerDisplayName === "Alice");
      expect(aliceGroup?.accounts).toHaveLength(2);
      expect(aliceGroup?.accounts.map((a) => a.name)).toEqual(["Alice HDFC", "Alice ICICI"]);

      const bobGroup = grouped.find((g) => g.ownerDisplayName === "Bob");
      expect(bobGroup?.accounts).toHaveLength(1);
      expect(bobGroup?.accounts[0]?.name).toBe("Bob SBI");
    });

    it("filters out caller's own personal vault accounts to avoid duplication", () => {
      // Caller has vault id 1
      const grouped = groupMemberAccountsByOwner(memberAccounts, 1);
      const ownerNames = grouped.map((g) => g.ownerDisplayName);
      expect(ownerNames).toContain("Alice");
      expect(ownerNames).toContain("Bob");
      expect(ownerNames).not.toContain("Charlie (You)");
    });
  });

  describe("privacy: personal balance isolation", () => {
    it("does not expose balance in member account subtitle or dropdown options", () => {
      const subtitle = memberAccountDropdownSubtitle({
        ownerDisplayName: "Alice",
        type: "Checking"
      });
      expect(subtitle).toBe("Alice · Checking");
      expect(subtitle).not.toMatch(/₹|\$|balance|due/i);
    });

    it("memberAccountToOption includes ownerDisplayName and type without balance", () => {
      const option = memberAccountToOption({
        id: 5,
        name: "Joint HDFC",
        ownerDisplayName: "Alice",
        ownerVaultId: 2,
        type: "Checking"
      });
      expect(option.groupLabel).toBe("Alice");
      expect(option.subtitle).toBe("Checking");
      expect(option.name).toBe("Joint HDFC");
      expect((option as unknown as Record<string, unknown>).balance).toBeUndefined();
    });

    it("resolveSelectedAccountDisplay exposes balance only for own accounts, never member accounts", () => {
      const ownAccounts = [
        { balance: 50000, id: 1, name: "My Savings", type: "Savings" }
      ];
      const memberAccounts = [
        { id: 2, name: "Partner's Card", ownerDisplayName: "Partner", type: "Credit Card" }
      ];

      const balanceLabelFn = (acc: { balance?: number | null | undefined; type: string }) => `₹${acc.balance ?? 0}`;

      // 1. Own account shows balance
      const ownDisplay = resolveSelectedAccountDisplay({
        accountId: 1,
        balanceLabelFn,
        memberAccounts,
        ownAccounts
      });
      expect(ownDisplay?.name).toBe("My Savings");
      expect(ownDisplay?.subtitle).toBe("₹50000");

      // 2. Member account shows owner display name in name/subtitle and type — ZERO balance information
      const memberDisplay = resolveSelectedAccountDisplay({
        accountId: 2,
        balanceLabelFn,
        memberAccounts,
        ownAccounts
      });
      expect(memberDisplay?.name).toBe("Partner's Card (Partner)");
      expect(memberDisplay?.subtitle).toBe("Partner's Account · Credit Card");
      expect(memberDisplay?.subtitle).not.toContain("50000");
      expect(memberDisplay?.subtitle).not.toContain("₹");

    });
  });

  describe("preservation of account references if visibility is later disabled", () => {
    it("preserves historical account reference when account is no longer in active memberAccounts list", () => {
      // Setting disabled: memberAccounts is empty list
      const display = resolveSelectedAccountDisplay({
        accountId: 99,
        historicalAccountName: "Alice HDFC (Historical)",
        memberAccounts: [],
        ownAccounts: []
      });

      expect(display).not.toBeNull();
      expect(display?.name).toBe("Alice HDFC (Historical)");
      expect(display?.subtitle).toBe("Account");
    });

    it("returns null when accountId is invalid or zero", () => {
      expect(resolveSelectedAccountDisplay({ accountId: 0 })).toBeNull();
      expect(resolveSelectedAccountDisplay({ accountId: -1 })).toBeNull();
    });
  });

  describe("groupAccountsWithMemberAccounts", () => {
    it("orders My Accounts first, followed by filtered member accounts", () => {
      const ownAccounts = [
        { id: 1, name: "Personal Cash", type: "Cash" }
      ];
      const memberAccounts = [
        { id: 2, name: "Alice HDFC", ownerDisplayName: "Alice", ownerVaultId: 2, type: "Checking" },
        { id: 1, name: "Personal Cash", ownerDisplayName: "Me", ownerVaultId: 9, type: "Cash" }
      ];

      const result = groupAccountsWithMemberAccounts(ownAccounts, memberAccounts, 9);
      expect(result).toHaveLength(2);
      expect(result[0]?.groupLabel).toBe("My Accounts");
      expect(result[0]?.id).toBe(1);
      expect(result[1]?.groupLabel).toBe("Alice");
      expect(result[1]?.id).toBe(2);
    });
  });
});
