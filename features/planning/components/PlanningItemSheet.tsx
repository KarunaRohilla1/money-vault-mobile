import { MaterialCommunityIcons } from "@expo/vector-icons";
import { useState, type ReactNode } from "react";
import { Pressable, Text, TextInput, View } from "react-native";

import { BottomSheet, CalendarDatePicker, CurrencyText, PrimaryButton } from "@/components/ui";
import { activityDueDate, parseLocalIsoDate, type PlanningActivityViewModel } from "@/features/planning/planningModel";
import { formatIsoDateOnly } from "@/lib/date";
import type { AccountApi } from "@/services/api/types";
import { theme } from "@/theme";

interface PlanningItemSheetProps {
  accounts: AccountApi[];
  activity: PlanningActivityViewModel | null;
  actualAmount: string;
  actualError: string | null;
  actualNotes: string;
  actualPaymentAccountId: number | null;
  actualPaymentDate: string;
  currencyCode: string;
  cycle: { startMonth: number; startYear: number; startDate?: string; endDate?: string };
  locale: string;
  saving?: boolean;
  selectedStatus: "COMPLETE" | "PENDING" | "CANCELLED";
  onActualAmountChange: (value: string) => void;
  onActualNotesChange: (value: string) => void;
  onActualPaymentAccountIdChange: (value: number) => void;
  onActualPaymentDateChange: (value: string) => void;
  onClose: () => void;
  onSaveActual: () => void;
  onStatusChange: (status: "COMPLETE" | "PENDING" | "CANCELLED") => void;
  visible: boolean;
}

