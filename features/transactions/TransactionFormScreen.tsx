import { MaterialCommunityIcons } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import { useEffect, useMemo, useState } from "react";
import { Controller, useForm, useWatch } from "react-hook-form";
import { Pressable, ScrollView, Text, TextInput, View } from "react-native";
import { z } from "zod";

import { Screen } from "@/components/layout/Screen";
import { BottomSheet, ErrorView, LoadingSkeleton, PrimaryButton, SecondaryButton } from "@/components/ui";
import { useAccountsQuery } from "@/features/accounts/api";
import { useCategoriesQuery } from "@/features/categories/api";
import { useSettingsQuery, useSharedVaultMemberAccountsQuery } from "@/features/settings/api";
import { useSharedExpensesQuery } from "@/features/shared/api";
import { sharedRoutes } from "@/features/shared/routes";
import { canManageSharedExpense, findSharedExpenseById, mapSharedExpenseToFormValues } from "@/features/shared/sharedTransactionsModel";
import { CalendarDatePicker } from "@/components/ui";
import {
  useCreateTransactionMutation,
  useDeleteTransactionMutation,
  useTransactionDetailQuery,
  useUpdateTransactionMutation
} from "@/features/transactions/api";
import { useTransactionUpdateBannerStore } from "@/features/transactions/transactionUpdateBannerStore";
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
  buildTransactionPayload,
  defaultSplitValues,
  filterTransactionCategories,
  groupMemberAccountsByOwner,
  hasTransactionFormErrors,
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
import { todayLocalIso } from "@/lib/date";
import { showToast } from "@/lib/toast";
import type { VaultSummaryApi } from "@/services/api/types";
import { useAuthStore } from "@/stores/authStore";
import { useSettingsStore } from "@/stores/settingsStore";
import { theme } from "@/theme";

const transactionSchema = z.object({
  accountId: z.number().int(),
  allocationAmounts: z.record(z.string(), z.string()),
  allocationPercentages: z.record(z.string(), z.string()),
  amount: z.string(),
  categoryId: z.number().int(),
  date: z.string(),
  expenseScope: z.enum(["Personal", "Shared"]),
  notes: z.string(),
  sharedVaultId: z.number().int(),
  splitType: z.enum([ALLOCATION_EQUAL, ALLOCATION_PERCENTAGE, ALLOCATION_FIXED]),
  transactionType: z.enum(["Expense", "Income"])
});

type SelectorTarget = "account" | "category" | "sharedVault" | null;

interface TransactionFormScreenProps {
  returnRoute?: string;
  sharedEditMode?: boolean;
  transactionId?: number | null;
}

