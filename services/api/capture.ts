import { request } from "@/services/api/core";
import type {
  CaptureApproveRequestApi,
  CaptureApproveResponseApi,
  CaptureBulkRejectRequestApi,
  CaptureBulkRejectResponseApi,
  CaptureDraftCreateRequestApi,
  CaptureDraftResponseApi,
  CaptureInboxResponseApi,
  CaptureParseRequestApi,
  CaptureParseResponseApi,
  CaptureRejectResponseApi,
  StatementImportRequestApi,
  StatementImportResponseApi,
  SuccessApiResponse
} from "@/services/api/types";

export function parseCapture(token: string, body: CaptureParseRequestApi) {
  return request<CaptureParseResponseApi, CaptureParseRequestApi>({
    body,
    method: "POST",
    path: "/api/capture/parse",
    token
  });
}

export function createCaptureDraft(token: string, body: CaptureDraftCreateRequestApi) {
  return request<CaptureDraftResponseApi, CaptureDraftCreateRequestApi>({
    body,
    method: "POST",
    path: "/api/capture/drafts",
    token
  });
}

export function getCaptureInbox(token: string) {
  return request<CaptureInboxResponseApi>({
    path: "/api/capture/inbox",
    token
  });
}

export function approveCaptureDraft(token: string, draftId: number, body: CaptureApproveRequestApi = {}) {
  return request<CaptureApproveResponseApi, CaptureApproveRequestApi>({
    body,
    method: "POST",
    path: `/api/capture/drafts/${draftId}/approve`,
    token
  });
}

export function deleteCaptureDraft(token: string, draftId: number) {
  return request<SuccessApiResponse>({
    method: "DELETE",
    path: `/api/capture/drafts/${draftId}`,
    token
  });
}

export function rejectCaptureDraft(token: string, draftId: number) {
  return request<CaptureRejectResponseApi>({
    method: "POST",
    path: `/api/capture/drafts/${draftId}/reject`,
    token
  });
}

export function bulkRejectCaptureDrafts(token: string, body: CaptureBulkRejectRequestApi) {
  return request<CaptureBulkRejectResponseApi, CaptureBulkRejectRequestApi>({
    body,
    method: "POST",
    path: "/api/capture/drafts/bulk-reject",
    token
  });
}

// Feature: statement import
export function importStatement(token: string, body: StatementImportRequestApi) {
  return request<StatementImportResponseApi, StatementImportRequestApi>({
    body,
    method: "POST",
    path: "/api/capture/import-statement",
    token
  });
}
