import { MaterialCommunityIcons } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import { useMemo, useState } from "react";
import { Modal, Pressable, ScrollView, Text, TextInput, View } from "react-native";

import { Screen } from "@/components/layout/Screen";
import { BottomSheet, CalendarDatePicker, PrimaryButton, SecondaryButton } from "@/components/ui";
import { useAccountsQuery } from "@/features/accounts/api";
import { useCategoriesQuery } from "@/features/categories/api";
import {
  useApproveCaptureDraftMutation,
  useCreateCaptureDraftMutation,
  useInboxQuery
} from "@/features/inbox/api";
import { useCaptureDraftStore } from "@/features/inbox/captureDraftStore";
import { inboxRoutes } from "@/features/inbox/routes";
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
  getMediumConfidenceSuggestion,
  HIGH_CONFIDENCE_THRESHOLD,
  isSharedConfigValid,
  resolveInitialSuggestedCategoryId,
  sanitizeTransactionDescription,
  STATEMENT_IMPORT_COPY,
  type ReviewTransactionItem
} from "@/features/inbox/statementImportModel";
import { useSettingsQuery, useSharedVaultMemberAccountsQuery } from "@/features/settings/api";
import { useSharedExpensesQuery } from "@/features/shared/api";
import {
  AccountSelectorContent,
  accountBalanceLabel,
  DatePill,
  DropdownField,
  OptionList,
  SearchField,
  SegmentButton,
  SplitButton,
  SplitPreviewCard,
  TypeTab
} from "@/features/transactions/TransactionFormFields";
import {
  ALLOCATION_EQUAL,
  ALLOCATION_FIXED,
  ALLOCATION_PERCENTAGE,
  amountError,
  defaultSplitValues,
  filterTransactionCategories,
  groupMemberAccountsByOwner,
  hasTransactionFormErrors,
  parseTransactionAmount,
  rebalanceTwoParticipantAmounts,
  rebalanceTwoParticipantPercentages,
  resolveSelectedAccountDisplay,
  splitPreview,
  transactionFormErrors,
  type ExpenseScope,
  type SplitParticipant,
  type SplitType,
  type TransactionFormErrorMap,
  type TransactionFormValues,
  type TransactionKind
} from "@/features/transactions/transactionFormModel";
import { formatIsoDateOnly, todayLocalIso } from "@/lib/date";
import { formatCurrency } from "@/lib/format";
import { goBackOrReplace } from "@/lib/navigation";
import { showToast } from "@/lib/toast";
import { useAuthStore } from "@/stores/authStore";
import { useSettingsStore } from "@/stores/settingsStore";
import { theme } from "@/theme";

