export type SharedParticipantTupleApi = [number, string];

// Feature: Shared vault member account visibility
export interface MemberAccountApi {
  id: number;
  name: string;
  ownerDisplayName: string;
  ownerVaultId: number;
  type: string;
}

export interface MemberAccountsApiResponse {
  accounts: MemberAccountApi[];
}

export interface SharedVaultSettingsPayloadApi {
  allowMemberAccountVisibility?: boolean;
}
export type SharedCategoryTupleApi = [number, string, string];

export interface SharedExpenseShareApi {
  amount: number;
  participant_id: number;
  percentage: number;
}

export interface SharedExpenseApi {
  account_id?: number | null;
  allocation_method: string;
  amount: number;
  category: string;
  category_icon: string;
  category_id: number;
  date: string;
  id: number;
  merchant: string;
  my_share: number;
  notes: string;
  other_share: number;
  paid_by: string;
  paid_by_id: number;
  settlement_amount: number;
  settlement_label: string;
  settlement_tone: string;
  shares?: SharedExpenseShareApi[];
  split_label: string;
}

export interface SharedExpensesSummaryApi {
  paid_by_current: number;
  paid_by_other: number;
  total_shared_spend: number;
  total_transactions: number;
}

export interface SharedExpensesApiResponse {
  categories: SharedCategoryTupleApi[];
  current_participant?: SharedParticipantTupleApi | null;
  expenses: SharedExpenseApi[];
  other_participants: SharedParticipantTupleApi[];
  participants: SharedParticipantTupleApi[];
  summary: SharedExpensesSummaryApi;
}

export interface SharedBillShareApi {
  expected_amount: number;
  expected_percentage: number;
  participant_name: string;
  participant_vault_id: number;
}

export interface SharedBillInstanceApi {
  amount: number;
  bill_id: number;
  category_id?: number | null;
  category_name: string;
  due_date: string;
  frequency: string;
  icon: string;
  id: number;
  name: string;
  payer_name?: string | null;
  payer_vault_id?: number | null;
  payment_date?: string | null;
  payment_notes?: string | null;
  shares: SharedBillShareApi[];
  status: string;
  transaction_id?: number | null;
}

export interface SharedBillParticipantApi {
  difference: number;
  expected: number;
  income: number;
  name: string;
  paid: number;
  progress: number;
  ratio: number;
  vault_id: number;
}

export interface SharedBillCycleApi {
  display_name: string;
  end_date: string;
  id?: number | null;
  is_closed: boolean;
  month: number;
  shared_vault_id: number;
  start_date: string;
  status: string;
  year: number;
}

export interface SharedBillBalanceApi {
  amount: number;
  from: string;
  to: string;
}

export interface SharedBillsSummaryApi {
  balance: SharedBillBalanceApi[];
  next_due?: SharedBillInstanceApi | null;
  paid_amount: number;
  paid_count: number;
  pending_count: number;
  remaining_amount: number;
  total_amount: number;
  total_count: number;
}

export interface SharedBillsApiResponse {
  completed_bills: SharedBillInstanceApi[];
  cycle: SharedBillCycleApi;
  participants: SharedBillParticipantApi[];
  pending_bills: SharedBillInstanceApi[];
  summary: SharedBillsSummaryApi;
}

export interface SharedSettlementAccountApi {
  balance?: number | null;
  id: number;
  is_primary: boolean;
  name: string;
  type: string;
}

export interface SharedSettlementItemApi {
  amount: number;
  counterparty_name: string;
  counterparty_vault_id: number;
  direction: string;
  from_accounts: SharedSettlementAccountApi[];
  from_name: string;
  from_vault_id: number;
  label: string;
  shared_vault_id: number;
  shared_vault_name: string;
  to_accounts: SharedSettlementAccountApi[];
  to_name: string;
  to_vault_id: number;
}

export interface SharedSettlementsApiResponse {
  amount: number;
  direction: string;
  items: SharedSettlementItemApi[];
  label: string;
  net: number;
  payable: number;
  receivable: number;
}

