import { MaterialCommunityIcons } from "@expo/vector-icons";
import * as DocumentPicker from "expo-document-picker";
import { useRouter } from "expo-router";
import { useRef, useState } from "react";
import { ActivityIndicator, Pressable, Text, TextInput, View } from "react-native";

import { Screen } from "@/components/layout/Screen";

import { BottomSheet, CalendarDatePicker, ErrorView, PrimaryButton, SecondaryButton } from "@/components/ui";
import { useAccountsQuery } from "@/features/accounts/api";
import { useImportStatementMutation } from "@/features/inbox/api";
import { useCaptureDraftStore } from "@/features/inbox/captureDraftStore";
import {
  filterByDateRange,
  sanitizeTransactionDescription,
  STATEMENT_IMPORT_COPY,
  validateDateRange
} from "@/features/inbox/statementImportModel";
import { inboxRoutes } from "@/features/inbox/routes";
import { formatIsoDateOnly, todayLocalIso } from "@/lib/date";
import { goBackOrReplace } from "@/lib/navigation";
import { showToast } from "@/lib/toast";
import { ApiClientError } from "@/services/api/client";
import { useAuthStore } from "@/stores/authStore";
import { useSettingsStore } from "@/stores/settingsStore";
import { theme } from "@/theme";

interface SelectedFile {
  base64?: string | undefined;
  name: string;
  size?: number | undefined;
  type: string;
  uri: string;
}

async function uriToBase64(uri: string): Promise<string> {
  // React Native's built-in fetch handles both content:// (Android, from DocumentPicker) and
  // file:// (iOS) URIs via the native networking bridge — no expo-file-system needed.
  //
  // We intentionally do NOT use expo-file-system/legacy here: its top-level module code accesses
  // ExponentFileSystem.documentDirectory, which throws a TypeError when the native module is not
  // linked. Because this crash happens during Metro module evaluation (not at call time), the
  // surrounding try/catch cannot catch it — it causes a full app restart instead.
  const res = await fetch(uri);
  if (!res.ok) {
    throw new Error(`Failed to read file (HTTP ${res.status}).`);
  }
  const blob = await res.blob();
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const result = reader.result as string;
      // Strip the data-URL prefix (e.g. "data:application/pdf;base64,")
      const base64 = result.includes(",") ? result.split(",")[1]! : result;
      resolve(base64);
    };
    reader.onerror = () => reject(new Error("Failed to read file as base64."));
    reader.readAsDataURL(blob);
  });
}

