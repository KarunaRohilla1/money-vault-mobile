import { MaterialCommunityIcons } from "@expo/vector-icons";
import { useQuery } from "@tanstack/react-query";
import { useRouter } from "expo-router";
import { useMemo } from "react";
import { Pressable, Text, View } from "react-native";

import { Screen } from "@/components/layout/Screen";
import { ErrorView, LoadingSkeleton } from "@/components/ui";
import {
  sharedVaultListStatusBadges,
  sharedVaultMemberCountLabel,
  sharedVaultRoleLabel,
  sharedVaultsForSwitch
} from "@/features/settings/sharedVaultModel";
import type { IconName } from "@/constants/navigation";
import { goBackOrReplace } from "@/lib/navigation";
import { queryKeys } from "@/lib/queryKeys";
import { apiClient, ApiClientError } from "@/services/api/client";
import type { SharedVaultSummaryApi } from "@/services/api/types";
import { useAuthStore } from "@/stores/authStore";
import { theme } from "@/theme";

function SharedVaultOption({
  description,
  icon,
  onPress,
  title
}: {
  description: string;
  icon: IconName;
  onPress: () => void;
  title: string;
}) {
  return (
    <Pressable
      accessibilityLabel={title}
      accessibilityRole="button"
      className="flex-row items-center gap-4 rounded-xl border border-surface-border bg-surface-muted p-4"
      onPress={onPress}
    >
      <View className="h-12 w-12 items-center justify-center rounded-full bg-brand-deep">
        <MaterialCommunityIcons name={icon} size={theme.icons.md} color={theme.colors.brand.soft} />
      </View>
      <View className="min-w-0 flex-1 gap-1">
        <Text className="font-sans text-base font-semibold text-text">{title}</Text>
        <Text className="font-sans text-sm text-text-muted">{description}</Text>
      </View>
      <MaterialCommunityIcons name="chevron-right" size={theme.icons.md} color={theme.colors.text.muted} />
    </Pressable>
  );
}

function SharedVaultStatusBadge({ label, tone }: { label: string; tone: "brand" | "muted" }) {
  return (
    <View className={`rounded-md px-2 py-0.5 ${tone === "brand" ? "bg-brand-deep" : "bg-background-muted"}`}>
      <Text className={`font-sans text-xs font-bold ${tone === "brand" ? "text-brand-soft" : "text-text-muted"}`}>{label}</Text>
    </View>
  );
}

function SharedVaultMembershipCard({
  onPress,
  vault
}: {
  onPress: () => void;
  vault: SharedVaultSummaryApi;
}) {
  const badges = sharedVaultListStatusBadges({
    includeInSafeToSpend: vault.includeInSafeToSpend,
    isPrimary: false,
    showOnDashboard: vault.showOnDashboard
  });

  return (
    <Pressable
      accessibilityHint="Opens vault details"
      accessibilityLabel={vault.name}
      accessibilityRole="button"
      className="flex-row items-center gap-3 rounded-xl border border-surface-border bg-surface px-3 py-3"
      onPress={onPress}
    >
      <View className="h-11 w-11 items-center justify-center rounded-full bg-brand-deep">
        <MaterialCommunityIcons name="account-group" size={theme.icons.md} color={theme.colors.brand.soft} />
      </View>
      <View className="min-w-0 flex-1 gap-1">
        <Text className="font-sans text-base font-semibold text-text" numberOfLines={1}>
          {vault.name}
        </Text>
        <Text className="font-sans text-sm text-text-muted" numberOfLines={1}>
          {sharedVaultMemberCountLabel(vault.memberCount)} · {sharedVaultRoleLabel(vault.role)}
        </Text>
        {badges.length > 0 ? (
          <View className="flex-row flex-wrap gap-1.5 pt-0.5">
            {badges.map((badge) => (
              <SharedVaultStatusBadge key={badge.key} label={badge.label} tone="muted" />
            ))}
          </View>
        ) : null}
      </View>
      <MaterialCommunityIcons name="chevron-right" size={theme.icons.md} color={theme.colors.text.muted} />
    </Pressable>
  );
}

export function SharedVaultScreen() {
  const router = useRouter();
  const token = useAuthStore((state) => state.token);

  const sharedVaultsQuery = useQuery({
    enabled: Boolean(token),
    queryFn: async () => apiClient.getSharedVaults(token ?? ""),
    queryKey: queryKeys.vaults.shared
  });

  const vaults = useMemo(() => sharedVaultsForSwitch(sharedVaultsQuery.data ?? []), [sharedVaultsQuery.data]);

  const handleCreatePress = () => {
    router.push("/settings/shared-vault/create" as never);
  };

  const handleJoinPress = () => {
    router.push("/settings/shared-vault/join" as never);
  };

  return (
    <Screen
      contentClassName="gap-6 px-5 pb-28 pt-4"
      onRefresh={() => sharedVaultsQuery.refetch()}
      refreshing={sharedVaultsQuery.isRefetching}
    >
      <View className="relative items-center gap-3 pt-2">
        <Pressable
          accessibilityLabel="Back"
          accessibilityRole="button"
          className="absolute left-0 top-0 z-10 h-12 w-12 items-center justify-center rounded-full border border-surface-border bg-background-muted"
          onPress={() => goBackOrReplace(router, "/more")}
        >
          <MaterialCommunityIcons name="arrow-left" size={theme.icons.md} color={theme.colors.text.DEFAULT} />
        </Pressable>
        <View className="items-center gap-1">
          <View className="h-12 w-12 items-center justify-center rounded-full bg-brand-deep">
            <MaterialCommunityIcons name="account-group" size={theme.icons.lg} color={theme.colors.brand.soft} />
          </View>
          <Text className="font-sans text-3xl font-bold text-text">Shared Vault</Text>
          <Text className="font-sans text-sm text-text-muted">Manage, create, or join shared vaults</Text>
        </View>
      </View>

      {sharedVaultsQuery.isLoading ? <LoadingSkeleton variant="card" /> : null}
      {sharedVaultsQuery.isError ? (
        <ErrorView
          message={
            sharedVaultsQuery.error instanceof ApiClientError
              ? sharedVaultsQuery.error.message
              : "Shared vaults could not be loaded."
          }
          onRetry={() => sharedVaultsQuery.refetch()}
        />
      ) : null}

      {vaults.length > 0 ? (
        <View className="gap-3">
          <Text className="font-sans text-sm font-bold uppercase text-text-muted">Your Shared Vaults</Text>
          {vaults.map((vault) => (
            <SharedVaultMembershipCard
              key={vault.id}
              onPress={() => router.push(`/settings/shared-vault/manage/${vault.id}` as never)}
              vault={vault}
            />
          ))}
        </View>
      ) : null}

      <View className="gap-3">
        {vaults.length > 0 ? (
          <Text className="font-sans text-sm font-bold uppercase text-text-muted">Add another</Text>
        ) : null}
        <SharedVaultOption
          icon="plus-circle-outline"
          title="Create Shared Vault"
          description="Create a new shared vault and invite members."
          onPress={handleCreatePress}
        />
        <SharedVaultOption
          icon="link-variant"
          title="Join Shared Vault"
          description="Join an existing shared vault with an invite code."
          onPress={handleJoinPress}
        />
      </View>
    </Screen>
  );
}