export function PlanningItemSheet({
  accounts,
  activity,
  actualAmount,
  actualError,
  actualNotes,
  actualPaymentAccountId,
  actualPaymentDate,
  currencyCode,
  cycle,
  locale,
  saving = false,
  selectedStatus,
  onActualAmountChange,
  onActualNotesChange,
  onActualPaymentAccountIdChange,
  onActualPaymentDateChange,
  onClose,
  onSaveActual,
  onStatusChange,
  visible
}: PlanningItemSheetProps) {
  const completeLabel = activity?.kind === "income" ? "Received" : "Paid";
  const dueDateLabel = activity ? dueDateForActivity(activity, cycle, locale) : "";
  const paymentDateLabel = actualPaymentDate
    ? formatIsoDateOnly(actualPaymentDate, locale, { day: "numeric", month: "short", year: "numeric" })
    : dueDateLabel;
  const currencySymbol = currencySymbolFor(currencyCode, locale);
  const [notesExpanded, setNotesExpanded] = useState(false);
  const [datePickerOpen, setDatePickerOpen] = useState(false);
  const [accountDropdownOpen, setAccountDropdownOpen] = useState(false);
  const isComplete = selectedStatus === "COMPLETE";
  const isCancelled = selectedStatus === "CANCELLED";
  const isPending = selectedStatus === "PENDING";

  return (
    <BottomSheet visible={visible} title="Update Activity" presentation="fullScreen" showHeader={false} onClose={onClose}>
      {activity ? (
        <View className="gap-5 pb-6 pt-2">
          {/* Header */}
          <View className="items-center gap-2">
            <View className="h-1 w-14 rounded-full bg-surface-border" />
            <View className="w-full flex-row items-center justify-between pt-1">
              <View className="flex-1 pr-3">
                <Text className="font-sans text-2xl font-bold text-text" numberOfLines={1}>
                  {activity.name}
                </Text>
                <View className="mt-1 flex-row items-center gap-2">
                  <Text className="font-sans text-sm text-text-muted">
                    {activity.kind === "income" ? "Income" : "Commitment"}
                  </Text>
                  {activity.accountName ? <View className="h-1.5 w-1.5 rounded-full bg-brand-soft" /> : null}
                  {activity.accountName ? (
                    <Text className="font-sans text-sm text-text-muted">{activity.accountName}</Text>
                  ) : null}
                </View>
              </View>
              <IconButton accessibilityLabel="Close update activity" icon="close" onPress={onClose} />
            </View>
          </View>

          {/* Compact Summary: Expected · Due Date · Account */}
          <View className="flex-row rounded-xl border border-surface-border bg-surface px-4 py-3.5">
            <MetricBlock label="Expected">
              <CurrencyText
                value={activity.expectedAmount}
                currencyCode={currencyCode}
                locale={locale}
                className="text-sm font-semibold"
              />
            </MetricBlock>
            <View className="mx-3 w-px bg-surface-border" />
            <MetricBlock label="Due Date">
              <Text className="font-sans text-sm font-semibold text-text">{dueDateLabel}</Text>
            </MetricBlock>
            <View className="mx-3 w-px bg-surface-border" />
            <MetricBlock label="Account">
              <View className="flex-row items-center gap-1.5">
                <MaterialCommunityIcons name="bank-outline" size={16} color={theme.colors.text.muted} />
                <Text className="min-w-0 flex-1 font-sans text-sm font-semibold text-text" numberOfLines={1}>
                  {activity.accountName ?? "Not set"}
                </Text>
              </View>
            </MetricBlock>
          </View>

          {/* Status Selector */}
          <View className="gap-2.5">
            <Text className="font-sans text-sm font-semibold text-text">Status</Text>
            <View className="flex-row gap-2.5">
              <StatusPill
                active={isPending}
                icon="clock-outline"
                label="Pending"
                tone="warning"
                onPress={() => onStatusChange("PENDING")}
              />
              <StatusPill
                active={isComplete}
                icon="check"
                label={completeLabel}
                tone="success"
                onPress={() => onStatusChange("COMPLETE")}
              />
              <StatusPill
                active={isCancelled}
                icon="close-circle-outline"
                label="Cancelled"
                tone="danger"
                onPress={() => onStatusChange("CANCELLED")}
              />
            </View>
          </View>

          {/* Payment Details when Paid */}
          {isComplete ? (
            <View className="gap-4 rounded-2xl border border-surface-border bg-surface/40 p-4">
              {/* Actual Amount: Primary Input */}
              <View className="gap-2">
                <Text className="font-sans text-sm font-semibold text-text">
                  Actual Amount
                </Text>
                <View className="flex-row items-center rounded-xl border border-surface-border bg-surface px-4 py-1.5">
                  <Text className="mr-3 font-sans text-lg font-bold text-text-muted">{currencySymbol}</Text>
                  <TextInput
                    className="h-12 min-w-0 flex-1 font-sans text-lg font-bold text-text"
                    keyboardType="decimal-pad"
                    onChangeText={onActualAmountChange}
                    placeholder="0"
                    placeholderTextColor="#8E8AA7"
                    value={actualAmount}
                  />
                  {actualAmount.length > 0 ? (
                    <Pressable
                      accessibilityLabel="Clear actual amount"
                      accessibilityRole="button"
                      className="h-9 w-9 items-center justify-center rounded-full active:bg-surface-raised"
                      onPress={() => onActualAmountChange("")}
                    >
                      <MaterialCommunityIcons name="close" size={18} color={theme.colors.text.muted} />
                    </Pressable>
                  ) : null}
                </View>
              </View>

              {/* Payment Date */}
              <View className="gap-2">
                <View className="flex-row items-center justify-between">
                  <Text className="font-sans text-sm font-semibold text-text">
                    {activity.kind === "income" ? "Received Date" : "Payment Date"}
                  </Text>
                  {datePickerOpen ? (
                    <Pressable accessibilityRole="button" onPress={() => setDatePickerOpen(false)}>
                      <Text className="font-sans text-sm font-semibold text-brand-soft">Done</Text>
                    </Pressable>
                  ) : null}
                </View>

                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Choose payment date"
                  className="h-12 flex-row items-center justify-between rounded-xl border border-surface-border bg-surface px-4"
                  onPress={() => setDatePickerOpen((open) => !open)}
                >
                  <View className="flex-row items-center gap-2.5">
                    <MaterialCommunityIcons name="calendar-month-outline" size={theme.icons.sm} color={theme.colors.brand.soft} />
                    <Text className="font-sans text-sm font-semibold text-text">{paymentDateLabel}</Text>
                  </View>
                  <MaterialCommunityIcons
                    name={datePickerOpen ? "chevron-up" : "chevron-down"}
                    size={theme.icons.sm}
                    color={theme.colors.text.muted}
                  />
                </Pressable>

                {datePickerOpen ? (
                  <View className="rounded-xl border border-surface-border bg-surface p-3">
                    <CalendarDatePicker
                      locale={locale}
                      selectedDate={actualPaymentDate}
                      setSelectedDate={onActualPaymentDateChange}
                      onCancel={() => setDatePickerOpen(false)}
                      onConfirm={() => setDatePickerOpen(false)}
                    />
                  </View>
                ) : null}
              </View>

              {/* Payment Account Full-Width Dropdown */}
              <View className="gap-2">
                <Text className="font-sans text-sm font-semibold text-text">
                  {activity.kind === "income" ? "Deposit Account" : "Payment Account"}
                </Text>
                {(() => {
                  const selectedAccount = accounts.find((acc) => acc.id === actualPaymentAccountId) ?? null;
                  const selectedAccountName = selectedAccount?.name ?? (activity.accountName ?? "Choose account");
                  const accountLabel = activity.kind === "income" ? "Deposit Account" : "Payment Account";

                  return (
                    <>
                      <Pressable
                        accessibilityRole="button"
                        accessibilityLabel={`Choose ${accountLabel.toLowerCase()}`}
                        className="h-12 w-full flex-row items-center justify-between rounded-xl border border-surface-border bg-surface px-4 active:opacity-70"
                        onPress={() => setAccountDropdownOpen((open) => !open)}
                      >
                        <View className="min-w-0 flex-1 flex-row items-center gap-2.5">
                          <MaterialCommunityIcons
                            name={selectedAccount?.type === "CreditCard" ? "credit-card-outline" : "bank-outline"}
                            size={theme.icons.sm}
                            color={theme.colors.brand.soft}
                          />
                          <Text className="min-w-0 flex-1 font-sans text-sm font-semibold text-text" numberOfLines={1}>
                            {selectedAccountName}
                          </Text>
                        </View>
                        <MaterialCommunityIcons
                          name={accountDropdownOpen ? "chevron-up" : "chevron-down"}
                          size={theme.icons.sm}
                          color={theme.colors.text.muted}
                        />
                      </Pressable>

                      {accountDropdownOpen ? (
                        <View className="overflow-hidden rounded-xl border border-surface-border bg-surface">
                          {accounts.length === 0 ? (
                            <View className="p-4">
                              <Text className="font-sans text-sm text-text-muted">No accounts available in this vault.</Text>
                            </View>
                          ) : (
                            accounts.map((account, index) => {
                              const isSelected = actualPaymentAccountId === account.id;
                              return (
                                <Pressable
                                  key={account.id}
                                  accessibilityRole="menuitem"
                                  accessibilityState={{ selected: isSelected }}
                                  className={`min-h-12 flex-row items-center justify-between px-4 py-3 ${
                                    index < accounts.length - 1 ? "border-b border-surface-border" : ""
                                  } ${isSelected ? "bg-brand/10" : "bg-surface"} active:bg-surface-raised`}
                                  onPress={() => {
                                    onActualPaymentAccountIdChange(account.id);
                                    setAccountDropdownOpen(false);
                                  }}
                                >
                                  <View className="min-w-0 flex-1 flex-row items-center gap-3">
                                    <View className="h-8 w-8 items-center justify-center rounded-lg bg-brand-deep">
                                      <MaterialCommunityIcons
                                        name={account.type === "CreditCard" ? "credit-card-outline" : "bank-outline"}
                                        size={16}
                                        color={theme.colors.brand.soft}
                                      />
                                    </View>
                                    <View className="min-w-0 flex-1">
                                      <Text className="font-sans text-sm font-semibold text-text" numberOfLines={1}>
                                        {account.name}
                                      </Text>
                                      {account.type ? (
                                        <Text className="font-sans text-xs text-text-muted" numberOfLines={1}>
                                          {account.type}
                                        </Text>
                                      ) : null}
                                    </View>
                                  </View>
                                  {isSelected ? (
                                    <MaterialCommunityIcons name="check" size={18} color={theme.colors.brand.DEFAULT} />
                                  ) : null}
                                </Pressable>
                              );
                            })
                          )}
                        </View>
                      ) : null}
                    </>
                  );
                })()}
              </View>
            </View>
          ) : null}

          {/* Notes: Collapsed by default */}
          <View className="gap-2">
            <Pressable
              accessibilityRole="button"
              className="h-12 flex-row items-center justify-between rounded-xl border border-surface-border bg-surface px-4"
              onPress={() => setNotesExpanded((expanded) => !expanded)}
            >
              <View className="flex-row items-center gap-2.5">
                <MaterialCommunityIcons name="note-text-outline" size={theme.icons.sm} color={theme.colors.text.muted} />
                <Text className="font-sans text-sm font-semibold text-text">
                  Notes <Text className="font-sans text-sm font-normal text-text-muted">(optional)</Text>
                </Text>
              </View>
              <View className="flex-row items-center gap-1.5">
                {actualNotes.trim() && !notesExpanded ? (
                  <Text className="max-w-[150px] font-sans text-sm text-brand-soft" numberOfLines={1}>
                    {actualNotes}
                  </Text>
                ) : null}
                <MaterialCommunityIcons
                  name={notesExpanded ? "chevron-up" : "chevron-down"}
                  size={theme.icons.sm}
                  color={theme.colors.text.muted}
                />
              </View>
            </Pressable>
            {notesExpanded ? (
              <View className="gap-1.5">
                <TextInput
                  className="min-h-24 rounded-xl border border-surface-border bg-surface p-3.5 font-sans text-sm text-text"
                  maxLength={200}
                  multiline
                  onChangeText={onActualNotesChange}
                  placeholder="Add notes"
                  placeholderTextColor="#8E8AA7"
                  textAlignVertical="top"
                  value={actualNotes}
                />
                <Text className="self-end font-sans text-xs text-text-muted">{actualNotes.length}/200</Text>
              </View>
            ) : null}
          </View>

          {/* Validation Error */}
          {actualError ? (
            <Text className="font-sans text-sm font-semibold text-accent-rose">{actualError}</Text>
          ) : null}

          {/* Primary Action Button */}
          <PrimaryButton className="h-12 rounded-xl" disabled={saving} loading={saving} onPress={onSaveActual}>
            Save Changes
          </PrimaryButton>
        </View>
      ) : null}
    </BottomSheet>
  );
}

