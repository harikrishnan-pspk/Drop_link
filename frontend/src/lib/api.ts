import type {
  AppConfig,
  DeleteShareResponse,
  DownloadInfoResponse,
  ExpirationOption,
  PublicShareMetadata,
  SessionSharesResponse,
  UploadResponse,
  VerifyPasswordResponse,
} from "../types/api";
import { getSessionToken, saveDeletionToken, setSessionToken } from "./session";

const API_BASE = (import.meta.env.VITE_API_BASE_URL as string | undefined)?.replace(/\/+$/, "") || "";

export class ApiError extends Error {
  status: number;
  retryAfter?: number;

  constructor(message: string, status: number, retryAfter?: number) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.retryAfter = retryAfter;
  }
}

async function parseError(res: Response): Promise<ApiError> {
  let detail = `Request failed with status ${res.status}`;
  try {
    const body = await res.json();
    if (typeof body?.detail === "string") {
      detail = body.detail;
    }
  } catch {
    // Non-JSON response
  }
  const retryHeader = res.headers.get("Retry-After");
  const retryAfter = retryHeader ? Number.parseInt(retryHeader, 10) : undefined;
  return new ApiError(detail, res.status, Number.isNaN(retryAfter) ? undefined : retryAfter);
}

export async function fetchAppConfig(): Promise<AppConfig> {
  const res = await fetch(`${API_BASE}/api/config`);
  if (!res.ok) throw await parseError(res);
  return res.json();
}

export function uploadSingleFile(
  file: File,
  options: { expiration: ExpirationOption; password?: string },
  onProgress: (percent: number) => void,
): Promise<UploadResponse> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("POST", `${API_BASE}/api/files/upload`);

    const sessionToken = getSessionToken();
    if (sessionToken) {
      xhr.setRequestHeader("X-Session-Token", sessionToken);
    }

    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable && event.total > 0) {
        const pct = Math.min(99, Math.round((event.loaded / event.total) * 100));
        onProgress(pct);
      }
    };

    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) {
        try {
          const data: UploadResponse = JSON.parse(xhr.responseText);
          setSessionToken(data.session_token);
          for (const item of data.files) {
            saveDeletionToken(item.share_id, item.deletion_token);
          }
          onProgress(100);
          resolve(data);
        } catch {
          reject(new ApiError("Invalid server response.", xhr.status));
        }
      } else {
        let message = `Upload failed (${xhr.status})`;
        try {
          const err = JSON.parse(xhr.responseText);
          if (typeof err?.detail === "string") message = err.detail;
        } catch {
          // Ignore
        }
        reject(new ApiError(message, xhr.status));
      }
    };

    xhr.onerror = () => {
      reject(new ApiError("Network error while uploading file.", 0));
    };

    const formData = new FormData();
    formData.append("files", file);
    formData.append("expiration", options.expiration);
    if (options.password && options.password.trim()) {
      formData.append("password", options.password.trim());
    }
    xhr.send(formData);
  });
}

export async function fetchShareMetadata(
  shareId: string,
  accessToken?: string | null,
): Promise<PublicShareMetadata> {
  const headers: Record<string, string> = {};
  if (accessToken) headers["X-Share-Token"] = accessToken;
  const res = await fetch(`${API_BASE}/api/files/${encodeURIComponent(shareId)}`, { headers });
  if (!res.ok) throw await parseError(res);
  return res.json();
}

export async function verifySharePassword(
  shareId: string,
  password: string,
): Promise<VerifyPasswordResponse> {
  const res = await fetch(`${API_BASE}/api/files/${encodeURIComponent(shareId)}/verify-password`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ password }),
  });
  if (!res.ok) throw await parseError(res);
  return res.json();
}

export async function requestDownloadInfo(
  shareId: string,
  accessToken?: string | null,
): Promise<DownloadInfoResponse> {
  const headers: Record<string, string> = {};
  if (accessToken) headers["X-Share-Token"] = accessToken;
  const res = await fetch(`${API_BASE}/api/files/${encodeURIComponent(shareId)}/download`, { headers });
  if (!res.ok) throw await parseError(res);
  return res.json();
}

export async function fetchPreviewBlob(
  shareId: string,
  accessToken?: string | null,
): Promise<Blob> {
  const headers: Record<string, string> = {};
  if (accessToken) headers["X-Share-Token"] = accessToken;
  const res = await fetch(`${API_BASE}/api/files/${encodeURIComponent(shareId)}/preview`, { headers });
  if (!res.ok) throw await parseError(res);
  return res.blob();
}

export function getQrImageUrl(shareId: string): string {
  return `${API_BASE}/api/files/${encodeURIComponent(shareId)}/qr`;
}

export async function downloadQrPng(shareId: string): Promise<void> {
  const res = await fetch(getQrImageUrl(shareId));
  if (!res.ok) throw await parseError(res);
  const blob = await res.blob();
  const objectUrl = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = objectUrl;
  link.download = `droplink-${shareId}-qr.png`;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(objectUrl);
}

export async function fetchSessionShares(): Promise<SessionSharesResponse> {
  const token = getSessionToken();
  const headers: Record<string, string> = {};
  if (token) headers["X-Session-Token"] = token;
  const res = await fetch(`${API_BASE}/api/session/shares`, { headers });
  if (!res.ok) throw await parseError(res);
  return res.json();
}

export async function deleteShare(shareId: string, deletionToken: string): Promise<DeleteShareResponse> {
  const res = await fetch(`${API_BASE}/api/files/${encodeURIComponent(shareId)}`, {
    method: "DELETE",
    headers: { "X-Deletion-Token": deletionToken },
  });
  if (!res.ok) throw await parseError(res);
  return res.json();
}