export function StatementImportScreen() {
  const router = useRouter();
  const token = useAuthStore((state) => state.token);
  const vaultId = useAuthStore((state) => state.vault?.id ?? null);
  const locale = useSettingsStore((state) => state.locale);
  const accountsQuery = useAccountsQuery(token, vaultId);
  const importMutation = useImportStatementMutation(token, vaultId);
  const setStatementTransactions = useCaptureDraftStore((state) => state.setStatementTransactions);

  const today = todayLocalIso();
  const thirtyDaysAgo = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);

  const [selectedAccountId, setSelectedAccountId] = useState<number | null>(null);
  const [accountSheetVisible, setAccountSheetVisible] = useState(false);

  const [startDate, setStartDate] = useState(thirtyDaysAgo);
  const [endDate, setEndDate] = useState(today);
  const [datePickerTarget, setDatePickerTarget] = useState<"start" | "end" | null>(null);
  const [tempDate, setTempDate] = useState(today);

  const [file, setFile] = useState<SelectedFile | null>(null);
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [passwordError, setPasswordError] = useState(false);
  const [isReadingFile, setIsReadingFile] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const passwordInputRef = useRef<TextInput>(null);


  // Auto-select primary account once loaded
  const accounts = accountsQuery.data ?? [];
  const effectiveAccountId =
    selectedAccountId ?? accounts.find((a) => a.isPrimary)?.id ?? accounts[0]?.id ?? null;
  const selectedAccount = accounts.find((a) => a.id === effectiveAccountId);

  async function handlePickDocument() {
    setError(null);
    try {
      const result = await DocumentPicker.getDocumentAsync({
        copyToCacheDirectory: true,
        type: ["application/pdf"]
      });

      if (result.canceled || !result.assets || result.assets.length === 0) {
        return;
      }

      const asset = result.assets[0]!;
      setIsReadingFile(true);
      const base64 = await uriToBase64(asset.uri);
      setIsReadingFile(false);

      setFile({
        base64,
        name: asset.name,
        size: asset.size,
        type: asset.mimeType ?? "application/pdf",
        uri: asset.uri
      });
    } catch {
      setIsReadingFile(false);
      setError("Could not read the selected document. Please try again.");
    }
  }

  async function handleExtract() {
    setError(null);
    setPasswordError(false);

    if (!effectiveAccountId) {
      setError(STATEMENT_IMPORT_COPY.errorNoAccount);
      return;
    }

    const dateRangeError = validateDateRange(startDate, endDate);
    if (dateRangeError) {
      setError(dateRangeError);
      return;
    }

    if (!file || !file.base64) {
      setError(STATEMENT_IMPORT_COPY.errorNoFile);
      return;
    }

    try {
      // Backend document parsing & OCR extraction
      // Security note: file contents and passwords are never exposed in log outputs
      const response = await importMutation.mutateAsync({
        accountId: effectiveAccountId,
        endDate,
        fileBase64: file.base64,
        fileName: file.name,
        mimeType: file.type,
        password: password.trim() || undefined,
        startDate
      });

      const extracted = (response.transactions ?? []).map((tx) => ({
        ...tx,
        accountId: tx.accountId ?? effectiveAccountId,
        accountName: tx.accountName ?? selectedAccount?.name ?? null,
        description: sanitizeTransactionDescription(tx.description)
      }));

      // Enforce inclusive date-range filter on extracted transactions
      const filtered = filterByDateRange(extracted, startDate, endDate);

      if (filtered.length === 0) {
        setError(STATEMENT_IMPORT_COPY.emptyExtracted);
        return;
      }

      setStatementTransactions(filtered, effectiveAccountId, selectedAccount?.name ?? null);
      router.push(inboxRoutes.statementReview);
    } catch (err: any) {
      let message: string = STATEMENT_IMPORT_COPY.extractionFailed;
      const apiCode = err?.data?.code || err?.code;
      if (apiCode === "PASSWORD_REQUIRED") {
        message = STATEMENT_IMPORT_COPY.errorPasswordRequired;
        setPasswordError(true);
        setTimeout(() => passwordInputRef.current?.focus(), 100);
      } else if (apiCode === "INCORRECT_PASSWORD") {
        message = STATEMENT_IMPORT_COPY.errorIncorrectPassword;
        setPasswordError(true);
        setTimeout(() => passwordInputRef.current?.focus(), 100);
      } else if (apiCode === "UNSUPPORTED_ENCRYPTION") {
        message = STATEMENT_IMPORT_COPY.errorUnsupportedEncryption;
      } else if (err instanceof ApiClientError && err.isNetworkError) {
        message = "Network error. Check your connection and try again.";
      } else if (err instanceof Error) {
        message = err.message;
      }
      setError(message);
    }

  }

  return (
    <Screen contentClassName="gap-6 px-5 pb-16 pt-4">
      {/* Header */}
      <View className="relative items-center gap-3 pt-2">
        <Pressable
          accessibilityLabel="Back"
          accessibilityRole="button"
          className="absolute left-0 top-0 z-10 h-12 w-12 items-center justify-center rounded-full border border-surface-border bg-background-muted"
          onPress={() => goBackOrReplace(router, inboxRoutes.root)}
        >
          <MaterialCommunityIcons color={theme.colors.text.DEFAULT} name="arrow-left" size={theme.icons.md} />
        </Pressable>
        <View className="h-16 w-16 items-center justify-center rounded-full bg-brand-deep">
          <MaterialCommunityIcons color={theme.colors.brand.soft} name="file-import-outline" size={36} />
        </View>
        <Text className="font-sans text-2xl font-bold text-text">{STATEMENT_IMPORT_COPY.importTitle}</Text>
        <Text className="px-6 text-center font-sans text-sm text-text-muted">{STATEMENT_IMPORT_COPY.importSubtitle}</Text>
      </View>

      {error ? (
        <View className="rounded-xl border border-state-danger/40 bg-state-danger/10 p-4">
          <Text className="font-sans text-sm font-semibold text-state-danger">{error}</Text>
        </View>
      ) : null}

      {/* Account Picker */}
      <View className="gap-2 rounded-xl border border-surface-border bg-surface p-4">
        <Text className="font-sans text-xs font-bold uppercase tracking-wider text-text-muted">
          {STATEMENT_IMPORT_COPY.accountLabel}
        </Text>
        <Pressable
          accessibilityLabel="Select account for statement"
          accessibilityRole="button"
          className="h-14 flex-row items-center justify-between rounded-lg border border-surface-border bg-background-muted px-4"
          onPress={() => setAccountSheetVisible(true)}
        >
          <View className="flex-row items-center gap-3">
            <MaterialCommunityIcons
              color={theme.colors.brand.soft}
              name={selectedAccount?.type === "Credit Card" ? "credit-card-outline" : "bank-outline"}
              size={theme.icons.sm}
            />
            <Text className="font-sans text-base font-semibold text-text">
              {selectedAccount?.name ?? STATEMENT_IMPORT_COPY.accountPlaceholder}
            </Text>
          </View>
          <MaterialCommunityIcons color={theme.colors.text.muted} name="chevron-down" size={theme.icons.sm} />
        </Pressable>
      </View>

      {/* Date Range Picker */}
      <View className="gap-3 rounded-xl border border-surface-border bg-surface p-4">
        <Text className="font-sans text-xs font-bold uppercase tracking-wider text-text-muted">
          {STATEMENT_IMPORT_COPY.dateRangeSection}
        </Text>
        <View className="flex-row gap-3">
          {/* Start Date */}
          <Pressable
            accessibilityLabel="Select start date"
            accessibilityRole="button"
            className="flex-1 gap-1 rounded-lg border border-surface-border bg-background-muted p-3"
            onPress={() => {
              setTempDate(startDate);
              setDatePickerTarget("start");
            }}
          >
            <Text className="font-sans text-xs text-text-muted">{STATEMENT_IMPORT_COPY.dateStartLabel}</Text>
            <Text className="font-sans text-sm font-bold text-text">
              {formatIsoDateOnly(startDate, locale, { day: "numeric", month: "short", year: "numeric" })}
            </Text>
          </Pressable>

          {/* End Date */}
          <Pressable
            accessibilityLabel="Select end date"
            accessibilityRole="button"
            className="flex-1 gap-1 rounded-lg border border-surface-border bg-background-muted p-3"
            onPress={() => {
              setTempDate(endDate);
              setDatePickerTarget("end");
            }}
          >
            <Text className="font-sans text-xs text-text-muted">{STATEMENT_IMPORT_COPY.dateEndLabel}</Text>
            <Text className="font-sans text-sm font-bold text-text">
              {formatIsoDateOnly(endDate, locale, { day: "numeric", month: "short", year: "numeric" })}
            </Text>
          </Pressable>
        </View>
      </View>

      {/* File Selection */}
      <View className="gap-3 rounded-xl border border-surface-border bg-surface p-4">
        <Text className="font-sans text-xs font-bold uppercase tracking-wider text-text-muted">Statement File</Text>

        {file ? (
          <View className="flex-row items-center justify-between rounded-lg border border-brand/40 bg-brand-deep/30 p-4">
            <View className="flex-1 flex-row items-center gap-3">
              <MaterialCommunityIcons
                color={theme.colors.brand.soft}
                name="file-pdf-box"
                size={32}
              />
              <View className="min-w-0 flex-1">
                <Text className="font-sans text-sm font-bold text-text" numberOfLines={1}>
                  {file.name}
                </Text>
                <Text className="font-sans text-xs text-text-muted">{file.type}</Text>
              </View>
            </View>
            <Pressable
              accessibilityLabel="Remove file"
              accessibilityRole="button"
              className="p-2"
              onPress={() => {
                setFile(null);
                setPasswordError(false);
              }}
            >
              <MaterialCommunityIcons color={theme.colors.text.muted} name="close-circle-outline" size={theme.icons.md} />
            </Pressable>
          </View>
        ) : (
          <SecondaryButton
            disabled={isReadingFile}
            icon="file-document-outline"
            onPress={() => void handlePickDocument()}
          >
            Choose PDF Statement
          </SecondaryButton>
        )}

        {isReadingFile ? (
          <View className="flex-row items-center justify-center gap-2 pt-2">
            <ActivityIndicator color={theme.colors.brand.soft} size="small" />
            <Text className="font-sans text-xs text-text-muted">Loading file...</Text>
          </View>
        ) : null}
      </View>

      {/* Password field for PDF imports */}
      {file ? (
        <View className="gap-2 rounded-xl border border-surface-border bg-surface p-4">
          <Text className="font-sans text-xs font-bold uppercase tracking-wider text-text-muted">
            {STATEMENT_IMPORT_COPY.passwordLabel}
          </Text>
          <View
            className={`relative flex-row items-center rounded-lg border bg-background-muted px-3 ${
              passwordError ? "border-state-danger" : "border-surface-border"
            }`}
          >
            <MaterialCommunityIcons
              color={passwordError ? theme.colors.state.danger : theme.colors.brand.soft}
              name="lock-outline"
              size={theme.icons.sm}
            />
            <TextInput
              ref={passwordInputRef}
              autoCapitalize="none"
              autoCorrect={false}
              className="flex-1 px-3 py-3 font-sans text-sm text-text"
              placeholder={STATEMENT_IMPORT_COPY.passwordPlaceholder}
              placeholderTextColor={theme.colors.text.muted}
              secureTextEntry={!showPassword}
              value={password}
              onChangeText={(text) => {
                setPassword(text);
                if (passwordError) {
                  setPasswordError(false);
                }
              }}
            />
            <Pressable
              accessibilityLabel={showPassword ? "Hide password" : "Show password"}
              accessibilityRole="button"
              className="p-2"
              onPress={() => setShowPassword((prev) => !prev)}
            >
              <MaterialCommunityIcons
                color={theme.colors.text.muted}
                name={showPassword ? "eye-off-outline" : "eye-outline"}
                size={theme.icons.sm}
              />
            </Pressable>
          </View>
        </View>
      ) : null}

      {/* Action button */}
      <PrimaryButton
        disabled={!file || importMutation.isPending || isReadingFile}
        loading={importMutation.isPending}
        onPress={() => void handleExtract()}
      >
        {STATEMENT_IMPORT_COPY.continueButton}
      </PrimaryButton>

      {/* Account Bottom Sheet */}
      <BottomSheet
        title="Choose Account"
        visible={accountSheetVisible}
        onClose={() => setAccountSheetVisible(false)}
      >
        <View className="overflow-hidden rounded-lg border border-surface-border bg-surface px-3">
          {accounts.map((acc) => (
            <Pressable
              key={acc.id}
              accessibilityRole="button"
              className="min-h-14 flex-row items-center justify-between border-b border-surface-border py-3 last:border-b-0"
              onPress={() => {
                setSelectedAccountId(acc.id);
                setAccountSheetVisible(false);
              }}
            >
              <View className="flex-row items-center gap-3">
                <MaterialCommunityIcons
                  color={theme.colors.brand.soft}
                  name={acc.type === "Credit Card" ? "credit-card-outline" : "bank-outline"}
                  size={theme.icons.sm}
                />
                <View>
                  <Text className="font-sans text-base font-semibold text-text">{acc.name}</Text>
                  <Text className="font-sans text-xs text-text-muted">{acc.type}</Text>
                </View>
              </View>
              {acc.id === effectiveAccountId ? (
                <MaterialCommunityIcons color={theme.colors.brand.soft} name="check" size={theme.icons.sm} />
              ) : null}
            </Pressable>
          ))}
        </View>
      </BottomSheet>

      {/* Date Picker Bottom Sheet */}
      <BottomSheet
        title={datePickerTarget === "start" ? "Select Start Date" : "Select End Date"}
        visible={datePickerTarget !== null}
        onClose={() => setDatePickerTarget(null)}
      >
        <CalendarDatePicker
          locale={locale}
          selectedDate={tempDate}
          setSelectedDate={setTempDate}
          onCancel={() => setDatePickerTarget(null)}
          onConfirm={() => {
            if (datePickerTarget === "start") {
              setStartDate(tempDate);
            } else if (datePickerTarget === "end") {
              setEndDate(tempDate);
            }
            setDatePickerTarget(null);
          }}
        />
      </BottomSheet>
    </Screen>
  );
}
