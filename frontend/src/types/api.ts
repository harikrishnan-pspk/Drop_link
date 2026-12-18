export type ExpirationOption = "10m" | "1h" | "24h" | "7d" | "never";

export type PreviewKind = "image" | "pdf" | "text" | "none";

export interface AppConfig {
  app_name: string;
  max_file_size_bytes: number;
  max_files_per_request: number;
  allow_never_expires: boolean;
  supported_extensions: string[];
  expiration_options: ExpirationOption[];
}

export interface UploadedFileItem {
  share_id: string;
  share_url: string;
  original_filename: string;
  file_size: number;
  mime_type: string;
  is_password_protected: boolean;
  created_at: string;
  expires_at: string | null;
  deletion_token: string;
  preview_supported: boolean;
}

export interface UploadResponse {
  files: UploadedFileItem[];
  session_token: string;
}

export interface PublicShareMetadata {
  share_id: string;
  original_filename: string;
  file_size: number;
  mime_type: string;
  is_password_protected: boolean;
  is_unlocked: boolean;
  created_at: string;
  expires_at: string | null;
  download_count: number;
  last_downloaded_at: string | null;
  preview_supported: boolean;
  preview_kind: PreviewKind;
}

export interface VerifyPasswordResponse {
  access_token: string;
  expires_in: number;
}

export interface DownloadInfoResponse {
  download_url: string;
  filename: string;
  expires_in: number;
}

export interface DownloadActivityPoint {
  downloaded_at: string;
  action: string;
}

export interface SessionShareItem {
  share_id: string;
  share_url: string;
  original_filename: string;
  file_size: number;
  mime_type: string;
  is_password_protected: boolean;
  created_at: string;
  expires_at: string | null;
  is_expired: boolean;
  download_count: number;
  last_downloaded_at: string | null;
  recent_downloads: DownloadActivityPoint[];
  preview_supported: boolean;
}

export interface SessionSharesResponse {
  shares: SessionShareItem[];
}

export interface DeleteShareResponse {
  share_id: string;
  deleted: boolean;
  message: string;
}
