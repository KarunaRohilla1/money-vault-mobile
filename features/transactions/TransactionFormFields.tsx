import { MaterialCommunityIcons } from "@expo/vector-icons";
import { Pressable, ScrollView, Text, TextInput, View } from "react-native";

import {
  ALLOCATION_FIXED,
  ALLOCATION_PERCENTAGE,
  type ExpenseScope,
  type GroupedMemberAccounts,
  type SplitPreviewItem,
  type SplitType,
  type TransactionFormValues
} from "@/features/transactions/transactionFormModel";
import { formatIsoDateOnly } from "@/lib/date";
import { formatCurrency } from "@/lib/format";
import type { AccountApi } from "@/services/api/types";
import { theme } from "@/theme";

export function TypeTab({
  icon,
  label,
  onPress,
  selected
}: {
  icon: keyof typeof MaterialCommunityIcons.glyphMap;
  label: string;
  onPress: () => void;
  selected: boolean;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      className={
        selected
          ? "min-h-10 flex-1 flex-row items-center justify-center gap-1.5 rounded bg-brand-deep"
          : "min-h-10 flex-1 flex-row items-center justify-center gap-1.5 rounded"
      }
      onPress={onPress}
    >
      <MaterialCommunityIcons name={icon} size={theme.icons.sm} color={selected ? theme.colors.brand.soft : theme.colors.text.muted} />
      <Text className={selected ? "font-sans text-sm font-semibold text-text" : "font-sans text-sm text-text-muted"}>{label}</Text>
    </Pressable>
  );
}

export function SegmentButton({ label, onPress, selected }: { label: ExpenseScope; onPress: () => void; selected: boolean }) {
  return (
    <Pressable
      accessibilityRole="button"
      className={selected ? "min-h-10 flex-1 items-center justify-center rounded border border-brand bg-brand-deep" : "min-h-10 flex-1 items-center justify-center rounded"}
      onPress={onPress}
    >
      <Text className={selected ? "font-sans text-sm font-semibold text-text" : "font-sans text-sm text-text-muted"}>{label}</Text>
    </Pressable>
  );
}

export function SplitButton({
  icon,
  label,
  onPress,
  selected
}: {
  icon: keyof typeof MaterialCommunityIcons.glyphMap;
  label: string;
  onPress: () => void;
  selected: boolean;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      className={
        selected
          ? "min-h-10 flex-1 flex-row items-center justify-center gap-1 rounded border border-brand bg-brand-deep"
          : "min-h-10 flex-1 flex-row items-center justify-center gap-1 rounded"
      }
      onPress={onPress}
    >
      <MaterialCommunityIcons name={icon} size={theme.icons.xs} color={selected ? theme.colors.brand.soft : theme.colors.text.muted} />
      <Text className={selected ? "font-sans text-xs font-semibold text-text" : "font-sans text-xs text-text-muted"}>{label}</Text>
    </Pressable>
  );
}

export function DatePill({ locale, onPress, value }: { locale: string; onPress: () => void; value: string }) {
  return (
    <Pressable
      accessibilityLabel="Choose transaction date"
      accessibilityRole="button"
      className="min-h-11 flex-row items-center gap-2 rounded-full border border-surface-border bg-surface px-4"
      onPress={onPress}
    >
      <MaterialCommunityIcons name="calendar-month-outline" size={theme.icons.sm} color={theme.colors.brand.soft} />
      <Text className="font-sans text-sm font-semibold text-text">{formatIsoDateOnly(value, locale, { day: "numeric", month: "short", year: "numeric" })}</Text>
      <MaterialCommunityIcons name="chevron-down" size={theme.icons.sm} color={theme.colors.text.muted} />
    </Pressable>
  );
}

export function DropdownField({
  disabled = false,
  error,
  icon,
  label,
  onPress,
  subtitle,
  title
}: {
  disabled?: boolean;
  error?: string | undefined;
  icon: keyof typeof MaterialCommunityIcons.glyphMap | string;
  label: string;
  onPress: () => void;
  subtitle: string;
  title: string;
}) {
  const isEmoji = icon.length <= 4 && !icon.includes("-");

  return (
    <View className="gap-1.5">
      <Text className="font-sans text-sm font-semibold text-text">{label}</Text>
      <Pressable
        accessibilityRole="button"
        className="min-h-12 flex-row items-center gap-3 rounded-md border border-surface-border bg-surface px-3 py-2.5"
        disabled={disabled}
        onPress={disabled ? undefined : onPress}
      >
        <View className="h-9 w-9 items-center justify-center rounded-full bg-brand-deep">
          {isEmoji ? (
            <Text className="font-sans text-lg">{icon}</Text>
          ) : (
            <MaterialCommunityIcons name={icon as keyof typeof MaterialCommunityIcons.glyphMap} size={theme.icons.sm} color={theme.colors.brand.soft} />
          )}
        </View>
        <View className="min-w-0 flex-1">
          <Text className="font-sans text-sm font-semibold text-text" numberOfLines={1}>
            {title}
          </Text>
          <Text className="font-sans text-xs text-text-muted" numberOfLines={1}>
            {subtitle}
          </Text>
        </View>
        {disabled ? null : <MaterialCommunityIcons name="chevron-down" size={theme.icons.sm} color={theme.colors.text.muted} />}
      </Pressable>
      {error ? <Text className="font-sans text-xs text-state-danger">{error}</Text> : null}
    </View>
  );
}

