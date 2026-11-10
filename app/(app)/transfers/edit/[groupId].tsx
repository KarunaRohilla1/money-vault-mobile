import { useLocalSearchParams } from "expo-router";

import { TransfersScreen } from "@/features/transfers/TransfersScreen";

export default function TransferEditRoute() {
  const params = useLocalSearchParams<{ groupId?: string }>();
  const transferGroupId = params.groupId ?? null;

  return <TransfersScreen transferGroupId={transferGroupId} />;
}
