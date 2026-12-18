import {
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Download,
  ExternalLink,
  Eye,
  EyeOff,
  FolderOpen,
  Lock,
  QrCode,
  Share2,
  Trash2,
  UploadCloud,
  XCircle,
} from "lucide-react";
import { useRef, useState, type ChangeEvent, type DragEvent } from "react";
import { Link } from "react-router-dom";
import { downloadQrPng, getQrImageUrl, uploadSingleFile } from "../lib/api";
import { buildClientShareUrl, formatBytes, getExpirationLabel } from "../lib/format";
import type { AppConfig, ExpirationOption, UploadedFileItem } from "../types/api";
import { FileTypeBadge } from "./FileIcon";
import { QRModal } from "./QRModal";
import { useToast } from "./Toast";

type UploadStatus = "queued" | "uploading" | "success" | "error";

interface QueuedUpload {
  localId: string;
  file: File;
  progress: number;
  status: UploadStatus;
  error?: string;
  result?: UploadedFileItem;
}

interface UploadZoneProps {
  config: AppConfig;
}

export function UploadZone({ config }: UploadZoneProps) {
  const { showToast } = useToast();
  const inputRef = useRef<HTMLInputElement | null>(null);

  const [isDragging, setIsDragging] = useState(false);
  const [expiration, setExpiration] = useState<ExpirationOption>("24h");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [queue, setQueue] = useState<QueuedUpload[]>([]);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [qrTarget, setQrTarget] = useState<UploadedFileItem | null>(null);

  const isUploadingAny = queue.some((item) => item.status === "uploading");

  const startUploads = (selectedFiles: File[]) => {
    if (selectedFiles.length === 0) return;

    const batch = selectedFiles.slice(0, config.max_files_per_request);
    if (selectedFiles.length > config.max_files_per_request) {
      showToast(`Only the first ${config.max_files_per_request} files were queued.`, "info");
    }

    const newItems: QueuedUpload[] = batch.map((file) => ({
      localId: `${Date.now()}-${Math.random().toString(36).slice(2, 9)}`,
      file,
      progress: 0,
      status: "uploading",
    }));

    setQueue((prev) => [...newItems, ...prev]);

    for (const item of newItems) {
      if (item.file.size === 0) {
        setQueue((prev) =>
          prev.map((q) =>
            q.localId === item.localId
              ? { ...q, status: "error", error: "File is empty (0 bytes)." }
              : q,
          ),
        );
        continue;
      }

      if (item.file.size > config.max_file_size_bytes) {
        setQueue((prev) =>
          prev.map((q) =>
            q.localId === item.localId
              ? {
                  ...q,
                  status: "error",
                  error: `Exceeds maximum size of ${formatBytes(config.max_file_size_bytes)}.`,
                }
              : q,
          ),
        );
        continue;
      }

      uploadSingleFile(
        item.file,
        { expiration, password },
        (percent) => {
          setQueue((prev) =>
            prev.map((q) => (q.localId === item.localId ? { ...q, progress: percent } : q)),
          );
        },
      )
        .then((res) => {
          const uploaded = res.files[0];
          setQueue((prev) =>
            prev.map((q) =>
              q.localId === item.localId
                ? { ...q, status: "success", progress: 100, result: uploaded }
                : q,
            ),
          );
          showToast(`Uploaded ${uploaded.original_filename}`, "success");
        })
        .catch((err) => {
          const msg = err instanceof Error ? err.message : "Upload failed.";
          setQueue((prev) =>
            prev.map((q) =>
              q.localId === item.localId ? { ...q, status: "error", error: msg } : q,
            ),
          );
          showToast(msg, "error");
        });
    }
  };

  const handleFileInput = (e: ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files ? Array.from(e.target.files) : [];
    startUploads(files);
    e.target.value = "";
  };

  const handleDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(false);
    const files = Array.from(e.dataTransfer.files);
    startUploads(files);
  };

  const handleCopyLink = async (shareId: string) => {
    const url = buildClientShareUrl(shareId);
    try {
      await navigator.clipboard.writeText(url);
      setCopiedId(shareId);
      showToast("Sharing link copied!", "success");
      window.setTimeout(() => setCopiedId((curr) => (curr === shareId ? null : curr)), 2000);
    } catch {
      showToast("Could not copy link automatically.", "error");
    }
  };

  const handleNativeShare = async (item: UploadedFileItem) => {
    if (!navigator.share) return;
    const url = buildClientShareUrl(item.share_id);
    try {
      await navigator.share({
        title: `DropLink: ${item.original_filename}`,
        text: `Download ${item.original_filename} on DropLink`,
        url,
      });
    } catch {
      // Cancelled
    }
  };

  const removeQueueItem = (localId: string) => {
    setQueue((prev) => prev.filter((item) => item.localId !== localId));
  };

  const completedItems = queue.filter((q) => q.status === "success" && q.result);

  return (
    <div className="mx-auto w-full max-w-3xl">
      <div className="rounded-3xl border border-slate-200/90 bg-white/90 p-5 shadow-xl shadow-slate-200/60 backdrop-blur-md sm:p-7 dark:border-slate-800 dark:bg-slate-900/90 dark:shadow-black/30">
        {/* Drop Zone */}
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setIsDragging(true);
          }}
          onDragLeave={() => setIsDragging(false)}
          onDrop={handleDrop}
          className={`group relative flex flex-col items-center justify-center rounded-2xl border-2 border-dashed px-6 py-10 text-center transition-all duration-200 sm:py-12 ${
            isDragging
              ? "scale-[1.01] border-indigo-500 bg-indigo-50/70 dark:border-indigo-400 dark:bg-indigo-500/10"
              : "border-slate-300 bg-slate-50/60 hover:border-indigo-400 hover:bg-indigo-50/30 dark:border-slate-700 dark:bg-slate-950/50 dark:hover:border-indigo-500/70 dark:hover:bg-indigo-500/5"
          }`}
        >
          <input
            ref={inputRef}
            type="file"
            multiple
            onChange={handleFileInput}
            aria-label="Select files to upload"
            className="hidden"
          />

          <div className="mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-gradient-to-br from-indigo-600 to-sky-500 text-white shadow-md shadow-indigo-500/25 transition-transform duration-200 group-hover:-translate-y-0.5">
            <UploadCloud className="h-7 w-7" />
          </div>

          <h2 className="text-lg font-semibold text-slate-900 dark:text-white">
            Drag &amp; drop files here
          </h2>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            or select one or more files from your device
          </p>

          <button
            type="button"
            onClick={() => inputRef.current?.click()}
            className="mt-5 inline-flex items-center gap-2 rounded-xl bg-slate-900 px-5 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-slate-800 focus:ring-2 focus:ring-indigo-500 focus:ring-offset-2 focus:outline-none dark:bg-indigo-600 dark:hover:bg-indigo-500 dark:focus:ring-offset-slate-900"
          >
            <FolderOpen className="h-4 w-4" />
            Browse Files
          </button>

          <div className="mt-5 flex flex-wrap items-center justify-center gap-x-4 gap-y-1 text-xs text-slate-500 dark:text-slate-400">
            <span>
              Max file size:{" "}
              <strong className="font-semibold text-slate-700 dark:text-slate-200">
                {formatBytes(config.max_file_size_bytes)}
              </strong>
            </span>
            <span aria-hidden="true">&bull;</span>
            <span>
              Formats: PDF, DOC/DOCX, TXT, MD, CSV, JSON, PNG, JPG, GIF, WEBP, ZIP, MP4, MP3, WEBM
            </span>
          </div>
        </div>

        {/* Upload Settings: Expiration & Password */}
        <div className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label
              htmlFor="expiration-select"
              className="mb-1.5 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400"
            >
              <Clock className="h-3.5 w-3.5 text-indigo-500" />
              Link Expiration
            </label>
            <select
              id="expiration-select"
              value={expiration}
              disabled={isUploadingAny}
              onChange={(e) => setExpiration(e.target.value as ExpirationOption)}
              className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm font-medium text-slate-800 shadow-xs transition focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 focus:outline-none disabled:opacity-60 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
            >
              {config.expiration_options.map((opt) => (
                <option key={opt} value={opt}>
                  {getExpirationLabel(opt)}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label
              htmlFor="upload-password"
              className="mb-1.5 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400"
            >
              <Lock className="h-3.5 w-3.5 text-indigo-500" />
              Password Protection (Optional)
            </label>
            <div className="relative">
              <input
                id="upload-password"
                type={showPassword ? "text" : "password"}
                value={password}
                disabled={isUploadingAny}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Leave blank for open link"
                maxLength={128}
                className="w-full rounded-xl border border-slate-200 bg-white py-2.5 pr-10 pl-3.5 text-sm text-slate-800 shadow-xs transition placeholder:text-slate-400 focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 focus:outline-none disabled:opacity-60 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:placeholder:text-slate-500"
              />
              <button
                type="button"
                onClick={() => setShowPassword((v) => !v)}
                aria-label={showPassword ? "Hide password" : "Show password"}
                className="absolute inset-y-0 right-2 flex items-center px-1.5 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
              >
                {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
          </div>
        </div>

        {/* Active / Recent Upload Queue */}
        {queue.length > 0 && (
          <div className="mt-6 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                Upload Activity ({queue.length})
              </h3>
              {!isUploadingAny && (
                <button
                  type="button"
                  onClick={() => setQueue([])}
                  className="text-xs font-medium text-slate-500 transition hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200"
                >
                  Clear list
                </button>
              )}
            </div>

            {queue.map((item) => (
              <div
                key={item.localId}
                className="animate-fade-slide-up rounded-2xl border border-slate-200 bg-slate-50/70 p-4 dark:border-slate-800 dark:bg-slate-950/60"
              >
                <div className="flex items-center gap-3">
                  <FileTypeBadge mimeType={item.file.type || "application/octet-stream"} />

                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <p className="truncate text-sm font-semibold text-slate-900 dark:text-white">
                        {item.result?.original_filename || item.file.name}
                      </p>
                      <span className="shrink-0 text-xs font-medium text-slate-500 dark:text-slate-400">
                        {formatBytes(item.file.size)}
                      </span>
                    </div>

                    {item.status === "uploading" && (
                      <div className="mt-2">
                        <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
                          <div
                            className="h-full rounded-full bg-gradient-to-r from-indigo-600 to-sky-500 transition-all duration-150"
                            style={{ width: `${item.progress}%` }}
                          />
                        </div>
                        <p className="mt-1 text-xs text-indigo-600 dark:text-indigo-400">
                          Uploading... {item.progress}%
                        </p>
                      </div>
                    )}

                    {item.status === "success" && item.result && (
                      <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-emerald-600 dark:text-emerald-400">
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        <span>Ready to share</span>
                        {item.result.is_password_protected && (
                          <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-medium text-amber-800 dark:bg-amber-500/15 dark:text-amber-300">
                            <Lock className="h-3 w-3" />
                            Protected
                          </span>
                        )}
                      </div>
                    )}

                    {item.status === "error" && (
                      <div className="mt-1 flex items-center gap-1.5 text-xs text-rose-600 dark:text-rose-400">
                        <XCircle className="h-3.5 w-3.5 shrink-0" />
                        <span>{item.error}</span>
                      </div>
                    )}
                  </div>

                  {item.status !== "uploading" && (
                    <button
                      type="button"
                      onClick={() => removeQueueItem(item.localId)}
                      aria-label="Remove from list"
                      className="rounded-lg p-1.5 text-slate-400 transition hover:bg-slate-200/70 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  )}
                </div>

                {/* Instant Share Card on Success */}
                {item.status === "success" && item.result && (
                  <div className="mt-4 flex flex-col gap-4 border-t border-slate-200/80 pt-4 sm:flex-row sm:items-center dark:border-slate-800">
                    <div className="flex shrink-0 items-center justify-center rounded-xl border border-slate-200 bg-white p-2 dark:border-slate-800">
                      <img
                        src={getQrImageUrl(item.result.share_id)}
                        alt={`QR code for ${item.result.original_filename}`}
                        className="h-24 w-24 rounded-md object-contain"
                      />
                    </div>

                    <div className="min-w-0 flex-1 space-y-2.5">
                      <div className="flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2 dark:border-slate-800 dark:bg-slate-900">
                        <input
                          type="text"
                          readOnly
                          value={buildClientShareUrl(item.result.share_id)}
                          aria-label="Generated share URL"
                          className="w-full bg-transparent font-mono text-xs text-slate-700 focus:outline-none dark:text-slate-200"
                        />
                        <button
                          type="button"
                          onClick={() => handleCopyLink(item.result!.share_id)}
                          className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-indigo-600 px-2.5 py-1.5 text-xs font-semibold text-white transition hover:bg-indigo-500"
                        >
                          {copiedId === item.result.share_id ? (
                            <Check className="h-3.5 w-3.5" />
                          ) : (
                            <Copy className="h-3.5 w-3.5" />
                          )}
                          {copiedId === item.result.share_id ? "Copied" : "Copy Link"}
                        </button>
                      </div>

                      <div className="flex flex-wrap gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            downloadQrPng(item.result!.share_id)
                              .then(() => showToast("QR code downloaded.", "success"))
                              .catch(() => showToast("Failed to download QR.", "error"));
                          }}
                          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
                        >
                          <Download className="h-3.5 w-3.5" />
                          Download QR
                        </button>

                        <button
                          type="button"
                          onClick={() => setQrTarget(item.result!)}
                          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
                        >
                          <QrCode className="h-3.5 w-3.5" />
                          Enlarge QR
                        </button>

                        {typeof navigator !== "undefined" && typeof navigator.share === "function" && (
                          <button
                            type="button"
                            onClick={() => handleNativeShare(item.result!)}
                            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
                          >
                            <Share2 className="h-3.5 w-3.5" />
                            Share
                          </button>
                        )}

                        <Link
                          to={`/share/${item.result.share_id}`}
                          className="inline-flex items-center gap-1.5 rounded-lg border border-indigo-200 bg-indigo-50 px-3 py-1.5 text-xs font-medium text-indigo-700 transition hover:bg-indigo-100 dark:border-indigo-500/30 dark:bg-indigo-500/15 dark:text-indigo-300 dark:hover:bg-indigo-500/25"
                        >
                          <ExternalLink className="h-3.5 w-3.5" />
                          Open Share Page
                        </Link>
                      </div>
                    </div>
                  </div>
                )}
              </div>
            ))}

            {completedItems.length > 0 && (
              <div className="flex justify-end pt-1">
                <Link
                  to="/my-shares"
                  className="text-xs font-semibold text-indigo-600 transition hover:text-indigo-500 dark:text-indigo-400"
                >
                  Manage all uploads in My Shares &rarr;
                </Link>
              </div>
            )}
          </div>
        )}
      </div>

      {qrTarget && (
        <QRModal
          shareId={qrTarget.share_id}
          filename={qrTarget.original_filename}
          shareUrl={buildClientShareUrl(qrTarget.share_id)}
          onClose={() => setQrTarget(null)}
        />
      )}
    </div>
  );
}
