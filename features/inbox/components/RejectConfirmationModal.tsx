import { MaterialCommunityIcons } from "@expo/vector-icons";
import { Modal, Text, View } from "react-native";

import { PrimaryButton, SecondaryButton } from "@/components/ui";
import { INBOX_COPY } from "@/features/inbox/inboxModel";
import { theme } from "@/theme";

interface RejectConfirmationModalProps {
  count?: number;
  isBulk?: boolean;
  loading?: boolean;
  onClose: () => void;
  onConfirm: () => void | Promise<void>;
  visible: boolean;
}

export function RejectConfirmationModal({
  count = 1,
  isBulk = false,
  loading = false,
  onClose,
  onConfirm,
  visible
}: RejectConfirmationModalProps) {
  return (
    <Modal animationType="fade" onRequestClose={onClose} transparent visible={visible}>
      <View className="flex-1 items-center justify-center bg-black/70 px-5">
        <View className="w-full gap-4 rounded-2xl border border-surface-border bg-surface p-5">
          <View className="flex-row items-center gap-3">
            <View className="h-10 w-10 items-center justify-center rounded-full bg-state-danger/15">
              <MaterialCommunityIcons color={theme.colors.state.danger} name="close-circle-outline" size={24} />
            </View>
            <View className="min-w-0 flex-1">
              <Text className="font-sans text-lg font-bold text-text">
                {isBulk ? INBOX_COPY.rejectBulkModalTitle : INBOX_COPY.rejectModalTitle}
              </Text>
            </View>
          </View>

          <Text className="font-sans text-sm text-text-muted">
            {isBulk ? INBOX_COPY.rejectBulkModalMessage(count) : INBOX_COPY.rejectModalMessage}
          </Text>

          <View className="gap-2.5 pt-1">
            <PrimaryButton
              className="bg-rose-700"
              disabled={loading}
              loading={loading}
              onPress={() => void onConfirm()}
            >
              {isBulk ? `${INBOX_COPY.rejectConfirm} (${count})` : INBOX_COPY.rejectConfirm}
            </PrimaryButton>
            <SecondaryButton disabled={loading} onPress={onClose}>
              {INBOX_COPY.rejectCancel}
            </SecondaryButton>
          </View>
        </View>
      </View>
    </Modal>
  );
}
