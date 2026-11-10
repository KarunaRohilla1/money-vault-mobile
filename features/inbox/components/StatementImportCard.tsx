import { MaterialCommunityIcons } from "@expo/vector-icons";
import { Pressable, Text, View } from "react-native";

import { INBOX_COPY } from "@/features/inbox/inboxModel";
import { theme } from "@/theme";

interface StatementImportCardProps {
  onPress: () => void;
}

export function StatementImportCard({ onPress }: StatementImportCardProps) {
  return (
    <Pressable
      accessibilityLabel={INBOX_COPY.importStatement}
      accessibilityRole="button"
      className="flex-row items-center gap-3 rounded-xl border border-surface-border bg-surface px-4 py-4"
      onPress={onPress}
    >
      <View className="h-11 w-11 items-center justify-center rounded-full bg-brand-deep">
        <MaterialCommunityIcons color={theme.colors.brand.soft} name="file-import-outline" size={theme.icons.md} />
      </View>
      <View className="min-w-0 flex-1">
        <Text className="font-sans text-base font-bold text-text">{INBOX_COPY.importStatement}</Text>
        <Text className="font-sans text-sm text-text-muted">{INBOX_COPY.importStatementSubtitle}</Text>
      </View>
      <MaterialCommunityIcons color={theme.colors.text.muted} name="chevron-right" size={theme.icons.md} />
    </Pressable>
  );
}
