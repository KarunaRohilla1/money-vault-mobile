import { useLocalSearchParams } from "expo-router";

import { TransferDetailScreen } from "@/features/transfers/TransferDetailScreen";

export default function TransferDetailRoute() {
  const params = useLocalSearchParams<{ groupId?: string }>();
  const transferGroupId = params.groupId ?? null;

  return <TransferDetailScreen transferGroupId={transferGroupId} />;
}