export function DropdownOptionRow({
  icon,
  onPress,
  subtitle,
  title
}: {
  icon: keyof typeof MaterialCommunityIcons.glyphMap | string;
  onPress: () => void;
  subtitle: string;
  title: string;
}) {
  const isEmoji = icon.length <= 4 && !icon.includes("-");

  return (
    <Pressable
      accessibilityRole="menuitem"
      className="min-h-14 flex-row items-center gap-3 border-b border-surface-border py-3 last:border-b-0"
      onPress={onPress}
    >
      <View className="h-9 w-9 items-center justify-center rounded-full bg-brand-deep">
        {isEmoji ? (
          <Text className="font-sans text-lg">{icon}</Text>
        ) : (
          <MaterialCommunityIcons name={icon as keyof typeof MaterialCommunityIcons.glyphMap} size={theme.icons.sm} color={theme.colors.brand.soft} />
        )}
      </View>
      <View className="min-w-0 flex-1">
        <Text className="font-sans text-sm font-semibold text-text" numberOfLines={1}>
          {title}
        </Text>
        <Text className="font-sans text-xs text-text-muted" numberOfLines={1}>
          {subtitle}
        </Text>
      </View>
    </Pressable>
  );
}

export function OptionList({
  emptyMessage = "No options available.",
  onSelect,
  options
}: {
  emptyMessage?: string;
  onSelect: (id: number) => void;
  options: { id: number; icon: keyof typeof MaterialCommunityIcons.glyphMap | string; subtitle: string; title: string }[];
}) {
  if (options.length === 0) {
    return <Text className="font-sans text-sm text-text-muted">{emptyMessage}</Text>;
  }

  return (
    <View className="overflow-hidden rounded-lg border border-surface-border bg-surface px-3">
      {options.map((option) => (
        <DropdownOptionRow
          key={option.id}
          icon={option.icon}
          subtitle={option.subtitle}
          title={option.title}
          onPress={() => onSelect(option.id)}
        />
      ))}
    </View>
  );
}

export function SearchField({
  onChangeText,
  onClear,
  value
}: {
  onChangeText: (value: string) => void;
  onClear: () => void;
  value: string;
}) {
  return (
    <View className="mb-3 min-h-12 flex-row items-center gap-2 rounded-md border border-surface-border bg-background px-3">
      <MaterialCommunityIcons name="magnify" size={theme.icons.sm} color={theme.colors.text.muted} />
      <TextInput
        accessibilityLabel="Search categories"
        className="h-12 min-w-0 flex-1 font-sans text-sm text-text"
        onChangeText={onChangeText}
        placeholder="Search categories"
        placeholderTextColor={theme.colors.text.muted}
        value={value}
      />
      {value ? (
        <Pressable accessibilityLabel="Clear category search" accessibilityRole="button" onPress={onClear}>
          <MaterialCommunityIcons name="close-circle" size={theme.icons.sm} color={theme.colors.text.muted} />
        </Pressable>
      ) : null}
    </View>
  );
}

export function AccountSelectorContent({
  currencyCode,
  groupedMemberAccounts,
  locale,
  onSelect,
  ownAccounts
}: {
  currencyCode: string;
  groupedMemberAccounts: GroupedMemberAccounts[];
  locale: string;
  onSelect: (accountId: number) => void;
  ownAccounts: AccountApi[];
}) {
  if (groupedMemberAccounts.length > 0) {
    return (
      <ScrollView className="max-h-96" showsVerticalScrollIndicator={false}>
        <View className="gap-4">
          <View className="gap-2">
            <Text className="font-sans text-xs font-bold uppercase tracking-wider text-text-muted">My Accounts</Text>
            <View className="overflow-hidden rounded-lg border border-surface-border bg-surface px-3">
              {ownAccounts.map((account) => (
                <DropdownOptionRow
                  key={account.id}
                  icon={account.type === "Credit Card" ? "credit-card-outline" : "bank-outline"}
                  subtitle={accountBalanceLabel(account, currencyCode, locale)}
                  title={account.name}
                  onPress={() => onSelect(account.id)}
                />
              ))}
            </View>
          </View>

          {groupedMemberAccounts.map((group) => (
            <View key={group.ownerDisplayName} className="gap-2">
              <Text className="font-sans text-xs font-bold uppercase tracking-wider text-text-muted">
                {group.ownerDisplayName}’s Accounts
              </Text>
              <View className="overflow-hidden rounded-lg border border-surface-border bg-surface px-3">
                {group.accounts.map((acc) => (
                  <DropdownOptionRow
                    key={acc.id}
                    icon={acc.type === "Credit Card" ? "credit-card-outline" : "bank-outline"}
                    subtitle={`${acc.ownerDisplayName} · ${acc.type}`}
                    title={`${acc.name} (${acc.ownerDisplayName})`}
                    onPress={() => onSelect(acc.id)}
                  />
                ))}
              </View>
            </View>
          ))}
        </View>
      </ScrollView>
    );
  }

  return (
    <OptionList
      options={ownAccounts.map((account) => ({
        id: account.id,
        icon: account.type === "Credit Card" ? "credit-card-outline" : "bank-outline",
        subtitle: accountBalanceLabel(account, currencyCode, locale),
        title: account.name
      }))}
      onSelect={onSelect}
    />
  );
}

