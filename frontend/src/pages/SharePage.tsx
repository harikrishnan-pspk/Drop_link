import {
  AlertTriangle,
  Calendar,
  Check,
  Clock,
  Copy,
  Download,
  FileWarning,
  HardDrive,
  Loader2,
  Lock,
  QrCode,
  Share2,
  ShieldAlert,
  Unlock,
} from "lucide-react";
import { useCallback, useEffect, useState, type FormEvent } from "react";
import { Link, useParams } from "react-router-dom";
import { FileTypeBadge } from "../components/FileIcon";
import { FilePreview } from "../components/FilePreview";
import { QRModal } from "../components/QRModal";
import { useToast } from "../components/Toast";
import {
  ApiError,
  fetchShareMetadata,
  requestDownloadInfo,
  verifySharePassword,
} from "../lib/api";
import {
  buildClientShareUrl,
  formatBytes,
  formatDateTime,
  formatMimeLabel,
  formatTimeRemaining,
} from "../lib/format";
import {
  getShareAccessToken,
  removeShareAccessToken,
  saveShareAccessToken,
} from "../lib/session";
import type { PublicShareMetadata } from "../types/api";

export function SharePage() {
  const { shareId = "" } = useParams<{ shareId: string }>();
  const { showToast } = useToast();

  const [loading, setLoading] = useState(true);
  const [metadata, setMetadata] = useState<PublicShareMetadata | null>(null);
  const [errorState, setErrorState] = useState<{ status: number; message: string } | null>(null);

  const [accessToken, setAccessToken] = useState<string | null>(() =>
    shareId ? getShareAccessToken(shareId) : null,
  );
  const [passwordInput, setPasswordInput] = useState("");
  const [verifying, setVerifying] = useState(false);
  const [passwordError, setPasswordError] = useState<string | null>(null);
  const [downloading, setDownloading] = useState(false);
  const [copied, setCopied] = useState(false);
  const [showQr, setShowQr] = useState(false);

  const loadMetadata = useCallback(
    async (tokenOverride?: string | null) => {
      if (!shareId) return;
      setLoading(true);
      setErrorState(null);
      const tokenToUse = tokenOverride !== undefined ? tokenOverride : accessToken;
      try {
        const data = await fetchShareMetadata(shareId, tokenToUse);
        setMetadata(data);
        if (data.is_password_protected && !data.is_unlocked && tokenToUse) {
          removeShareAccessToken(shareId);
          setAccessToken(null);
        }
      } catch (err) {
        if (err instanceof ApiError) {
          setErrorState({ status: err.status, message: err.message });
        } else {
          setErrorState({ status: 500, message: "Unable to load shared file." });
        }
      } finally {
        setLoading(false);
      }
    },
    [shareId, accessToken],
  );

  useEffect(() => {
    const saved = shareId ? getShareAccessToken(shareId) : null;
    setAccessToken(saved);
    loadMetadata(saved);
  }, [shareId]); // eslint-disable-line react-hooks/exhaustive-deps

  const handleUnlock = async (e: FormEvent) => {
    e.preventDefault();
    if (!passwordInput.trim() || !shareId) return;
    setVerifying(true);
    setPasswordError(null);
    try {
      const res = await verifySharePassword(shareId, passwordInput);
      saveShareAccessToken(shareId, res.access_token);
      setAccessToken(res.access_token);
      setPasswordInput("");
      showToast("File unlocked.", "success");
      await loadMetadata(res.access_token);
    } catch (err) {
      if (err instanceof ApiError) {
        setPasswordError(err.message);
      } else {
        setPasswordError("Failed to verify password.");
      }
    } finally {
      setVerifying(false);
    }
  };

  const handleDownload = async () => {
    if (!shareId) return;
    setDownloading(true);
    try {
      const info = await requestDownloadInfo(shareId, accessToken);
      const link = document.createElement("a");
      link.href = info.download_url;
      link.download = info.filename;
      link.rel = "noopener noreferrer";
      document.body.appendChild(link);
      link.click();
      link.remove();

      setMetadata((prev) =>
        prev
          ? {
              ...prev,
              download_count: prev.download_count + 1,
              last_downloaded_at: new Date().toISOString(),
            }
          : prev,
      );
      showToast("Download started.", "success");
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Download failed.";
      showToast(msg, "error");
      if (err instanceof ApiError && err.status === 410) {
        setErrorState({ status: 410, message: msg });
      }
    } finally {
      setDownloading(false);
    }
  };

  const shareUrl = buildClientShareUrl(shareId);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopied(true);
      showToast("Share link copied.", "success");
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      showToast("Failed to copy link.", "error");
    }
  };

  const handleNativeShare = async () => {
    if (!navigator.share || !metadata) return;
    try {
      await navigator.share({
        title: `DropLink: ${metadata.original_filename}`,
        text: `Download ${metadata.original_filename} via DropLink`,
        url: shareUrl,
      });
    } catch {
      // Cancelled
    }
  };

  if (loading) {
    return (
      <div className="mx-auto flex min-h-[60vh] max-w-2xl items-center justify-center px-4">
        <div className="flex flex-col items-center gap-3 text-slate-500 dark:text-slate-400">
          <Loader2 className="h-8 w-8 animate-spin text-indigo-500" />
          <p className="text-sm font-medium">Loading shared file...</p>
        </div>
      </div>
    );
  }

  if (errorState) {
    const isExpired = errorState.status === 410;
    return (
      <div className="mx-auto max-w-lg px-4 py-16 sm:py-24">
        <div className="rounded-3xl border border-slate-200 bg-white p-8 text-center shadow-lg dark:border-slate-800 dark:bg-slate-900">
          <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-rose-50 text-rose-600 dark:bg-rose-500/15 dark:text-rose-400">
            {isExpired ? <Clock className="h-7 w-7" /> : <AlertTriangle className="h-7 w-7" />}
          </div>
          <h1 className="text-xl font-bold text-slate-900 dark:text-white">
            {isExpired ? "This link has expired" : "File not available"}
          </h1>
          <p className="mt-2 text-sm text-slate-600 dark:text-slate-400">{errorState.message}</p>
          <Link
            to="/"
            className="mt-6 inline-flex items-center justify-center rounded-xl bg-indigo-600 px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-indigo-500"
          >
            Upload a new file
          </Link>
        </div>
      </div>
    );
  }

  if (!metadata) return null;

  return (
    <div className="mx-auto max-w-3xl px-4 py-10 sm:px-6 sm:py-14">
      <div className="animate-fade-slide-up rounded-3xl border border-slate-200/90 bg-white p-6 shadow-xl shadow-slate-200/50 sm:p-8 dark:border-slate-800 dark:bg-slate-900 dark:shadow-black/30">
        {/* File Header */}
        <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
          <div className="flex min-w-0 items-start gap-4">
            <FileTypeBadge mimeType={metadata.mime_type} className="h-12 w-12" />
            <div className="min-w-0">
              <h1 className="break-all text-xl font-bold text-slate-900 sm:text-2xl dark:text-white">
                {metadata.original_filename}
              </h1>
              <div className="mt-1.5 flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                <span className="rounded-md bg-slate-100 px-2 py-0.5 font-medium text-slate-700 dark:bg-slate-800 dark:text-slate-300">
                  {formatMimeLabel(metadata.mime_type, metadata.original_filename)}
                </span>
                <span>&bull;</span>
                <span>{formatBytes(metadata.file_size)}</span>
                {metadata.is_password_protected && (
                  <>
                    <span>&bull;</span>
                    <span className="inline-flex items-center gap-1 rounded-md bg-amber-50 px-2 py-0.5 font-medium text-amber-700 dark:bg-amber-500/15 dark:text-amber-300">
                      <Lock className="h-3 w-3" />
                      Password Protected
                    </span>
                  </>
                )}
              </div>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-2">
            <button
              type="button"
              onClick={handleCopy}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 transition hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
            >
              {copied ? <Check className="h-3.5 w-3.5 text-emerald-500" /> : <Copy className="h-3.5 w-3.5" />}
              {copied ? "Copied" : "Copy"}
            </button>
            <button
              type="button"
              onClick={() => setShowQr(true)}
              aria-label="Show QR code"
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 transition hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
            >
              <QrCode className="h-3.5 w-3.5" />
              QR
            </button>
            {typeof navigator !== "undefined" && typeof navigator.share === "function" && (
              <button
                type="button"
                onClick={handleNativeShare}
                aria-label="Share link"
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 transition hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
              >
                <Share2 className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        </div>

        {/* Metadata Grid */}
        <div className="mt-6 grid grid-cols-2 gap-3 rounded-2xl border border-slate-200/80 bg-slate-50/70 p-4 sm:grid-cols-4 dark:border-slate-800 dark:bg-slate-950/60">
          <div>
            <p className="flex items-center gap-1 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              <HardDrive className="h-3 w-3" /> Size
            </p>
            <p className="mt-1 text-sm font-semibold text-slate-800 dark:text-slate-100">
              {formatBytes(metadata.file_size)}
            </p>
          </div>
          <div>
            <p className="flex items-center gap-1 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              <Calendar className="h-3 w-3" /> Uploaded
            </p>
            <p className="mt-1 text-xs font-medium text-slate-700 dark:text-slate-200">
              {formatDateTime(metadata.created_at)}
            </p>
          </div>
          <div>
            <p className="flex items-center gap-1 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              <Clock className="h-3 w-3" /> Expires
            </p>
            <p className="mt-1 text-xs font-medium text-slate-700 dark:text-slate-200">
              {metadata.expires_at ? formatTimeRemaining(metadata.expires_at) : "Never"}
            </p>
          </div>
          <div>
            <p className="flex items-center gap-1 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              <Download className="h-3 w-3" /> Downloads
            </p>
            <p className="mt-1 text-sm font-semibold text-slate-800 dark:text-slate-100">
              {metadata.download_count}
            </p>
          </div>
        </div>

        {/* Locked vs Unlocked Content */}
        {metadata.is_password_protected && !metadata.is_unlocked ? (
          <form
            onSubmit={handleUnlock}
            className="mt-6 rounded-2xl border border-amber-200/90 bg-amber-50/50 p-6 dark:border-amber-500/25 dark:bg-amber-500/5"
          >
            <div className="flex items-start gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-amber-100 text-amber-700 dark:bg-amber-500/20 dark:text-amber-300">
                <Lock className="h-5 w-5" />
              </div>
              <div className="flex-1">
                <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                  Password required to access this file
                </h2>
                <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
                  Enter the password provided by the sender to preview and download.
                </p>

                <div className="mt-4 flex flex-col gap-2.5 sm:flex-row">
                  <input
                    type="password"
                    required
                    value={passwordInput}
                    onChange={(e) => setPasswordInput(e.target.value)}
                    placeholder="Enter share password"
                    aria-label="Share password"
                    className="flex-1 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm text-slate-900 shadow-xs focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                  />
                  <button
                    type="submit"
                    disabled={verifying}
                    className="inline-flex items-center justify-center gap-2 rounded-xl bg-indigo-600 px-5 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-indigo-500 disabled:opacity-60"
                  >
                    {verifying ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <Unlock className="h-4 w-4" />
                    )}
                    {verifying ? "Verifying..." : "Unlock File"}
                  </button>
                </div>

                {passwordError && (
                  <p className="mt-2.5 flex items-center gap-1.5 text-xs font-medium text-rose-600 dark:text-rose-400">
                    <ShieldAlert className="h-3.5 w-3.5 shrink-0" />
                    {passwordError}
                  </p>
                )}
              </div>
            </div>
          </form>
        ) : (
          <>
            <div className="mt-6 flex flex-col items-stretch justify-between gap-3 sm:flex-row sm:items-center">
              <button
                type="button"
                onClick={handleDownload}
                disabled={downloading}
                className="inline-flex items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-indigo-600 to-sky-500 px-6 py-3.5 text-sm font-semibold text-white shadow-md shadow-indigo-500/25 transition hover:brightness-105 disabled:opacity-60"
              >
                {downloading ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Download className="h-4 w-4" />
                )}
                {downloading ? "Preparing Download..." : "Download File"}
              </button>

              <p className="text-xs text-slate-500 dark:text-slate-400">
                {metadata.expires_at
                  ? `Available until ${formatDateTime(metadata.expires_at)}`
                  : "No automatic expiration set"}
              </p>
            </div>

            {metadata.preview_supported ? (
              <FilePreview
                shareId={metadata.share_id}
                filename={metadata.original_filename}
                previewKind={metadata.preview_kind}
                accessToken={accessToken}
              />
            ) : (
              <div className="mt-6 flex items-center gap-3 rounded-2xl border border-slate-200 bg-slate-50/70 p-4 text-sm text-slate-600 dark:border-slate-800 dark:bg-slate-950/60 dark:text-slate-400">
                <FileWarning className="h-5 w-5 shrink-0 text-slate-400" />
                <span>
                  Inline preview is not available for this file format ({metadata.mime_type}). Click{" "}
                  <strong className="text-slate-800 dark:text-slate-200">Download File</strong> to save it
                  to your device.
                </span>
              </div>
            )}
          </>
        )}
      </div>

      {showQr && (
        <QRModal
          shareId={metadata.share_id}
          filename={metadata.original_filename}
          shareUrl={shareUrl}
          onClose={() => setShowQr(false)}
        />
      )}
    </div>
  );
}