export function StatementReviewScreen() {
  const router = useRouter();
  const token = useAuthStore((state) => state.token);
  const vault = useAuthStore((state) => state.vault);
  const vaultId = vault?.id ?? null;
  const isSharedVault = vault?.vaultType === "Shared";
  const authenticatedVault = useAuthStore((state) => state.authenticatedVault);
  const currencyCode = useSettingsStore((state) => state.currencyCode);
  const locale = useSettingsStore((state) => state.locale);

  const inboxQuery = useInboxQuery(token, vaultId);
  const settingsQuery = useSettingsQuery(token, vaultId);
  const categoriesQuery = useCategoriesQuery(token, vaultId);
  const accountsQuery = useAccountsQuery(token, vaultId);
  const createDraftMutation = useCreateCaptureDraftMutation(token, vaultId);
  const approveDraftMutation = useApproveCaptureDraftMutation(token, vaultId);

  const rawTransactions = useCaptureDraftStore((state) => state.statementTransactions);
  const accountId = useCaptureDraftStore((state) => state.statementAccountId);
  const storedAccountName = useCaptureDraftStore((state) => state.statementAccountName);
  const clearStatementSession = useCaptureDraftStore((state) => state.clearStatementSession);

  const accounts = useMemo(() => accountsQuery.data ?? [], [accountsQuery.data]);
  const selectedAccount = useMemo(
    () => accounts.find((a) => a.id === accountId),
    [accounts, accountId]
  );
  const effectiveAccountName = selectedAccount?.name ?? storedAccountName ?? "Account";

  // Validate that the selected account belongs to the active vault
  const isAccountValid = useMemo(() => {
    if (!accountId) return false;
    if (accountsQuery.isLoading) return true;
    return accounts.some((a) => a.id === accountId);
  }, [accountId, accounts, accountsQuery.isLoading]);

  // Accessible Shared Vaults
  const sharedVaults = useMemo(
    () => (settingsQuery.data?.accessibleVaults ?? []).filter((v) => v.vaultType === "Shared"),
    [settingsQuery.data?.accessibleVaults]
  );
  const defaultSharedVaultId = isSharedVault && vaultId ? Number(vaultId) : (sharedVaults[0]?.id ?? 0);

  // Editable transactions list with active vault scope default and aligned description/notes
  const [transactions, setTransactions] = useState<ReviewTransactionItem[]>(() =>
    buildInitialReviewTransactions(
      rawTransactions,
      accountId,
      storedAccountName,
      isSharedVault,
      isSharedVault && vaultId ? Number(vaultId) : null,
      categoriesQuery.data ?? []
    )
  );

  // Derive high-confidence initial category suggestions once categories finish loading
  const resolvedTransactions = useMemo(() => {
    const loadedCategories = categoriesQuery.data;
    if (!loadedCategories || loadedCategories.length === 0) {
      return transactions;
    }
    return transactions.map((tx) => {
      if (tx.categoryId !== undefined) {
        return tx;
      }
      const suggestedId = resolveInitialSuggestedCategoryId(tx, tx.scope, loadedCategories);
      return suggestedId ? { ...tx, categoryId: suggestedId } : { ...tx, categoryId: null };
    });
  }, [categoriesQuery.data, transactions]);

  // Existing inbox drafts for duplicate detection
  const existingDrafts = useMemo(() => {
    const data = inboxQuery.data;
    if (!data) return [];
    return [...data.needsReview, ...data.ready, ...data.failed];
  }, [inboxQuery.data]);

  // Detected duplicates marked
  const annotatedTransactions = useMemo<ReviewTransactionItem[]>(
    () =>
      detectDuplicates(resolvedTransactions, existingDrafts).map((tx, idx) => ({
        ...resolvedTransactions[idx]!,
        isDuplicate: Boolean(tx.isDuplicate)
      })),
    [resolvedTransactions, existingDrafts]
  );

  // Selection state — map index to boolean (non-duplicates selected by default)
  const [selectedIndices, setSelectedIndices] = useState<Record<number, boolean>>(() => {
    const initial: Record<number, boolean> = {};
    annotatedTransactions.forEach((tx, idx) => {
      initial[idx] = !tx.isDuplicate;
    });
    return initial;
  });

  // Calculate review summary
  const summary = useMemo(
    () => calculateReviewSummary(annotatedTransactions, selectedIndices),
    [annotatedTransactions, selectedIndices]
  );

  // Active query for shared participants
  const [activeSharedVaultId, setActiveSharedVaultId] = useState<number>(defaultSharedVaultId);
  const sharedExpensesQuery = useSharedExpensesQuery(
    token,
    vaultId,
    activeSharedVaultId > 0 ? activeSharedVaultId : null
  );

  const currentParticipantId = Number(authenticatedVault?.id ?? vaultId ?? 0);
  const participants = useMemo<SplitParticipant[]>(() => {
    const rows = sharedExpensesQuery.data?.data?.participants ?? [];
    return rows.map((r) => ({
      id: r[0],
      isCurrent: r[0] === currentParticipantId,
      name: r[1]
    }));
  }, [sharedExpensesQuery.data, currentParticipantId]);

  // Bulk Actions State
  const [bulkSharedModalOpen, setBulkSharedModalOpen] = useState(false);
  const [bulkSharedVaultId, setBulkSharedVaultId] = useState<number>(defaultSharedVaultId);
  const [bulkSplitType, setBulkSplitType] = useState<SplitType>(ALLOCATION_EQUAL);
  const [bulkPercentages, setBulkPercentages] = useState<Record<string, string>>({});
  const [bulkAmounts, setBulkAmounts] = useState<Record<string, string>>({});
  const [overwriteConfirmVisible, setOverwriteConfirmVisible] = useState(false);

  // Edit Single Item State
  const [editingIndex, setEditingIndex] = useState<number | null>(null);
  const [editAccountId, setEditAccountId] = useState<number>(accountId ?? 0);
  const [editCategoryId, setEditCategoryId] = useState<number>(0);
  const [categorySearch, setCategorySearch] = useState("");
  const [editSelectorTarget, setEditSelectorTarget] = useState<"account" | "category" | "sharedVault" | null>(null);
  const [editDescription, setEditDescription] = useState("");
  const [editNotes, setEditNotes] = useState("");
  const [editAmount, setEditAmount] = useState("");
  const [editDate, setEditDate] = useState(todayLocalIso());
  const [editDirection, setEditDirection] = useState<"debit" | "credit">("debit");
  const [editScope, setEditScope] = useState<ExpenseScope>(isSharedVault ? "Shared" : "Personal");
  const [editSharedVaultId, setEditSharedVaultId] = useState<number>(defaultSharedVaultId);
  const [editSplitType, setEditSplitType] = useState<SplitType>(ALLOCATION_EQUAL);
  const [editPercentages, setEditPercentages] = useState<Record<string, string>>({});
  const [editAmounts, setEditAmounts] = useState<Record<string, string>>({});
  const [editErrors, setEditErrors] = useState<TransactionFormErrorMap>({});
  const [datePickerOpen, setDatePickerOpen] = useState(false);

  const editTransactionType: TransactionKind = editDirection === "credit" ? "Income" : "Expense";
  const isEditSharedExpense = editTransactionType === "Expense" && editScope === "Shared";
  const editParsedAmount = amountError(editAmount) ? 0 : (parseTransactionAmount(editAmount) ?? 0);
  const editCategoryOptions = filterTransactionCategories(categoriesQuery.data ?? [], editTransactionType, editScope);
  const visibleEditCategoryOptions = filterTransactionCategories(
    categoriesQuery.data ?? [],
    editTransactionType,
    editScope,
    categorySearch
  );
  const selectedEditCategory = editCategoryOptions.find((c) => c.id === editCategoryId) ?? null;
  const selectedEditSharedVault = isSharedVault
    ? { id: Number(vaultId ?? 0), name: vault?.name ?? "Shared Vault" }
    : (sharedVaults.find((v) => v.id === editSharedVaultId) ?? null);
  const editActiveSharedVaultId = isSharedVault
    ? (vaultId ? Number(vaultId) : null)
    : (isEditSharedExpense && editSharedVaultId > 0 ? editSharedVaultId : null);
  const memberAccountsQuery = useSharedVaultMemberAccountsQuery(
    token,
    editActiveSharedVaultId,
    Boolean(editActiveSharedVaultId)
  );
  const memberAccounts = useMemo(() => memberAccountsQuery.data?.accounts ?? [], [memberAccountsQuery.data?.accounts]);
  const groupedMemberAccounts = useMemo(
    () => groupMemberAccountsByOwner(memberAccounts, authenticatedVault ? Number(authenticatedVault.id) : null),
    [memberAccounts, authenticatedVault]
  );
  const selectedEditAccountDisplay = resolveSelectedAccountDisplay({
    accountId: editAccountId,
    ownAccounts: accounts,
    memberAccounts,
    historicalAccountName: effectiveAccountName,
    balanceLabelFn: (acc) => accountBalanceLabel(acc, currencyCode, locale)
  });
  const effectiveEditDefaults = useMemo(() => {
    if (!isEditSharedExpense || participants.length === 0) {
      return { allocationAmounts: editAmounts, allocationPercentages: editPercentages };
    }
    const hasMissingDefaults = participants.some(
      (participant) =>
        !(String(participant.id) in editAmounts) || !(String(participant.id) in editPercentages)
    );
    if (!hasMissingDefaults) {
      return { allocationAmounts: editAmounts, allocationPercentages: editPercentages };
    }
    return defaultSplitValues(participants, editParsedAmount);
  }, [editAmounts, editParsedAmount, editPercentages, isEditSharedExpense, participants]);

  const effectiveEditAmounts = effectiveEditDefaults.allocationAmounts;
  const effectiveEditPercentages = effectiveEditDefaults.allocationPercentages;

  const editPreviewItems = splitPreview(editParsedAmount, editSplitType, participants, {
    accountId: editAccountId,
    allocationAmounts: effectiveEditAmounts,
    allocationPercentages: effectiveEditPercentages,
    amount: editAmount,
    categoryId: editCategoryId,
    date: editDate,
    expenseScope: editScope,
    notes: editNotes,
    sharedVaultId: editSharedVaultId,
    splitType: editSplitType,
    transactionType: editTransactionType
  });

  function clearEditError(field: keyof TransactionFormErrorMap) {
    setEditErrors((current) => {
      if (!current[field]) {
        return current;
      }
      const next = { ...current };
      delete next[field];
      return next;
    });
  }

  const [importAction, setImportAction] = useState<"import" | "approve" | null>(null);
  const isImporting = importAction !== null;
  const [error, setError] = useState<string | null>(null);

  const selectedCount = summary.selectedCount;
  const allSelected = annotatedTransactions.length > 0 && selectedCount === annotatedTransactions.length;

  function toggleSelectAll() {
    if (allSelected) {
      setSelectedIndices({});
    } else {
      const all: Record<number, boolean> = {};
      annotatedTransactions.forEach((_, idx) => {
        all[idx] = true;
      });
      setSelectedIndices(all);
    }
  }

  function toggleIndex(idx: number) {
    setSelectedIndices((prev) => ({
      ...prev,
      [idx]: !prev[idx]
    }));
  }

  // --- Bulk Action Handlers ---

  function handleBulkPersonalClick() {
    const configuredCount = countConfiguredShared(annotatedTransactions, selectedIndices);
    if (configuredCount > 0) {
      setOverwriteConfirmVisible(true);
    } else {
      applyPersonalToSelected();
    }
  }

  function applyPersonalToSelected() {
    setTransactions((prev) => applyBulkPersonal(prev, selectedIndices, categoriesQuery.data ?? []));
    setOverwriteConfirmVisible(false);
    showToast(`Marked ${selectedCount} transaction${selectedCount === 1 ? "" : "s"} as Personal.`);
  }

  function openBulkSharedModal() {
    if (sharedVaults.length === 0) {
      showToast("No shared vaults available. Join or create a shared vault first.");
      return;
    }
    const targetVaultId = bulkSharedVaultId || defaultSharedVaultId;
    setBulkSharedVaultId(targetVaultId);
    setActiveSharedVaultId(targetVaultId);
    setBulkSplitType(ALLOCATION_EQUAL);

    // Initialise default equal percentages for participants
    const initialPct: Record<string, string> = {};
    if (participants.length > 0) {
      const basePct = Math.floor(100 / participants.length);
      participants.forEach((p, i) => {
        initialPct[String(p.id)] = String(i === participants.length - 1 ? 100 - basePct * (participants.length - 1) : basePct);
      });
    }
    setBulkPercentages(initialPct);
    setBulkAmounts({});
    setBulkSharedModalOpen(true);
  }

  function applyBulkSharedConfig() {
    if (!bulkSharedVaultId) {
      showToast("Please choose a shared vault.");
      return;
    }

    if (bulkSplitType === ALLOCATION_PERCENTAGE) {
      let total = 0;
      for (const val of Object.values(bulkPercentages)) {
        total += Number(val) || 0;
      }
      if (Math.abs(total - 100) > 0.01) {
        showToast("Participant percentages must total 100%.");
        return;
      }
    }

    const participantIds = participants.map((p) => p.id);
    setTransactions((prev) =>
      applyBulkShared(
        prev,
        selectedIndices,
        {
          allocationAmounts: bulkAmounts,
          allocationPercentages: bulkPercentages,
          participantVaults: participantIds,
          sharedVaultId: bulkSharedVaultId,
          splitType: bulkSplitType
        },
        categoriesQuery.data ?? []
      )
    );

    setBulkSharedModalOpen(false);
    showToast(`Configured ${selectedCount} transaction${selectedCount === 1 ? "" : "s"} as Shared.`);
  }

  function applyMediumSuggestion(idx: number, categoryId: number) {
    setTransactions((prev) =>
      prev.map((tx, itemIdx) => (itemIdx === idx ? { ...tx, categoryId } : tx))
    );
  }

  // --- Individual Edit Handlers ---

  function openEdit(idx: number) {
    const item = annotatedTransactions[idx];
    if (!item) return;

    const nextScope: ExpenseScope =
      item.direction === "credit" ? "Personal" : isSharedVault ? "Shared" : item.scope;
    const vaultIdForEdit = isSharedVault && vaultId
      ? Number(vaultId)
      : (item.sharedVaultId || defaultSharedVaultId);

    setEditingIndex(idx);
    setEditAccountId(item.accountId ?? accountId ?? (accounts[0]?.id ?? 0));
    setEditCategoryId(item.categoryId ?? 0);
    setCategorySearch("");
    setEditSelectorTarget(null);
    setEditDescription(item.description);
    setEditNotes(item.notes ?? "");
    setEditAmount(String(item.amount));
    setEditDate(item.date);
    setEditDirection(item.direction);
    setEditScope(nextScope);
    setEditSharedVaultId(vaultIdForEdit);
    setActiveSharedVaultId(vaultIdForEdit);
    setEditSplitType(item.splitType ?? ALLOCATION_EQUAL);
    setEditPercentages(item.allocationPercentages ? { ...item.allocationPercentages } : {});
    setEditAmounts(item.allocationAmounts ? { ...item.allocationAmounts } : {});
    setEditErrors({});
  }

  function chooseEditTransactionType(type: TransactionKind) {
    const nextDirection = type === "Income" ? "credit" : "debit";
    setEditDirection(nextDirection);
    setEditCategoryId(0);
    clearEditError("categoryId");

    if (type === "Income") {
      setEditScope("Personal");
      return;
    }

    if (isSharedVault) {
      setEditScope("Shared");
      if (vaultId) {
        setEditSharedVaultId(Number(vaultId));
      }
    }
  }

  function chooseEditScope(scope: ExpenseScope) {
    setEditScope(scope);
    if (scope === "Shared") {
      const targetVaultId = editSharedVaultId || defaultSharedVaultId;
      if (targetVaultId) {
        setEditSharedVaultId(targetVaultId);
        setActiveSharedVaultId(targetVaultId);
      }
      const allowedSharedCategories = filterTransactionCategories(
        categoriesQuery.data ?? [],
        editTransactionType,
        "Shared"
      );
      if (editCategoryId > 0 && !allowedSharedCategories.some((c) => c.id === editCategoryId)) {
        setEditCategoryId(0);
      }
    }
  }

  function saveEdit() {
    if (editingIndex === null) return;

    const effectiveScope: ExpenseScope =
      editDirection === "credit" ? "Personal" : isSharedVault ? "Shared" : editScope;
    const effectiveSharedVaultId =
      effectiveScope === "Shared" ? (isSharedVault && vaultId ? Number(vaultId) : editSharedVaultId) : 0;

    const formValues: TransactionFormValues = {
      accountId: editAccountId,
      allocationAmounts: effectiveEditAmounts,
      allocationPercentages: effectiveEditPercentages,
      amount: editAmount,
      categoryId: editCategoryId,
      date: editDate,
      expenseScope: effectiveScope,
      notes: editNotes,
      sharedVaultId: effectiveSharedVaultId,
      splitType: editSplitType,
      transactionType: editTransactionType
    };

    const errors = transactionFormErrors(formValues, participants);
    setEditErrors(errors);

    if (hasTransactionFormErrors(errors)) {
      return;
    }

    const parsedAmount = parseTransactionAmount(editAmount) ?? 0;
    const participantIds = participants.map((p) => p.id);
    const targetAccount = accounts.find((a) => a.id === editAccountId);
    const targetMemberAccount = memberAccounts.find((a) => a.id === editAccountId);

    setTransactions((prev) => {
      const updated = [...prev];
      const target = updated[editingIndex];
      if (target) {
        const trimmedNotes = editNotes.trim();
        const nextDescription = sanitizeTransactionDescription(editDescription.trim() || trimmedNotes || target.description);
        updated[editingIndex] = {
          ...target,
          accountId: editAccountId,
          accountName:
            targetAccount?.name ??
            (targetMemberAccount ? `${targetMemberAccount.name} (${targetMemberAccount.ownerDisplayName})` : target.accountName),
          allocationAmounts: effectiveScope === "Shared" ? effectiveEditAmounts : undefined,
          allocationPercentages: effectiveScope === "Shared" ? effectiveEditPercentages : undefined,
          amount: parsedAmount,
          categoryId: editCategoryId,
          date: editDate,
          description: nextDescription,
          direction: editDirection,
          notes: trimmedNotes ? trimmedNotes : null,
          participantVaults: effectiveScope === "Shared" ? participantIds : undefined,
          scope: effectiveScope,
          sharedVaultId: effectiveScope === "Shared" ? effectiveSharedVaultId : undefined,
          splitType: effectiveScope === "Shared" ? editSplitType : undefined
        };
      }
      return updated;
    });

    setEditingIndex(null);
  }

  // --- Final Approval & Import Execution ---

  async function handleImportOnly() {
    if (selectedCount === 0) {
      showToast("Select at least one transaction to import.");
      return;
    }

    if (!summary.canApprove) {
      showToast(STATEMENT_IMPORT_COPY.incompleteSharedWarning);
      return;
    }

    if (!accountId || (accountsQuery.isSuccess && !accounts.some((a) => a.id === accountId))) {
      setError("The selected account is invalid or does not belong to the active vault.");
      return;
    }

    setImportAction("import");
    setError(null);

    try {
      const toImport = annotatedTransactions.filter((_, idx) => selectedIndices[idx]);

      for (const item of toImport) {
        const itemAccountId = item.accountId ?? accountId;
        const accountObj = accounts.find((a) => a.id === itemAccountId);
        const draftPayload = extractedToDraftPayload(item, itemAccountId, accountObj?.name);
        draftPayload.categoryId = item.categoryId ?? null;
        const isShared = item.scope === "Shared" && item.direction !== "credit";
        if (isShared && item.sharedVaultId) {
          draftPayload.beneficiaryVaultId = item.sharedVaultId;
          draftPayload.allocationMethod = item.splitType ?? ALLOCATION_EQUAL;
          if (item.participantVaults && item.participantVaults.length > 0) {
            draftPayload.participantVaults = item.participantVaults;
          }
          if (item.splitType === ALLOCATION_PERCENTAGE && item.allocationPercentages) {
            draftPayload.percentageAllocations = Object.fromEntries(
              Object.entries(item.allocationPercentages).map(([k, v]) => [k, Number(v) || 0])
            );
          }
          if (item.splitType === ALLOCATION_FIXED && item.allocationAmounts) {
            draftPayload.amountAllocations = Object.fromEntries(
              Object.entries(item.allocationAmounts).map(([k, v]) => [k, Number(v) || 0])
            );
          }
        }
        await createDraftMutation.mutateAsync(draftPayload);
      }

      clearStatementSession();
      showToast(`Imported ${toImport.length} transaction${toImport.length === 1 ? "" : "s"} to Inbox.`);
      router.replace(inboxRoutes.root);
    } catch (err) {
      setImportAction(null);
      setError(err instanceof Error ? err.message : "Failed to import transactions.");
    }
  }

  async function handleApproveAndImport() {
    if (selectedCount === 0) {
      showToast("Select at least one transaction to import.");
      return;
    }

    if (!summary.canApprove) {
      showToast(STATEMENT_IMPORT_COPY.incompleteSharedWarning);
      return;
    }

    const missingCategoryCount = countMissingCategory(annotatedTransactions, selectedIndices);
    if (missingCategoryCount > 0) {
      const message = `Choose a category for ${missingCategoryCount} selected transaction${missingCategoryCount === 1 ? "" : "s"} before approving, or use Import to send them to Inbox.`;
      setError(message);
      showToast(message);
      return;
    }

    if (!accountId || (accountsQuery.isSuccess && !accounts.some((a) => a.id === accountId))) {
      setError("The selected account is invalid or does not belong to the active vault.");
      return;
    }

    setImportAction("approve");
    setError(null);

    try {
      const toImport = annotatedTransactions.filter((_, idx) => selectedIndices[idx]);

      for (const item of toImport) {
        const itemAccountId = item.accountId ?? accountId;
        const accountObj = accounts.find((a) => a.id === itemAccountId);
        // 1. Create capture draft with account
        const draftPayload = extractedToDraftPayload(item, itemAccountId, accountObj?.name);
        draftPayload.categoryId = item.categoryId ?? null;
        const draftResponse = await createDraftMutation.mutateAsync(draftPayload);
        const draftId = draftResponse.draftTransaction?.id;
        if (!draftId) {
          throw new Error("Draft ID was not returned by server.");
        }

        // 2. Approve draft with personal or shared allocation atomically
        const approvePayload = buildApprovePayload(item, itemAccountId, null);
        await approveDraftMutation.mutateAsync({
          body: approvePayload,
          draftId
        });
      }

      clearStatementSession();
      showToast(`Imported and approved ${toImport.length} transaction${toImport.length === 1 ? "" : "s"}.`);
      router.replace(inboxRoutes.root);
    } catch (err) {
      setImportAction(null);
      setError(err instanceof Error ? err.message : "Failed to import and approve transactions.");
    }
  }

  if (annotatedTransactions.length === 0) {
    return (
      <Screen contentClassName="items-center justify-center gap-6 px-5 py-20">
        <MaterialCommunityIcons color={theme.colors.brand.soft} name="file-question-outline" size={48} />
        <Text className="text-center font-sans text-lg font-bold text-text">No transactions extracted</Text>
        <SecondaryButton onPress={() => goBackOrReplace(router, inboxRoutes.statementImport)}>
          Back to Import
        </SecondaryButton>
      </Screen>
    );
  }

  return (
    <Screen contentClassName="gap-4 px-5 pb-32 pt-4">
      {/* Header */}
      <View className="relative items-center gap-2 pt-2">
        <Pressable
          accessibilityLabel="Back"
          accessibilityRole="button"
          className="absolute left-0 top-0 z-10 h-12 w-12 items-center justify-center rounded-full border border-surface-border bg-background-muted"
          onPress={() => goBackOrReplace(router, inboxRoutes.statementImport)}
        >
          <MaterialCommunityIcons color={theme.colors.text.DEFAULT} name="arrow-left" size={theme.icons.md} />
        </Pressable>
        <Text className="font-sans text-2xl font-bold text-text">{STATEMENT_IMPORT_COPY.reviewTitle}</Text>
        <Text className="px-6 text-center font-sans text-sm text-text-muted">
          {STATEMENT_IMPORT_COPY.reviewSubtitle}
        </Text>
      </View>

      {error ? (
        <View className="rounded-xl border border-state-danger/40 bg-state-danger/10 p-4">
          <Text className="font-sans text-sm font-semibold text-state-danger">{error}</Text>
        </View>
      ) : null}

      {accountsQuery.isSuccess && !isAccountValid ? (
        <View className="rounded-xl border border-state-danger/40 bg-state-danger/10 p-4">
          <Text className="font-sans text-sm font-semibold text-state-danger">
            The selected account does not belong to the active vault. Please go back and select a valid account.
          </Text>
        </View>
      ) : null}

      {/* Review Summary Card */}
      <View className="rounded-xl border border-surface-border bg-surface p-4 gap-3">
        <View className="flex-row items-center justify-between border-b border-surface-border pb-2">
          <View className="flex-row items-center gap-1.5">
            <MaterialCommunityIcons color={theme.colors.brand.soft} name="credit-card-outline" size={16} />
            <Text className="font-sans text-xs font-semibold text-text-muted">
              Account: <Text className="font-bold text-text">{effectiveAccountName}</Text>
            </Text>
          </View>
          <Text className="font-sans text-xs font-semibold text-text-muted">
            {summary.selectedCount} of {summary.totalCount} selected
          </Text>
        </View>

        <View className="gap-2.5">
          <View className="flex-row gap-2.5">
            <View className="flex-1 items-center justify-center rounded-lg border border-surface-border/60 bg-background-muted/40 p-2.5">
              <Text className="font-sans text-xs text-text-muted">{STATEMENT_IMPORT_COPY.summaryPersonal}</Text>
              <Text className="font-sans text-base font-bold text-text">{summary.personalCount}</Text>
            </View>
            <View className="flex-1 items-center justify-center rounded-lg border border-surface-border/60 bg-background-muted/40 p-2.5">
              <Text className="font-sans text-xs text-text-muted">{STATEMENT_IMPORT_COPY.summaryShared}</Text>
              <Text className="font-sans text-base font-bold text-brand-soft">{summary.sharedCount}</Text>
            </View>
          </View>

          <View className="flex-row gap-2.5">
            <View className="flex-1 items-center justify-center rounded-lg border border-surface-border/60 bg-background-muted/40 p-2.5">
              <Text className="font-sans text-xs text-text-muted">{STATEMENT_IMPORT_COPY.summaryDebits}</Text>
              <Text
                adjustsFontSizeToFit
                className="font-sans text-sm font-bold text-state-danger"
                numberOfLines={1}
              >
                -{formatCurrency(summary.totalDebitAmount, currencyCode, locale)}
              </Text>
            </View>
            <View className="flex-1 items-center justify-center rounded-lg border border-surface-border/60 bg-background-muted/40 p-2.5">
              <Text className="font-sans text-xs text-text-muted">{STATEMENT_IMPORT_COPY.summaryCredits}</Text>
              <Text
                adjustsFontSizeToFit
                className="font-sans text-sm font-bold text-state-success"
                numberOfLines={1}
              >
                +{formatCurrency(summary.totalCreditAmount, currencyCode, locale)}
              </Text>
            </View>
          </View>
        </View>

        {summary.needsConfigurationCount > 0 ? (
          <View className="flex-row items-center gap-2 rounded-lg bg-state-warning/15 px-3 py-2">
            <MaterialCommunityIcons color={theme.colors.state.warning} name="alert-circle-outline" size={16} />
            <Text className="flex-1 font-sans text-xs font-semibold text-state-warning">
              {STATEMENT_IMPORT_COPY.summaryNeedsAttention(summary.needsConfigurationCount)}
            </Text>
          </View>
        ) : null}
      </View>

      {/* Multi-Select & Bulk Actions Bar */}
      <View className="rounded-xl border border-surface-border bg-surface p-3 gap-3">
        <View className="flex-row flex-wrap items-center justify-between gap-2">
          <Pressable accessibilityRole="checkbox" className="flex-row items-center gap-2 py-1" onPress={toggleSelectAll}>
            <MaterialCommunityIcons
              color={allSelected ? theme.colors.brand.DEFAULT : theme.colors.text.subtle}
              name={allSelected ? "checkbox-marked" : selectedCount > 0 ? "minus-box-outline" : "checkbox-blank-outline"}
              size={20}
            />
            <Text className="font-sans text-sm font-semibold text-text">
              {allSelected ? STATEMENT_IMPORT_COPY.deselectAll : STATEMENT_IMPORT_COPY.selectAll} ({selectedCount})
            </Text>
          </Pressable>

          {selectedCount > 0 ? (
            <View className="flex-row flex-wrap items-center gap-2">
              <Pressable
                accessibilityRole="button"
                className="flex-row items-center gap-1 rounded-lg border border-surface-border bg-background-muted px-2.5 py-1.5 active:opacity-70"
                onPress={handleBulkPersonalClick}
              >
                <MaterialCommunityIcons color={theme.colors.text.DEFAULT} name="account-outline" size={14} />
                <Text className="font-sans text-xs font-semibold text-text">{STATEMENT_IMPORT_COPY.bulkMarkPersonal}</Text>
              </Pressable>

              <Pressable
                accessibilityRole="button"
                className="flex-row items-center gap-1 rounded-lg border border-brand/50 bg-brand-deep px-2.5 py-1.5 active:opacity-70"
                onPress={openBulkSharedModal}
              >
                <MaterialCommunityIcons color={theme.colors.brand.soft} name="account-group-outline" size={14} />
                <Text className="font-sans text-xs font-semibold text-brand-soft">{STATEMENT_IMPORT_COPY.bulkMarkShared}</Text>
              </Pressable>
            </View>
          ) : null}
        </View>
      </View>

      {/* Transactions List */}
      <View className="gap-3">
        {annotatedTransactions.map((tx, idx) => {
          const isSelected = Boolean(selectedIndices[idx]);
          const isDebit = tx.direction === "debit";
          const isShared = tx.scope === "Shared";
          const isValidShared = isShared ? isSharedConfigValid(tx) : true;
          const vaultName = isShared ? sharedVaults.find((v) => v.id === tx.sharedVaultId)?.name ?? "Shared Vault" : "";
          const categoryObj = tx.categoryId ? (categoriesQuery.data ?? []).find((c) => c.id === tx.categoryId) ?? null : null;
          const isAutoSuggested =
            Boolean(categoryObj) &&
            tx.categoryId === tx.suggestedCategoryId &&
            (tx.categoryConfidence ?? 0) >= HIGH_CONFIDENCE_THRESHOLD;
          const mediumSuggestion = getMediumConfidenceSuggestion(tx, categoriesQuery.data ?? []);

          return (
            <View
              key={`${tx.date}:${tx.amount}:${idx}`}
              className={`rounded-xl border p-4 ${
                isSelected ? "border-brand/40 bg-surface" : "border-surface-border bg-surface/60"
              }`}
            >
              <View className="flex-row items-start gap-3">
                {/* Checkbox */}
                <Pressable
                  accessibilityLabel={`Select transaction ${tx.description}`}
                  accessibilityRole="checkbox"
                  accessibilityState={{ checked: isSelected }}
                  className="mt-0.5"
                  hitSlop={8}
                  onPress={() => toggleIndex(idx)}
                >
                  <MaterialCommunityIcons
                    color={isSelected ? theme.colors.brand.DEFAULT : theme.colors.text.subtle}
                    name={isSelected ? "checkbox-marked" : "checkbox-blank-outline"}
                    size={22}
                  />
                </Pressable>

                {/* Left Column: Description, Notes, Date/Type, Badges */}
                <View className="min-w-0 flex-1 gap-1.5">
                  <Text className="font-sans text-base font-bold text-text leading-snug">
                    {tx.description}
                  </Text>
                  {tx.notes ? (
                    <Text className="font-sans text-xs text-text-muted" numberOfLines={2}>
                      {tx.notes}
                    </Text>
                  ) : null}

                  <View className="flex-row flex-wrap items-center gap-2">
                    <Text className="font-sans text-xs text-text-muted">
                      {formatIsoDateOnly(tx.date, locale, { day: "numeric", month: "short", year: "numeric" })}
                    </Text>
                    <View className="rounded bg-background-muted px-2 py-0.5">
                      <Text className="font-sans text-xs font-semibold uppercase text-text-muted">
                        {isDebit ? "Debit" : "Credit"}
                      </Text>
                    </View>

                    {/* Account Badge */}
                    <View className="flex-row items-center gap-1 rounded bg-background-muted px-2 py-0.5">
                      <MaterialCommunityIcons color={theme.colors.text.muted} name="credit-card-outline" size={11} />
                      <Text className="font-sans text-xs font-semibold text-text-muted">
                        {accounts.find((a) => a.id === (tx.accountId ?? accountId))?.name ?? tx.accountName ?? effectiveAccountName}
                      </Text>
                    </View>

                    {/* Category Badge */}
                    {categoryObj ? (
                      <View className="rounded bg-background-muted px-2 py-0.5">
                        <Text className="font-sans text-xs font-semibold text-text-muted">
                          {categoryObj.emoji} {categoryObj.name}
                          {isAutoSuggested ? " · Auto" : ""}
                        </Text>
                      </View>
                    ) : (
                      <View className="rounded bg-state-warning/15 px-2 py-0.5">
                        <Text className="font-sans text-xs font-semibold text-state-warning">No category</Text>
                      </View>
                    )}

                    {/* Medium-confidence explicit Apply Suggestion action */}
                    {mediumSuggestion ? (
                      <Pressable
                        accessibilityRole="button"
                        className="flex-row items-center gap-1 rounded border border-brand/40 bg-brand-deep px-2 py-0.5 active:opacity-70"
                        onPress={() => applyMediumSuggestion(idx, mediumSuggestion.categoryId)}
                      >
                        <MaterialCommunityIcons color={theme.colors.brand.soft} name="auto-fix" size={11} />
                        <Text className="font-sans text-xs font-semibold text-brand-soft">
                          Apply: {mediumSuggestion.categoryName} ({mediumSuggestion.confidence}%)
                        </Text>
                      </Pressable>
                    ) : null}

                    {/* Classification Tag */}
                    {isShared ? (
                      <View className="flex-row items-center gap-1 rounded bg-brand-deep px-2 py-0.5">
                        <MaterialCommunityIcons color={theme.colors.brand.soft} name="account-group" size={11} />
                        <Text className="font-sans text-xs font-semibold text-brand-soft">
                          {vaultName} ({tx.splitType ?? ALLOCATION_EQUAL})
                        </Text>
                      </View>
                    ) : (
                      <View className="rounded bg-surface-border/50 px-2 py-0.5">
                        <Text className="font-sans text-xs font-semibold text-text-muted">Personal</Text>
                      </View>
                    )}
                  </View>

                  {/* Warning: Incomplete configuration */}
                  {isShared && !isValidShared ? (
                    <View className="mt-0.5 self-start flex-row items-center gap-1 rounded bg-state-warning/15 px-2 py-0.5">
                      <MaterialCommunityIcons color={theme.colors.state.warning} name="alert-circle-outline" size={12} />
                      <Text className="font-sans text-xs font-semibold text-state-warning">
                        Incomplete split configuration
                      </Text>
                    </View>
                  ) : null}

                  {/* Duplicate warning badge */}
                  {tx.isDuplicate ? (
                    <View className="mt-0.5 self-start flex-row items-center gap-1.5 rounded-md bg-state-warning/15 px-2.5 py-1">
                      <MaterialCommunityIcons color={theme.colors.state.warning} name="alert-circle-outline" size={14} />
                      <Text className="font-sans text-xs font-semibold text-state-warning">
                        {STATEMENT_IMPORT_COPY.duplicateBadge}
                      </Text>
                    </View>
                  ) : null}
                </View>

                {/* Right Column: Amount & Edit Action */}
                <View className="items-end shrink-0 gap-2 pl-2">
                  <Text
                    className={`font-sans text-base font-bold text-right ${
                      isDebit ? "text-state-danger" : "text-state-success"
                    }`}
                  >
                    {isDebit ? "-" : "+"} {formatCurrency(tx.amount, currencyCode, locale)}
                  </Text>

                  <Pressable
                    accessibilityLabel={`Edit ${tx.description}`}
                    accessibilityRole="button"
                    className="h-8 w-8 items-center justify-center rounded-lg border border-surface-border bg-background-muted active:opacity-70"
                    hitSlop={6}
                    onPress={() => openEdit(idx)}
                  >
                    <MaterialCommunityIcons color={theme.colors.text.muted} name="pencil-outline" size={15} />
                  </Pressable>
                </View>
              </View>
            </View>
          );
        })}
      </View>

      {/* Action Buttons: Import & Approve, or Import Only */}
      <View className="gap-2.5 pt-2">
        <PrimaryButton
          disabled={selectedCount === 0 || !summary.canApprove || isImporting || (accountsQuery.isSuccess && !isAccountValid)}
          loading={importAction === "approve"}
          onPress={() => void handleApproveAndImport()}
        >
          {summary.needsConfigurationCount > 0
            ? `Resolve ${summary.needsConfigurationCount} incomplete configuration${summary.needsConfigurationCount === 1 ? "" : "s"}`
            : STATEMENT_IMPORT_COPY.importAndApproveButton(selectedCount)}
        </PrimaryButton>

        <SecondaryButton
          disabled={selectedCount === 0 || !summary.canApprove || isImporting || (accountsQuery.isSuccess && !isAccountValid)}
          loading={importAction === "import"}
          onPress={() => void handleImportOnly()}
        >
          {STATEMENT_IMPORT_COPY.importButton(selectedCount)}
        </SecondaryButton>

        {summary.needsConfigurationCount > 0 ? (
          <Text className="text-center font-sans text-xs text-state-warning">
            {STATEMENT_IMPORT_COPY.incompleteSharedWarning}
          </Text>
        ) : null}
      </View>

      {/* --- Overwrite Confirmation Modal (Bulk Personal) --- */}
      <Modal animationType="fade" onRequestClose={() => setOverwriteConfirmVisible(false)} transparent visible={overwriteConfirmVisible}>
        <View className="flex-1 items-center justify-center bg-black/60 px-5">
          <View className="w-full gap-4 rounded-2xl border border-surface-border bg-surface p-5">
            <View className="flex-row items-center gap-2">
              <MaterialCommunityIcons color={theme.colors.state.warning} name="alert-outline" size={24} />
              <Text className="font-sans text-lg font-bold text-text">
                {STATEMENT_IMPORT_COPY.bulkOverwriteConfirmTitle}
              </Text>
            </View>

            <Text className="font-sans text-sm text-text-muted">
              {STATEMENT_IMPORT_COPY.bulkOverwriteConfirmMessage(
                countConfiguredShared(annotatedTransactions, selectedIndices)
              )}
            </Text>

            <View className="gap-2 pt-2">
              <PrimaryButton onPress={applyPersonalToSelected}>Confirm & Reset to Personal</PrimaryButton>
              <SecondaryButton onPress={() => setOverwriteConfirmVisible(false)}>Cancel</SecondaryButton>
            </View>
          </View>
        </View>
      </Modal>

      {/* --- Bulk Shared Configuration Modal --- */}
      <Modal animationType="slide" onRequestClose={() => setBulkSharedModalOpen(false)} transparent visible={bulkSharedModalOpen}>
        <View className="flex-1 justify-end bg-black/60">
          <View className="max-h-[90%] gap-4 rounded-t-3xl bg-background px-5 pb-8 pt-5">
            <View className="flex-row items-center justify-between">
              <Text className="font-sans text-xl font-bold text-text">
                {STATEMENT_IMPORT_COPY.bulkConfigureSharedTitle}
              </Text>
              <Pressable hitSlop={8} onPress={() => setBulkSharedModalOpen(false)}>
                <MaterialCommunityIcons color={theme.colors.text.muted} name="close" size={22} />
              </Pressable>
            </View>

            <ScrollView contentContainerClassName="gap-4 pb-4">
              {/* Overwrite Warning Banner if any selected items are already configured */}
              {countConfiguredShared(annotatedTransactions, selectedIndices) > 0 ? (
                <View className="rounded-xl border border-state-warning/30 bg-state-warning/10 p-3">
                  <Text className="font-sans text-xs font-semibold text-state-warning">
                    {STATEMENT_IMPORT_COPY.bulkSharedOverwriteWarning(
                      countConfiguredShared(annotatedTransactions, selectedIndices),
                      selectedCount
                    )}
                  </Text>
                </View>
              ) : null}

              {/* Shared Vault Selector */}
              <View className="gap-2">
                <Text className="font-sans text-xs font-bold uppercase text-text-muted">Shared Vault</Text>
                <View className="gap-2">
                  {sharedVaults.map((vault) => {
                    const isSelected = vault.id === bulkSharedVaultId;
                    return (
                      <Pressable
                        key={vault.id}
                        accessibilityRole="button"
                        className={`flex-row items-center justify-between rounded-xl border p-3.5 ${
                          isSelected ? "border-brand bg-brand-deep" : "border-surface-border bg-surface"
                        }`}
                        onPress={() => {
                          setBulkSharedVaultId(vault.id);
                          setActiveSharedVaultId(vault.id);
                        }}
                      >
                        <View className="flex-row items-center gap-2.5">
                          <MaterialCommunityIcons
                            color={isSelected ? theme.colors.brand.soft : theme.colors.text.muted}
                            name="account-group"
                            size={18}
                          />
                          <Text className="font-sans text-sm font-bold text-text">{vault.name}</Text>
                        </View>
                        {isSelected ? (
                          <MaterialCommunityIcons color={theme.colors.brand.DEFAULT} name="check-circle" size={18} />
                        ) : null}
                      </Pressable>
                    );
                  })}
                </View>
              </View>

              {/* Split Type Selector */}
              <View className="gap-2">
                <Text className="font-sans text-xs font-bold uppercase text-text-muted">Split Type</Text>
                <View className="flex-row gap-2">
                  {[ALLOCATION_EQUAL, ALLOCATION_PERCENTAGE].map((type) => {
                    const isSelected = bulkSplitType === type;
                    return (
                      <Pressable
                        key={type}
                        accessibilityRole="button"
                        className={`flex-1 items-center justify-center rounded-lg border py-3 ${
                          isSelected ? "border-brand bg-brand-deep" : "border-surface-border bg-surface"
                        }`}
                        onPress={() => setBulkSplitType(type as SplitType)}
                      >
                        <Text className="font-sans text-sm font-semibold text-text">{type}</Text>
                      </Pressable>
                    );
                  })}
                </View>
              </View>

              {/* Participant Split Allocations (Percentage or Equal preview) */}
              {bulkSplitType === ALLOCATION_PERCENTAGE ? (
                <View className="gap-2">
                  <Text className="font-sans text-xs font-bold uppercase text-text-muted">
                    Participant Percentages (Must Total 100%)
                  </Text>
                  {participants.map((participant) => {
                    const key = String(participant.id);
                    return (
                      <View key={participant.id} className="flex-row items-center justify-between gap-3 rounded-lg border border-surface-border bg-surface p-3">
                        <Text className="font-sans text-sm font-semibold text-text">
                          {participant.name} {participant.isCurrent ? "(You)" : ""}
                        </Text>
                        <View className="flex-row items-center gap-1">
                          <TextInput
                            className="h-9 w-20 rounded border border-surface-border bg-background px-2 text-right font-sans text-sm text-text"
                            inputMode="numeric"
                            keyboardType="numeric"
                            onChangeText={(text) =>
                              setBulkPercentages((prev) => ({ ...prev, [key]: text }))
                            }
                            value={bulkPercentages[key] ?? ""}
                          />
                          <Text className="font-sans text-sm text-text-muted">%</Text>
                        </View>
                      </View>
                    );
                  })}
                </View>
              ) : (
                <View className="rounded-xl border border-surface-border bg-surface p-3 gap-1">
                  <Text className="font-sans text-xs font-semibold text-text">
                    Equal Split among {participants.length} members
                  </Text>
                  <Text className="font-sans text-xs text-text-muted">
                    Each selected transaction will be split evenly across all participants.
                  </Text>
                </View>
              )}

              <View className="gap-2 pt-2">
                <PrimaryButton onPress={applyBulkSharedConfig}>Apply Configuration</PrimaryButton>
                <SecondaryButton onPress={() => setBulkSharedModalOpen(false)}>Cancel</SecondaryButton>
              </View>
            </ScrollView>
          </View>
        </View>
      </Modal>

      {/* --- Edit Single Transaction Modal (Aligned with Standard Transaction Form) --- */}
      <Modal animationType="fade" onRequestClose={() => setEditingIndex(null)} transparent visible={editingIndex !== null}>
        <View className="flex-1 justify-end bg-black/60">
          <View className="max-h-[92%] gap-4 rounded-t-3xl bg-background px-5 pb-8 pt-5">
            <View className="flex-row items-center justify-between">
              <View className="flex-1">
                <Text className="font-sans text-2xl font-bold text-text">Edit Transaction</Text>
                <Text className="mt-1 font-sans text-sm text-text-muted">Update the selected transaction</Text>
              </View>
              <Pressable accessibilityLabel="Close transaction form" accessibilityRole="button" hitSlop={8} onPress={() => setEditingIndex(null)}>
                <MaterialCommunityIcons color={theme.colors.text.DEFAULT} name="close" size={theme.icons.lg} />
              </Pressable>
            </View>

            <ScrollView contentContainerClassName="gap-3 pb-4">
              {/* 1. Transaction Type (Expense / Income) */}
              <View className="flex-row rounded-md border border-surface-border bg-surface p-0.5">
                <TypeTab
                  icon="arrow-down"
                  label="Expense"
                  selected={editTransactionType === "Expense"}
                  onPress={() => chooseEditTransactionType("Expense")}
                />
                <TypeTab
                  icon="arrow-up-right"
                  label="Income"
                  selected={editTransactionType === "Income"}
                  onPress={() => chooseEditTransactionType("Income")}
                />
              </View>

              {/* 2. Amount & 3. Date */}
              <View className="items-center gap-2 py-2">
                <View className="h-20 w-full flex-row items-center justify-center">
                  <Text className="font-sans text-5xl font-bold leading-[64px] text-text">₹</Text>
                  <TextInput
                    accessibilityLabel="Transaction amount"
                    className="h-20 min-w-24 max-w-64 px-1 font-sans text-5xl font-bold leading-[64px] text-text"
                    inputMode="decimal"
                    keyboardType="decimal-pad"
                    onChangeText={(text) => {
                      setEditAmount(text);
                      clearEditError("amount");
                    }}
                    placeholder="0"
                    placeholderTextColor={theme.colors.text.DEFAULT}
                    textAlign="center"
                    value={editAmount}
                  />
                </View>
                <Text className={editErrors.amount ? "font-sans text-sm text-state-danger" : "font-sans text-base text-brand-soft"}>
                  {editErrors.amount ?? "Enter amount"}
                </Text>
                <DatePill
                  locale={locale}
                  value={editDate}
                  onPress={() => setDatePickerOpen(true)}
                />
                {editErrors.date ? <Text className="font-sans text-xs text-state-danger">{editErrors.date}</Text> : null}
              </View>

              {/* 4. Category */}
              <DropdownField
                icon={selectedEditCategory?.emoji ?? "coffee-outline"}
                label="Category"
                subtitle={selectedEditCategory?.parentCategory ?? selectedEditCategory?.categoryType ?? "Choose category"}
                title={selectedEditCategory ? `${selectedEditCategory.emoji} ${selectedEditCategory.name}` : "Choose category"}
                error={editErrors.categoryId}
                onPress={() => setEditSelectorTarget("category")}
              />

              {/* 5. Account (Paid From) */}
              <DropdownField
                icon="bank-outline"
                label="Account (Paid From)"
                subtitle={selectedEditAccountDisplay ? selectedEditAccountDisplay.subtitle : "Choose account"}
                title={selectedEditAccountDisplay?.name ?? "Choose account"}
                error={editErrors.accountId}
                onPress={() => setEditSelectorTarget("account")}
              />

              {/* 6. Expense Type (Personal / Shared) */}
              {editTransactionType === "Expense" ? (
                <View className="gap-2">
                  <Text className="font-sans text-sm font-semibold text-text">Expense Type</Text>
                  {isSharedVault ? (
                    <View className="rounded-md border border-brand bg-brand-deep px-3 py-2">
                      <Text className="font-sans text-sm font-semibold text-text">Shared</Text>
                      <Text className="font-sans text-xs text-text-muted">Shared vault is active</Text>
                    </View>
                  ) : (
                    <View className="flex-row rounded-md border border-surface-border bg-surface p-0.5">
                      {(["Personal", "Shared"] as const).map((scope) => (
                        <SegmentButton
                          key={scope}
                          label={scope}
                          selected={editScope === scope}
                          onPress={() => chooseEditScope(scope)}
                        />
                      ))}
                    </View>
                  )}
                </View>
              ) : null}

              {/* 7. Shared Configuration (Shared Vault, Split Type, Split Preview) */}
              {isEditSharedExpense ? (
                <>
                  <DropdownField
                    disabled={isSharedVault}
                    icon="account-group-outline"
                    label="Shared Vault"
                    subtitle={`${participants.length} ${participants.length === 1 ? "member" : "members"}`}
                    title={selectedEditSharedVault?.name ?? "Choose shared vault"}
                    error={editErrors.sharedVaultId}
                    onPress={() => setEditSelectorTarget("sharedVault")}
                  />
                  <View className="gap-2">
                    <Text className="font-sans text-sm font-semibold text-text">Split Type</Text>
                    <View className="flex-row rounded-md border border-surface-border bg-surface p-0.5">
                      <SplitButton
                        icon="equal"
                        label="Equal"
                        selected={editSplitType === ALLOCATION_EQUAL}
                        onPress={() => setEditSplitType(ALLOCATION_EQUAL)}
                      />
                      <SplitButton
                        icon="percent-outline"
                        label="Percentage"
                        selected={editSplitType === ALLOCATION_PERCENTAGE}
                        onPress={() => setEditSplitType(ALLOCATION_PERCENTAGE)}
                      />
                      <SplitButton
                        icon="currency-inr"
                        label="Fixed Amount"
                        selected={editSplitType === ALLOCATION_FIXED}
                        onPress={() => setEditSplitType(ALLOCATION_FIXED)}
                      />
                    </View>
                  </View>
                  <SplitPreviewCard
                    currencyCode={currencyCode}
                    error={editErrors.split}
                    isLoading={sharedExpensesQuery.isLoading}
                    isQueryError={sharedExpensesQuery.isError}
                    items={editPreviewItems}
                    locale={locale}
                    splitType={editSplitType}
                    values={{ allocationAmounts: effectiveEditAmounts, allocationPercentages: effectiveEditPercentages }}
                    onAmountChange={(participantId, value) => {
                      setEditAmounts((prev) =>
                        rebalanceTwoParticipantAmounts(
                          participants,
                          Object.keys(prev).length > 0 ? prev : effectiveEditAmounts,
                          participantId,
                          value,
                          editParsedAmount
                        )
                      );
                      clearEditError("split");
                    }}
                    onPercentageChange={(participantId, value) => {
                      setEditPercentages((prev) =>
                        rebalanceTwoParticipantPercentages(
                          participants,
                          Object.keys(prev).length > 0 ? prev : effectiveEditPercentages,
                          participantId,
                          value
                        )
                      );
                      clearEditError("split");
                    }}
                    onRetry={() => sharedExpensesQuery.refetch()}
                  />
                </>
              ) : null}

              {/* 8. Notes (Standard Form Add Note) */}
              <View className="rounded-lg border border-dashed border-brand-muted bg-surface px-4 py-3">
                <TextInput
                  className="min-h-10 font-sans text-base text-text"
                  multiline
                  onChangeText={setEditNotes}
                  placeholder="Add Note (optional)"
                  placeholderTextColor={theme.colors.brand.soft}
                  value={editNotes}
                />
              </View>

              <View className="gap-2 pt-2">
                <PrimaryButton onPress={saveEdit}>Save Changes</PrimaryButton>
                <SecondaryButton onPress={() => setEditingIndex(null)}>Cancel</SecondaryButton>
              </View>
            </ScrollView>
          </View>
        </View>
      </Modal>

      {/* Account Picker Bottom Sheet for editing */}
      <BottomSheet title="Choose Account" visible={editSelectorTarget === "account"} onClose={() => setEditSelectorTarget(null)}>
        <AccountSelectorContent
          currencyCode={currencyCode}
          groupedMemberAccounts={groupedMemberAccounts}
          locale={locale}
          ownAccounts={accounts}
          onSelect={(id) => {
            setEditAccountId(id);
            clearEditError("accountId");
            setEditSelectorTarget(null);
          }}
        />
      </BottomSheet>

      {/* Category Picker Bottom Sheet for editing */}
      <BottomSheet title="Choose Category" visible={editSelectorTarget === "category"} onClose={() => setEditSelectorTarget(null)}>
        <SearchField
          value={categorySearch}
          onChangeText={setCategorySearch}
          onClear={() => setCategorySearch("")}
        />
        <OptionList
          emptyMessage={categorySearch.trim() ? "No matching categories." : "No options available."}
          options={visibleEditCategoryOptions.map((category) => ({
            id: category.id,
            icon: category.emoji,
            subtitle: category.parentCategory ?? category.categoryType,
            title: category.name
          }))}
          onSelect={(id) => {
            setEditCategoryId(id);
            clearEditError("categoryId");
            setCategorySearch("");
            setEditSelectorTarget(null);
          }}
        />
      </BottomSheet>

      {/* Shared Vault Picker Bottom Sheet for editing */}
      <BottomSheet title="Choose Shared Vault" visible={editSelectorTarget === "sharedVault"} onClose={() => setEditSelectorTarget(null)}>
        <OptionList
          options={sharedVaults.map((sharedVault) => ({
            id: sharedVault.id,
            icon: "account-group-outline",
            subtitle: "Shared vault",
            title: sharedVault.name
          }))}
          onSelect={(id) => {
            setEditSharedVaultId(id);
            setActiveSharedVaultId(id);
            clearEditError("sharedVaultId");
            setEditSelectorTarget(null);
          }}
        />
      </BottomSheet>

      {/* Date Picker Bottom Sheet for editing */}
      <BottomSheet title="Transaction Date" visible={datePickerOpen} onClose={() => setDatePickerOpen(false)}>
        <CalendarDatePicker
          locale={locale}
          selectedDate={editDate}
          setSelectedDate={setEditDate}
          onCancel={() => setDatePickerOpen(false)}
          onConfirm={() => {
            clearEditError("date");
            setDatePickerOpen(false);
          }}
        />
      </BottomSheet>
    </Screen>
  );
}
