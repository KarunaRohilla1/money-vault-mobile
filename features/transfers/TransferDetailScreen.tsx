import { MaterialCommunityIcons } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import { useState } from "react";
import { Pressable, Text, View } from "react-native";

import { Screen } from "@/components/layout/Screen";
import { BottomSheet, CurrencyText, ErrorView, LoadingSkeleton, PrimaryButton, SecondaryButton } from "@/components/ui";
import { useTransferByGroupIdQuery, useDeleteTransferMutation } from "@/features/transfers/api";
import { formatIsoDateOnly } from "@/lib/date";
import { showToast } from "@/lib/toast";
import { useAuthStore } from "@/stores/authStore";
import { useSettingsStore } from "@/stores/settingsStore";
import { theme } from "@/theme";

interface TransferDetailScreenProps {
  transferGroupId: string | null;
}

function DetailRow({ label, value }: { label: string; value?: string | null }) {
  if (!value) {
    return null;
  }

  return (
    <View className="flex-row items-center justify-between gap-4 border-b border-surface-border py-3 last:border-b-0">
      <Text className="font-sans text-sm text-text-muted">{label}</Text>
      <Text className="min-w-0 flex-1 text-right font-sans text-sm font-semibold text-text" numberOfLines={2}>
        {value}
      </Text>
    </View>
  );
}

export function TransferDetailScreen({ transferGroupId }: TransferDetailScreenProps) {
  const router = useRouter();
  const token = useAuthStore((state) => state.token);
  const vaultId = useAuthStore((state) => state.vault?.id ?? null);
  const currencyCode = useSettingsStore((state) => state.currencyCode);
  const locale = useSettingsStore((state) => state.locale);
  const [deleteVisible, setDeleteVisible] = useState(false);

  const detailQuery = useTransferByGroupIdQuery(token, vaultId, transferGroupId);
  const deleteMutation = useDeleteTransferMutation(token, vaultId);

  if (transferGroupId === null) {
    return (
      <Screen>
        <ErrorView message="Transfer could not be opened." onRetry={() => router.back()} />
      </Screen>
    );
  }

  if (detailQuery.isLoading) {
    return (
      <Screen>
        <LoadingSkeleton variant="card" />
        <LoadingSkeleton variant="card" />
      </Screen>
    );
  }

  if (detailQuery.isError || !detailQuery.data) {
    return (
      <Screen>
        <ErrorView message="Transfer could not be loaded." onRetry={() => detailQuery.refetch()} />
      </Screen>
    );
  }

  const transfer = detailQuery.data;
  const dateLabel = formatIsoDateOnly(transfer.date, locale, { day: "numeric", month: "long", year: "numeric" });

  async function handleDelete() {
    try {
      await deleteMutation.mutateAsync(transfer.transferGroupId);
      setDeleteVisible(false);
      showToast("Transfer deleted.");
      router.replace("/transactions" as never);
    } catch (error) {
      showToast(error instanceof Error ? error.message : "Unable to delete transfer.");
    }
  }

  return (
    <Screen contentClassName="gap-4 px-5 pt-4">
      <View className="flex-row items-center justify-between">
        <Pressable
          accessibilityLabel="Back"
          accessibilityRole="button"
          className="h-11 w-11 items-center justify-center rounded-full bg-surface"
          onPress={() => router.back()}
        >
          <MaterialCommunityIcons name="chevron-left" size={theme.icons.lg} color={theme.colors.text.DEFAULT} />
        </Pressable>
        <Text className="font-sans text-lg font-bold text-text">Transfer Detail</Text>
        <View className="h-11 w-11" />
      </View>

      <View className="items-center rounded-lg border border-surface-border bg-surface p-5">
        <View className="mb-3 h-14 w-14 items-center justify-center rounded-full bg-brand-deep">
          <MaterialCommunityIcons name="bank-transfer" size={theme.icons.lg} color={theme.colors.brand.soft} />
        </View>
        <Text className="font-sans text-xl font-bold text-text" numberOfLines={1}>
          {transfer.fromAccountName} → {transfer.toAccountName}
        </Text>
        <CurrencyText
          value={transfer.amount}
          currencyCode={currencyCode}
          locale={locale}
          className="text-3xl font-bold text-state-info"
        />
        <Text className="mt-1 font-sans text-sm text-text-muted">Transfer</Text>
      </View>

      <View className="rounded-lg border border-surface-border bg-surface px-4">
        <DetailRow label="From" value={transfer.fromAccountName} />
        <DetailRow label="To" value={transfer.toAccountName} />
        <DetailRow label="Date" value={dateLabel} />
        <DetailRow label="Notes" value={transfer.notes ?? null} />
      </View>

      <View className="gap-3">
        <PrimaryButton onPress={() => router.push(`/transfers/edit/${transfer.transferGroupId}` as never)}>
          Edit
        </PrimaryButton>
        <SecondaryButton onPress={() => setDeleteVisible(true)}>Delete</SecondaryButton>
      </View>

      <BottomSheet visible={deleteVisible} title="Delete Transfer" onClose={() => setDeleteVisible(false)}>
        <View className="gap-4">
          <Text className="font-sans text-sm text-text-muted">
            Delete transfer of{" "}
            <CurrencyText value={transfer.amount} currencyCode={currencyCode} locale={locale} className="text-sm text-text" />{" "}
            from {transfer.fromAccountName} to {transfer.toAccountName} on {dateLabel}?
            {"\n\n"}
            This will update both account balances. This action cannot be undone.
          </Text>
          <PrimaryButton
            loading={deleteMutation.isPending}
            disabled={deleteMutation.isPending}
            className="bg-state-danger"
            icon="trash-can-outline"
            onPress={() => void handleDelete()}
          >
            Delete
          </PrimaryButton>
          <SecondaryButton disabled={deleteMutation.isPending} onPress={() => setDeleteVisible(false)}>
            Cancel
          </SecondaryButton>
        </View>
      </BottomSheet>
    </Screen>
  );
}