export function TransactionFormScreen({ returnRoute, sharedEditMode = false, transactionId = null }: TransactionFormScreenProps) {
  const router = useRouter();
  const token = useAuthStore((state) => state.token);
  const vault = useAuthStore((state) => state.vault);
  const authenticatedVault = useAuthStore((state) => state.authenticatedVault);
  const vaultId = vault?.id ?? null;
  const isSharedVault = vault?.vaultType === "Shared";
  const currencyCode = useSettingsStore((state) => state.currencyCode);
  const locale = useSettingsStore((state) => state.locale);
  const accountsQuery = useAccountsQuery(token, vaultId);
  const categoriesQuery = useCategoriesQuery(token, vaultId);
  const settingsQuery = useSettingsQuery(token, vaultId);
  const [selectorTarget, setSelectorTarget] = useState<SelectorTarget>(null);
  const [categorySearch, setCategorySearch] = useState("");
  const [datePickerVisible, setDatePickerVisible] = useState(false);
  const [datePickerValue, setDatePickerValue] = useState(todayLocalIso());
  const [submittedErrors, setSubmittedErrors] = useState<TransactionFormErrorMap>({});
  const [deleteVisible, setDeleteVisible] = useState(false);
  const isEditing = transactionId !== null;
  const shouldLoadTransactionDetail = isEditing && !sharedEditMode;
  const sharedVaultId = isSharedVault && vaultId ? Number(vaultId) : null;
  const transactionDetailQuery = useTransactionDetailQuery(token, vaultId, shouldLoadTransactionDetail ? transactionId : null);
  const createTransaction = useCreateTransactionMutation(token, vaultId);
  const updateTransaction = useUpdateTransactionMutation(token, vaultId);
  const deleteTransaction = useDeleteTransactionMutation(token, vaultId, sharedVaultId);
  const markTransactionUpdated = useTransactionUpdateBannerStore((state) => state.markTransactionUpdated);
  const isSaving = createTransaction.isPending || updateTransaction.isPending;
  const isDeleting = deleteTransaction.isPending;

  const { control, handleSubmit, reset, setValue } = useForm<TransactionFormValues>({
    defaultValues: {
      accountId: 0,
      allocationAmounts: {},
      allocationPercentages: {},
      amount: "",
      categoryId: 0,
      date: todayLocalIso(),
      expenseScope: isSharedVault ? "Shared" : "Personal",
      notes: "",
      sharedVaultId: isSharedVault ? Number(vaultId) : 0,
      splitType: ALLOCATION_EQUAL,
      transactionType: "Expense"
    }
  });

  const values = useWatch({ control });
  const formValues = transactionSchema.parse(values);
  const selectedAmount = formValues.amount;
  const selectedType = formValues.transactionType;
  const selectedScope = formValues.expenseScope;
  const selectedSharedVaultId = formValues.sharedVaultId;
  const selectedSplitType = formValues.splitType;
  const parsedAmount = amountError(selectedAmount) ? 0 : Number(selectedAmount.replace(/,/g, "").trim());
  const sharedVaultQueryId = isSharedVault ? null : selectedSharedVaultId > 0 ? selectedSharedVaultId : null;
  const shouldLoadSharedParticipants = (selectedType === "Expense" && selectedScope === "Shared") || sharedEditMode;
  const sharedExpensesQuery = useSharedExpensesQuery(
    token,
    vaultId,
    shouldLoadSharedParticipants ? sharedVaultQueryId : null
  );
  const sharedEditExpense =
    sharedEditMode && transactionId !== null ? findSharedExpenseById(sharedExpensesQuery.data?.data?.expenses ?? [], transactionId) : null;

  const sharedVaults = (settingsQuery.data?.accessibleVaults ?? []).filter((item) => item.vaultType === "Shared");
  const selectedSharedVault = isSharedVault
    ? ({ id: Number(vaultId ?? 0), name: vault?.name ?? "Shared Vault", vaultType: "Shared", isAdmin: Boolean(vault?.isAdmin) } satisfies VaultSummaryApi)
    : sharedVaults.find((item) => item.id === selectedSharedVaultId) ?? null;
  const categoryOptions = filterTransactionCategories(categoriesQuery.data ?? [], selectedType, selectedScope);
  const currentParticipantId = Number(authenticatedVault?.id ?? vaultId ?? 0);
  const participants: SplitParticipant[] = (sharedExpensesQuery.data?.data.participants ?? []).map((row) => ({
    id: row[0],
    isCurrent: row[0] === currentParticipantId,
    name: row[1]
  }));
  const participantIdSignature = participants.map((participant) => String(participant.id)).join("|");
  const allocationAmountSignature = Object.keys(formValues.allocationAmounts).sort().join("|");
  const allocationPercentageSignature = Object.keys(formValues.allocationPercentages).sort().join("|");
  const previewItems = splitPreview(parsedAmount, selectedSplitType, participants, formValues);
  const visibleErrors = { ...submittedErrors };
  const selectedCategory = categoryOptions.find((category) => category.id === formValues.categoryId) ?? null;
  const visibleCategoryOptions = filterTransactionCategories(categoriesQuery.data ?? [], selectedType, selectedScope, categorySearch);
  const isSharedExpense = selectedType === "Expense" && selectedScope === "Shared";
  const activeSharedVaultId = isSharedVault
    ? (vaultId ? Number(vaultId) : null)
    : (isSharedExpense && selectedSharedVaultId > 0 ? selectedSharedVaultId : null);
  const memberAccountsQuery = useSharedVaultMemberAccountsQuery(
    token,
    activeSharedVaultId,
    Boolean(activeSharedVaultId)
  );
  const memberAccounts = useMemo(() => memberAccountsQuery.data?.accounts ?? [], [memberAccountsQuery.data?.accounts]);
  const groupedMemberAccounts = useMemo(
    () => groupMemberAccountsByOwner(memberAccounts, authenticatedVault ? Number(authenticatedVault.id) : null),
    [memberAccounts, authenticatedVault]
  );
  const selectedAccountDisplay = resolveSelectedAccountDisplay({
    accountId: formValues.accountId,
    ownAccounts: accountsQuery.data,
    memberAccounts,
    historicalAccountName: transactionDetailQuery.data?.accountName,
    balanceLabelFn: (acc) => accountBalanceLabel(acc, currencyCode, locale)
  });
  const clearSubmittedError = (field: keyof TransactionFormErrorMap) => {
    setSubmittedErrors((current) => {
      const next = { ...current };
      delete next[field];
      return next;
    });
  };

  useEffect(() => {
    if (!sharedEditMode || !sharedEditExpense || !vaultId) {
      return;
    }

    const participants = sharedExpensesQuery.data?.data.participants ?? [];
    const currentParticipantId =
      sharedExpensesQuery.data?.data.current_participant?.[0] ?? Number(authenticatedVault?.id ?? 0) ?? null;
    const primaryAccountId = (accountsQuery.data ?? []).find((account) => account.isPrimary)?.id ?? accountsQuery.data?.[0]?.id ?? 0;

    reset(
      mapSharedExpenseToFormValues(
        sharedEditExpense,
        Number(vaultId),
        participants,
        currentParticipantId,
        primaryAccountId
      )
    );
  }, [
    accountsQuery.data,
    authenticatedVault?.id,
    reset,
    sharedEditExpense,
    sharedEditMode,
    sharedExpensesQuery.data,
    vaultId
  ]);

  useEffect(() => {
    if (!isEditing || !transactionDetailQuery.data) {
      return;
    }

    const detail = transactionDetailQuery.data;
    reset({
      accountId: detail.accountId,
      allocationAmounts: {},
      allocationPercentages: {},
      amount: String(detail.amount),
      categoryId: detail.categoryId,
      date: detail.date,
      expenseScope: detail.shared ? "Shared" : "Personal",
      notes: detail.notes ?? "",
      sharedVaultId: detail.beneficiaryVaultId ?? 0,
      splitType: detail.allocationMethod === ALLOCATION_PERCENTAGE || detail.allocationMethod === ALLOCATION_FIXED ? detail.allocationMethod : ALLOCATION_EQUAL,
      transactionType: detail.transactionType === "Income" ? "Income" : "Expense"
    });
  }, [isEditing, reset, transactionDetailQuery.data]);

  useEffect(() => {
    if (isSharedVault) {
      setValue("expenseScope", "Shared");
      setValue("sharedVaultId", Number(vaultId ?? 0));
    }
  }, [isSharedVault, setValue, vaultId]);

  useEffect(() => {
    if (!isSharedVault && selectedScope === "Shared" && selectedSharedVaultId === 0 && sharedVaults[0]) {
      setValue("sharedVaultId", sharedVaults[0].id);
    }
  }, [isSharedVault, selectedScope, selectedSharedVaultId, setValue, sharedVaults]);

  useEffect(() => {
    if (!isSharedExpense) {
      return;
    }

    const splitParticipants = participantIdSignature
      .split("|")
      .filter(Boolean)
      .map((id) => ({ id: Number(id), name: "" }));
    const hasMissingDefaults = splitParticipants.some(
      (participant) =>
        !(String(participant.id) in formValues.allocationAmounts) || !(String(participant.id) in formValues.allocationPercentages)
    );

    if (!hasMissingDefaults) {
      return;
    }

    const defaults = defaultSplitValues(splitParticipants, parsedAmount);
    setValue("allocationAmounts", defaults.allocationAmounts);
    setValue("allocationPercentages", defaults.allocationPercentages);
  }, [
    allocationAmountSignature,
    allocationPercentageSignature,
    formValues.allocationAmounts,
    formValues.allocationPercentages,
    isSharedExpense,
    parsedAmount,
    participantIdSignature,
    setValue
  ]);

  if (sharedEditMode && sharedExpensesQuery.isLoading) {
    return (
      <Screen>
        <LoadingSkeleton variant="card" />
        <LoadingSkeleton variant="card" />
      </Screen>
    );
  }

  if (sharedEditMode && sharedExpensesQuery.isError) {
    return (
      <Screen>
        <ErrorView message="Shared transaction could not be loaded." onRetry={() => sharedExpensesQuery.refetch()} />
      </Screen>
    );
  }

  if (sharedEditMode && !sharedEditExpense) {
    return (
      <Screen>
        <ErrorView message="This shared expense is no longer available in the current cycle." onRetry={() => router.back()} />
      </Screen>
    );
  }

  if (
    sharedEditMode &&
    sharedEditExpense &&
    !canManageSharedExpense(sharedEditExpense, authenticatedVault?.id ? Number(authenticatedVault.id) : null)
  ) {
    return (
      <Screen>
        <ErrorView message="You can only edit expenses that you paid for." onRetry={() => router.back()} />
      </Screen>
    );
  }

  if (isEditing && !sharedEditMode && transactionDetailQuery.isLoading) {
    return (
      <Screen>
        <LoadingSkeleton variant="card" />
        <LoadingSkeleton variant="card" />
      </Screen>
    );
  }

  if (isEditing && !sharedEditMode && transactionDetailQuery.isError) {
    return (
      <Screen>
        <ErrorView message="Transaction could not be loaded." onRetry={() => transactionDetailQuery.refetch()} />
      </Screen>
    );
  }

  const isLoading = accountsQuery.isLoading || categoriesQuery.isLoading || settingsQuery.isLoading;
  const isError = accountsQuery.isError || categoriesQuery.isError || settingsQuery.isError;

  const submit = (rawValues: TransactionFormValues) => {
    const parsed = transactionSchema.safeParse(rawValues);

    if (!parsed.success) {
      setSubmittedErrors({ amount: "Check the transaction details and try again." });
      return;
    }

    const errors = transactionFormErrors(parsed.data, participants);
    setSubmittedErrors(errors);

    if (hasTransactionFormErrors(errors)) {
      return;
    }

    const body = buildTransactionPayload(parsed.data, participants, isSharedVault ? Number(vaultId) : null);

    if (isEditing && transactionId !== null) {
      updateTransaction.mutate(
        {
          body,
          transactionId
        },
        {
          onSuccess: () => {
            if (returnRoute) {
              router.replace(returnRoute as never);
              return;
            }
            markTransactionUpdated(transactionId);
            if (router.canGoBack()) {
              router.back();
            } else {
              router.replace(`/transaction/${transactionId}` as never);
            }
          }
        }
      );
      return;
    }

    createTransaction.mutate(body, {
      onSuccess: () => router.back()
    });
  };

  const chooseTransactionType = (type: TransactionKind) => {
    setValue("transactionType", type);
    setValue("categoryId", 0);

    if (type === "Income") {
      setValue("expenseScope", "Personal");
    }
  };

  async function handleDelete() {
    if (transactionId === null) {
      return;
    }

    try {
      await deleteTransaction.mutateAsync(transactionId);
      setDeleteVisible(false);
      showToast("Transaction deleted.");
      router.replace((sharedEditMode ? sharedRoutes.transactions : "/transactions") as never);
    } catch (error) {
      showToast(error instanceof Error ? error.message : "Unable to delete transaction.");
    }
  }

  return (
    <Screen contentClassName="gap-3 px-5 pb-8 pt-3">
      <View className="h-1.5 w-20 self-center rounded-full bg-surface-border" />
      <View className="flex-row items-start justify-between">
        <View className="flex-1">
          <Text className="font-sans text-2xl font-bold text-text">
            {sharedEditMode ? "Edit Shared Expense" : isEditing ? "Edit Transaction" : "Record Transaction"}
          </Text>
          <Text className="mt-1 font-sans text-base text-text-muted">
            {sharedEditMode ? "Update this shared expense" : isEditing ? "Update the selected transaction" : "Add a new income, expense or transfer"}
          </Text>
        </View>
        <Pressable
          accessibilityLabel="Close transaction form"
          accessibilityRole="button"
          className="h-12 w-12 items-center justify-center rounded-full border border-surface-border bg-surface"
          onPress={() => router.back()}
        >
          <MaterialCommunityIcons name="close" size={theme.icons.lg} color={theme.colors.text.DEFAULT} />
        </Pressable>
      </View>

      <View className="flex-row rounded-md border border-surface-border bg-surface p-0.5">
        <TypeTab icon="arrow-down" label="Expense" selected={selectedType === "Expense"} onPress={() => chooseTransactionType("Expense")} />
        {sharedEditMode ? null : (
          <TypeTab icon="arrow-up-right" label="Income" selected={selectedType === "Income"} onPress={() => chooseTransactionType("Income")} />
        )}
      </View>

      <View className="items-center gap-2 py-2">
        <View className="h-20 w-full flex-row items-center justify-center">
          <Text className="font-sans text-5xl font-bold leading-[64px] text-text">₹</Text>
          <Controller
            control={control}
            name="amount"
            render={({ field: { onChange, value } }) => (
              <TextInput
                accessibilityLabel="Transaction amount"
                className="h-20 min-w-24 max-w-64 px-1 font-sans text-5xl font-bold leading-[64px] text-text"
                inputMode="decimal"
                keyboardType="decimal-pad"
                onChangeText={(text) => {
                  onChange(text);
                  clearSubmittedError("amount");
                }}
                placeholder="0"
                placeholderTextColor={theme.colors.text.DEFAULT}
                textAlign="center"
                value={value}
              />
            )}
          />
        </View>
        <Text className={visibleErrors.amount ? "font-sans text-sm text-state-danger" : "font-sans text-base text-brand-soft"}>
          {visibleErrors.amount ?? "Enter amount"}
        </Text>
        <DatePill
          locale={locale}
          value={formValues.date}
          onPress={() => {
            setDatePickerValue(formValues.date);
            setDatePickerVisible(true);
          }}
        />
        {visibleErrors.date ? <Text className="font-sans text-xs text-state-danger">{visibleErrors.date}</Text> : null}
      </View>

      {isLoading ? <LoadingSkeleton variant="card" /> : null}
      {isError ? (
        <ErrorView
          message="Form data could not be loaded."
          onRetry={() => {
            accountsQuery.refetch();
            categoriesQuery.refetch();
            settingsQuery.refetch();
          }}
        />
      ) : null}

      <DropdownField
        icon={selectedCategory?.emoji ?? "coffee-outline"}
        label="Category"
        subtitle={selectedCategory?.parentCategory ?? selectedCategory?.categoryType ?? "Choose category"}
        title={selectedCategory ? `${selectedCategory.emoji} ${selectedCategory.name}` : "Choose category"}
        error={visibleErrors.categoryId}
        onPress={() => setSelectorTarget("category")}
      />
      <DropdownField
        icon="bank-outline"
        label="Account (Paid From)"
        subtitle={selectedAccountDisplay ? selectedAccountDisplay.subtitle : "Choose account"}
        title={selectedAccountDisplay?.name ?? "Choose account"}
        error={visibleErrors.accountId}
        onPress={() => setSelectorTarget("account")}
      />

      {selectedType === "Expense" ? (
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
                <SegmentButton key={scope} label={scope} selected={selectedScope === scope} onPress={() => setValue("expenseScope", scope)} />
              ))}
            </View>
          )}
        </View>
      ) : null}

      {isSharedExpense ? (
        <>
          <DropdownField
            disabled={isSharedVault}
            icon="account-group-outline"
            label="Shared Vault"
            subtitle={`${participants.length} ${participants.length === 1 ? "member" : "members"}`}
            title={selectedSharedVault?.name ?? "Choose shared vault"}
            error={visibleErrors.sharedVaultId}
            onPress={() => setSelectorTarget("sharedVault")}
          />
          <View className="gap-2">
            <Text className="font-sans text-sm font-semibold text-text">Split Type</Text>
            <View className="flex-row rounded-md border border-surface-border bg-surface p-0.5">
              <SplitButton icon="equal" label="Equal" selected={selectedSplitType === ALLOCATION_EQUAL} onPress={() => setValue("splitType", ALLOCATION_EQUAL)} />
              <SplitButton icon="percent-outline" label="Percentage" selected={selectedSplitType === ALLOCATION_PERCENTAGE} onPress={() => setValue("splitType", ALLOCATION_PERCENTAGE)} />
              <SplitButton icon="currency-inr" label="Fixed Amount" selected={selectedSplitType === ALLOCATION_FIXED} onPress={() => setValue("splitType", ALLOCATION_FIXED)} />
            </View>
          </View>
          <SplitPreviewCard
            currencyCode={currencyCode}
            error={visibleErrors.split}
            isLoading={sharedExpensesQuery.isLoading}
            isQueryError={sharedExpensesQuery.isError}
            items={previewItems}
            locale={locale}
            splitType={selectedSplitType}
            values={formValues}
            onAmountChange={(participantId, value) =>
              setValue("allocationAmounts", rebalanceTwoParticipantAmounts(participants, formValues.allocationAmounts, participantId, value, parsedAmount))
            }
            onPercentageChange={(participantId, value) =>
              setValue("allocationPercentages", rebalanceTwoParticipantPercentages(participants, formValues.allocationPercentages, participantId, value))
            }
            onRetry={() => sharedExpensesQuery.refetch()}
          />
        </>
      ) : null}

      <View className="rounded-lg border border-dashed border-brand-muted bg-surface px-4 py-3">
        <Controller
          control={control}
          name="notes"
          render={({ field: { onChange, value } }) => (
            <TextInput
              className="min-h-10 font-sans text-base text-text"
              multiline
              onChangeText={onChange}
              placeholder="Add Note (optional)"
              placeholderTextColor={theme.colors.brand.soft}
              value={value}
            />
          )}
        />
      </View>

      {createTransaction.isError || updateTransaction.isError ? <Text className="font-sans text-sm text-state-danger">Transaction could not be saved.</Text> : null}
      <PrimaryButton loading={isSaving} disabled={isSaving || isDeleting || isLoading || isError} onPress={handleSubmit(submit)}>
        {isEditing ? "Save Changes" : "Save Transaction"}
      </PrimaryButton>
      {isEditing ? (
        <SecondaryButton
          accessibilityLabel="Delete transaction"
          disabled={isSaving || isDeleting || isLoading || isError}
          icon="trash-can-outline"
          onPress={() => setDeleteVisible(true)}
        >
          Delete Transaction
        </SecondaryButton>
      ) : null}

      <BottomSheet visible={deleteVisible} title="Delete Transaction" onClose={() => setDeleteVisible(false)}>
        <View className="gap-4">
          <Text className="font-sans text-sm text-text-muted">Delete this transaction? This cannot be undone.</Text>
          <PrimaryButton
            accessibilityLabel="Confirm delete transaction"
            className="bg-state-danger"
            disabled={isDeleting}
            icon="trash-can-outline"
            loading={isDeleting}
            onPress={() => void handleDelete()}
          >
            Delete Transaction
          </PrimaryButton>
          <SecondaryButton disabled={isDeleting} onPress={() => setDeleteVisible(false)}>
            Cancel
          </SecondaryButton>
        </View>
      </BottomSheet>

      <BottomSheet visible={selectorTarget === "account"} title="Choose Account" onClose={() => setSelectorTarget(null)}>
        <AccountSelectorContent
          currencyCode={currencyCode}
          groupedMemberAccounts={groupedMemberAccounts}
          locale={locale}
          ownAccounts={accountsQuery.data ?? []}
          onSelect={(id) => {
            setValue("accountId", id, { shouldValidate: true });
            clearSubmittedError("accountId");
            setSelectorTarget(null);
          }}
        />
      </BottomSheet>
      <BottomSheet visible={selectorTarget === "category"} title="Choose Category" onClose={() => setSelectorTarget(null)}>
        <SearchField
          value={categorySearch}
          onChangeText={setCategorySearch}
          onClear={() => setCategorySearch("")}
        />
        <OptionList
          emptyMessage={categorySearch.trim() ? "No matching categories." : "No options available."}
          options={visibleCategoryOptions.map((category) => ({
            id: category.id,
            icon: category.emoji,
            subtitle: category.parentCategory ?? category.categoryType,
            title: category.name
          }))}
          onSelect={(id) => {
            setValue("categoryId", id, { shouldValidate: true });
            clearSubmittedError("categoryId");
            setCategorySearch("");
            setSelectorTarget(null);
          }}
        />
      </BottomSheet>
      <BottomSheet visible={selectorTarget === "sharedVault"} title="Choose Shared Vault" onClose={() => setSelectorTarget(null)}>
        <OptionList
          options={sharedVaults.map((sharedVault) => ({
            id: sharedVault.id,
            icon: "account-group-outline",
            subtitle: "Shared vault",
            title: sharedVault.name
          }))}
          onSelect={(id) => {
            setValue("sharedVaultId", id, { shouldValidate: true });
            clearSubmittedError("sharedVaultId");
            setSelectorTarget(null);
          }}
        />
      </BottomSheet>
      <BottomSheet visible={datePickerVisible} title="Transaction Date" onClose={() => setDatePickerVisible(false)}>
        <CalendarDatePicker
          locale={locale}
          selectedDate={datePickerValue}
          setSelectedDate={setDatePickerValue}
          onCancel={() => setDatePickerVisible(false)}
          onConfirm={() => {
            setValue("date", datePickerValue, { shouldValidate: true });
            clearSubmittedError("date");
            setDatePickerVisible(false);
          }}
        />
      </BottomSheet>
    </Screen>
  );
}