export function SplitPreviewCard({
  currencyCode,
  error,
  isLoading,
  isQueryError,
  items,
  locale,
  onAmountChange,
  onPercentageChange,
  onRetry,
  splitType,
  values
}: {
  currencyCode: string;
  error?: string | undefined;
  isLoading: boolean;
  isQueryError: boolean;
  items: SplitPreviewItem[];
  locale: string;
  onAmountChange: (participantId: number, value: string) => void;
  onPercentageChange: (participantId: number, value: string) => void;
  onRetry: () => void;
  splitType: SplitType;
  values: Pick<TransactionFormValues, "allocationAmounts" | "allocationPercentages">;
}) {
  return (
    <View className="gap-2">
      <Text className="font-sans text-sm font-semibold text-text-muted">Split Preview</Text>
      <View className="rounded-md border border-surface-border bg-surface px-3 py-2">
        {isLoading ? <Text className="font-sans text-sm text-text-muted">Loading shared vault members...</Text> : null}
        {isQueryError ? (
          <View className="gap-2">
            <Text className="font-sans text-sm text-state-danger">Could not load shared vault members.</Text>
            <Pressable accessibilityRole="button" className="self-start rounded-full border border-brand px-3 py-1.5" onPress={onRetry}>
              <Text className="font-sans text-xs font-semibold text-brand-soft">Retry</Text>
            </Pressable>
          </View>
        ) : null}
        {!isLoading && !isQueryError && items.length === 0 ? <Text className="font-sans text-sm text-text-muted">Choose a shared vault to preview the split.</Text> : null}
        {items.map((item) => (
          <View key={item.id} className="flex-row items-center border-b border-surface-border py-2.5 last:border-b-0">
            <View className={item.isCurrent ? "mr-2.5 h-8 w-8 items-center justify-center rounded-full bg-brand" : "mr-2.5 h-8 w-8 items-center justify-center rounded-full bg-brand-deep"}>
              <Text className="font-sans text-xs font-bold text-text">{initials(item.name)}</Text>
            </View>
            <Text className="min-w-0 flex-1 font-sans text-sm font-semibold text-text" numberOfLines={1}>
              {item.name}
            </Text>
            {splitType === ALLOCATION_PERCENTAGE ? (
              <TextInput
                className="mr-2 h-10 w-16 rounded-md bg-brand-deep py-0 text-center font-sans text-sm font-semibold leading-5 text-text"
                inputMode="decimal"
                keyboardType="decimal-pad"
                onChangeText={(value) => onPercentageChange(item.id, value)}
                value={values.allocationPercentages[String(item.id)] ?? ""}
              />
            ) : (
              <View className="mr-2 min-w-10 items-center rounded-full bg-brand-deep px-2.5 py-1.5">
                <Text className="font-sans text-xs font-semibold text-brand-soft">{item.percentage}%</Text>
              </View>
            )}
            {splitType === ALLOCATION_FIXED ? (
              <TextInput
                className="h-10 w-[100px] rounded-md border border-surface-border bg-background px-2 py-0 text-center font-sans text-sm font-semibold leading-5 text-text"
                inputMode="decimal"
                keyboardType="decimal-pad"
                onChangeText={(value) => onAmountChange(item.id, value)}
                value={values.allocationAmounts[String(item.id)] ?? ""}
              />
            ) : (
              <Text className="w-20 text-right font-sans text-sm font-semibold text-text">{formatCurrency(item.amount, currencyCode, locale)}</Text>
            )}
          </View>
        ))}
        <View className="mt-1.5 flex-row items-center gap-2">
          <MaterialCommunityIcons name="information-outline" size={theme.icons.xs} color={theme.colors.text.muted} />
          <Text className="flex-1 font-sans text-xs text-text-muted">Split is based on the amount entered above.</Text>
        </View>
      </View>
      {error ? <Text className="font-sans text-xs text-state-danger">{error}</Text> : null}
    </View>
  );
}

export function accountBalanceLabel(account: { balance?: number | null | undefined; type?: string | undefined }, currencyCode: string, locale: string) {
  const balance = typeof account.balance === "number" ? account.balance : null;
  const balanceText = balance === null ? "Balance unavailable" : `${formatCurrency(balance, currencyCode, locale)} available`;
  return account.type ? `${balanceText} · ${account.type}` : balanceText;
}

function initials(name: string) {
  return name
    .split(" ")
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? "")
    .join("");
}