function IconButton({
  accessibilityLabel,
  icon,
  onPress
}: {
  accessibilityLabel: string;
  icon: keyof typeof MaterialCommunityIcons.glyphMap;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityLabel={accessibilityLabel}
      accessibilityRole="button"
      className="h-11 w-11 items-center justify-center rounded-full border border-surface-border bg-surface active:opacity-70"
      onPress={onPress}
    >
      <MaterialCommunityIcons name={icon} size={20} color={theme.colors.text.DEFAULT} />
    </Pressable>
  );
}

function MetricBlock({ children, label }: { children: ReactNode; label: string }) {
  return (
    <View className="min-w-0 flex-1 gap-1">
      <Text className="font-sans text-xs font-semibold uppercase tracking-wider text-text-muted">{label}</Text>
      {children}
    </View>
  );
}

function StatusPill({
  active,
  icon,
  label,
  onPress,
  tone
}: {
  active: boolean;
  icon: keyof typeof MaterialCommunityIcons.glyphMap;
  label: string;
  onPress: () => void;
  tone: "danger" | "success" | "warning";
}) {
  const color =
    tone === "success"
      ? theme.colors.state.success
      : tone === "danger"
        ? theme.colors.accent.rose
        : theme.colors.accent.gold;
  const activeClass =
    tone === "success"
      ? "border-state-success bg-state-success/15"
      : tone === "danger"
        ? "border-accent-rose bg-accent-rose/10"
        : "border-accent-gold bg-accent-gold/10";
  const textClass = tone === "success" ? "text-state-success" : tone === "danger" ? "text-accent-rose" : "text-accent-gold";

  return (
    <Pressable
      accessibilityRole="button"
      className={`h-12 flex-1 flex-row items-center justify-center gap-2 rounded-xl border ${
        active ? activeClass : "border-surface-border bg-surface"
      }`}
      onPress={onPress}
    >
      <MaterialCommunityIcons name={icon} size={theme.icons.sm} color={active ? color : theme.colors.text.muted} />
      <Text className={`font-sans text-sm font-semibold ${active ? textClass : "text-text-muted"}`}>{label}</Text>
    </Pressable>
  );
}

function dueDateForActivity(
  activity: PlanningActivityViewModel,
  cycle: { startMonth: number; startYear: number; startDate?: string; endDate?: string },
  locale: string
) {
  const dateStr = activityDueDate(activity, cycle);
  const date = parseLocalIsoDate(dateStr);
  return new Intl.DateTimeFormat(locale, { day: "2-digit", month: "short", year: "numeric" }).format(date);
}

function currencySymbolFor(currencyCode: string, locale: string) {
  const symbol = new Intl.NumberFormat(locale, { currency: currencyCode, style: "currency" })
    .formatToParts(0)
    .find((part) => part.type === "currency")?.value;

  return symbol ?? currencyCode;
}