export interface SharedSettlementPayloadApi {
  amount: number;
  fromAccountId: number;
  fromVaultId: number;
  notes?: string;
  paymentMethod?: string;
  settlementDate: string;
  sharedVaultId: number;
  toAccountId: number;
  toVaultId: number;
}

export type SharedSettlementStatus = "FULL" | "PARTIAL" | "ADJUSTMENT";

export interface SharedSettlementHistoryItemApi {
  amount: number;
  createdAt: string | null;
  direction: "received" | "sent";
  fromInitials: string;
  fromName: string;
  fromParticipantId: number;
  id: number;
  isReceived: boolean;
  notes: string | null;
  outstandingAfter: number | null;
  outstandingBefore: number | null;
  paymentMethod: string | null;
  settledAt: string;
  status: SharedSettlementStatus;
  toInitials: string;
  toName: string;
  toParticipantId: number;
  vaultId: number;
}

export interface SharedSettlementHistoryPageApi {
  hasMore: boolean;
  items: SharedSettlementHistoryItemApi[];
  limit: number;
  nextOffset: number | null;
  offset: number;
  total: number;
}

export interface SharedPageApiResponse<TData> {
  data: TData;
}

export interface SharedDashboardCycleApi {
  daysCompleted: number;
  daysRemaining: number;
  displayName: string;
  endDate: string;
  id: number;
  progressPercent: number;
  startDate: string;
  status: string;
  totalDays: number;
}

export interface SharedDashboardSettlementApi {
  amount: number;
  currentUserIsOwed: number;
  currentUserOwes: number;
  currentUserPaid: number;
  currentUserShare: number;
  direction: "payable" | "receivable" | "settled";
  items: SharedSettlementItemApi[];
  label: string;
  settlementPercentage: number;
}

export interface SharedDashboardSnapshotApi {
  householdSpendThisMonth: number;
  participantCount: number;
  topCategory: string | null;
  topCategoryAmount: number;
  topCategoryPercentage: number;
  upcomingBillsCount: number;
}

export interface SharedDashboardRecentActivityApi {
  amount: number;
  category: string;
  date: string;
  direction: "owed" | "paid";
  icon: string;
  id: number;
  participant: string;
  sharedTag: string;
  time?: string | null;
}

export interface SharedDashboardParticipantApi {
  avatarInitial: string;
  balance: number;
  isCurrentUser: boolean;
  name: string;
  negativeBalance: number;
  paid: number;
  positiveBalance: number;
  share: number;
  vaultId: number;
}

export interface SharedDashboardSpendingCategoryApi {
  amount: number;
  category: string;
  color?: string | null;
  icon?: string | null;
  key: string;
  percentage: number;
}

export interface SharedDashboardMonthlySummaryApi {
  dailyAverage: number;
  monthlySpend: number;
  projection: number;
}

export interface SharedDashboardQuickActionsApi {
  canAddBill: boolean;
  canAddExpense: boolean;
  canSplit: boolean;
  markSettledEnabled: boolean;
  markSettledVisible: boolean;
}

export interface SharedDashboardEmptyStatesApi {
  noBills: boolean;
  noCategories: boolean;
  noParticipants: boolean;
  noSharedTransactions: boolean;
  noSpending: boolean;
}

export interface SharedDashboardDataApi {
  cycle: SharedDashboardCycleApi;
  emptyStates: SharedDashboardEmptyStatesApi;
  householdSnapshot: SharedDashboardSnapshotApi;
  monthlySummary: SharedDashboardMonthlySummaryApi;
  participants: SharedDashboardParticipantApi[];
  quickActions: SharedDashboardQuickActionsApi;
  recentActivity: SharedDashboardRecentActivityApi[];
  settlement: SharedDashboardSettlementApi;
  spendingChart: SharedDashboardSpendingCategoryApi[];
}

export interface SharedDashboardApiResponse {
  data: {
    data: SharedDashboardDataApi;
    generatedAt: string;
    vault: {
      id: string;
      isAdmin: boolean;
      name: string;
      vaultType: string;
    };
  };
}
