import type { Href } from "expo-router";

export const inboxRoutes = {
  approved: "/inbox/approved" as Href,
  capture: "/inbox/capture" as Href,
  duplicate: "/inbox/duplicate" as Href,
  parsing: "/inbox/parsing" as Href,
  review: "/inbox/review" as Href,
  root: "/inbox" as Href,
  // Feature: statement import
  statementImport: "/inbox/statement-import" as Href,
  statementReview: "/inbox/statement-review" as Href
} as const;
