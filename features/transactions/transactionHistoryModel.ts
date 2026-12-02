import * as XLSX from "xlsx";

import { isValidIsoDate, todayLocalIso } from "@/lib/date";
import type { TransactionHistoryItemApi, TransactionHistorySectionApi } from "@/services/api/types";

export function currentMonthKey(date = new Date()) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`;
}

export function monthLabel(month: string, locale: string, includeYear = true) {
  const [year, monthNumber] = month.split("-").map(Number);
  return new Intl.DateTimeFormat(locale, includeYear ? { month: "long", year: "numeric" } : { month: "long" }).format(
    new Date(year ?? new Date().getFullYear(), (monthNumber ?? 1) - 1, 1)
  );
}

function previousMonth(month: string) {
  const [year, monthNumber] = month.split("-").map(Number);
  return currentMonthKey(new Date(year ?? new Date().getFullYear(), (monthNumber ?? 1) - 2, 1));
}

export function buildMonths(oldestMonth: string | null | undefined, latestMonth: string | null | undefined) {
  const latest = latestMonth || currentMonthKey();
  const oldest = oldestMonth || latest;
  const months: string[] = [];
  let cursor = latest;

  while (cursor >= oldest) {
    months.push(cursor);
    cursor = previousMonth(cursor);
  }

  return months.length > 0 ? months : [currentMonthKey()];
}

export function groupMonthsByYear(months: string[], locale: string) {
  return months.reduce<{ months: { label: string; value: string }[]; year: string }[]>((groups, value) => {
    const year = value.slice(0, 4);
    const existing = groups.find((group) => group.year === year);
    const option = { label: monthLabel(value, locale, false), value };
    if (existing) {
      existing.months.push(option);
      return groups;
    }
    return [...groups, { months: [option], year }];
  }, []);
}

export function csvCell(value: string | number | boolean | null | undefined) {
  const text = String(value ?? "");
  return `"${text.replace(/"/g, '""')}"`;
}

export function transactionsToCsv(sections: TransactionHistorySectionApi[]) {
  const rows = sections.flatMap((section) => section.transactions);
  const header = ["Date", "Merchant", "Category", "Account", "Amount", "Type", "Notes", "Shared"];
  return [
    header.map(csvCell).join(","),
    ...rows.map((item) =>
      [
        item.date,
        item.merchant ?? item.title,
        item.category,
        item.account ?? item.transferMetadata?.toAccount ?? "",
        item.amount,
        item.transactionType,
        item.merchant ?? "",
        item.shared ? item.sharedVaultName ?? "Shared" : ""
      ].map(csvCell).join(",")
    )
  ].join("\n");
}

export function transactionCsvFilename(month: string) {
  return `money-vault-transactions-${month}-${todayLocalIso()}.csv`;
}

export function adjacentMonth(
  months: string[],
  currentMonth: string,
  direction: "prev" | "next"
): string | null {
  const index = months.indexOf(currentMonth);
  if (index === -1) {
    return null;
  }
  // `months` is ordered newest-first: "prev" moves forward in index (older), "next" moves backward (newer).
  const targetIndex = direction === "prev" ? index + 1 : index - 1;
  return targetIndex >= 0 && targetIndex < months.length ? (months[targetIndex] ?? null) : null;
}

export function monthDateBounds(month: string): { endDate: string; startDate: string } {
  const match = /^(\d{4})-(\d{2})$/.exec(month);
  if (!match) {
    const fallback = todayLocalIso();
    return { endDate: fallback, startDate: fallback };
  }
  const year = Number(match[1]);
  const monthNumber = Number(match[2]);
  const lastDay = new Date(year, monthNumber, 0).getDate();
  return {
    endDate: `${match[1]}-${match[2]}-${String(lastDay).padStart(2, "0")}`,
    startDate: `${match[1]}-${match[2]}-01`
  };
}

export function validateExportDateRange(startDate: string, endDate: string): string | null {
  if (!isValidIsoDate(startDate) || !isValidIsoDate(endDate)) {
    return "Please select valid start and end dates.";
  }
  if (startDate > endDate) {
    return "Start date must be on or before the end date.";
  }
  return null;
}

export function filterTransactionsByDateRange(
  sections: TransactionHistorySectionApi[],
  startDate: string,
  endDate: string
): TransactionHistoryItemApi[] {
  return sections
    .flatMap((section) => section.transactions)
    .filter((item) => {
      const isoDate = (item.date ?? "").slice(0, 10);
      return isoDate >= startDate && isoDate <= endDate;
    });
}

export function transactionExportRow(item: TransactionHistoryItemApi) {
  const expenseType = item.shared
    ? item.sharedVaultName
      ? `Shared (${item.sharedVaultName})`
      : "Shared"
    : "Personal";

  return {
    Date: item.date,
    "Description/Merchant": item.merchant ?? item.title,
    Type: item.transactionType,
    Category: item.category,
    Amount: item.amount,
    Account: item.account ?? item.transferMetadata?.toAccount ?? "",
    "Expense Type": expenseType,
    Notes: item.merchant ?? item.title ?? ""
  };
}

export function transactionsToWorkbook(items: TransactionHistoryItemApi[]): XLSX.WorkBook {
  const rows = items.map(transactionExportRow);
  const worksheet = XLSX.utils.json_to_sheet(rows, {
    header: [
      "Date",
      "Description/Merchant",
      "Type",
      "Category",
      "Amount",
      "Account",
      "Expense Type",
      "Notes"
    ]
  });
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, worksheet, "Transactions");
  return workbook;
}

export function transactionsToXlsxBase64(items: TransactionHistoryItemApi[]): string {
  const workbook = transactionsToWorkbook(items);
  return XLSX.write(workbook, { bookType: "xlsx", type: "base64" });
}

export function transactionXlsxFilename(startDate: string, endDate: string) {
  return `money-vault-transactions-${startDate}-to-${endDate}.xlsx`;
}
