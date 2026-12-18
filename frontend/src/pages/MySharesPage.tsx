import {
  Activity,
  Check,
  Clock,
  Copy,
  Download,
  ExternalLink,
  FolderUp,
  Loader2,
  Lock,
  QrCode,
  RefreshCw,
  Trash2,
} from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { FileTypeBadge } from "../components/FileIcon";
import { QRModal } from "../components/QRModal";
import { useToast } from "../components/Toast";
import { deleteShare, fetchSessionShares } from "../lib/api";
import {
  buildClientShareUrl,
  formatBytes,
  formatDateTime,
  formatTimeRemaining,
} from "../lib/format";
import { getDeletionToken, removeDeletionToken } from "../lib/session";
import type { SessionShareItem } from "../types/api";

export function MySharesPage() {
  const { showToast } = useToast();
  const [loading, setLoading] = useState(true);
  const [shares, setShares] = useState<SessionShareItem[]>([]);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [qrTarget, setQrTarget] = useState<SessionShareItem | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<SessionShareItem | null>(null);
  const [deleting, setDeleting] = useState(false);

  const loadShares = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetchSessionShares();
      setShares(res.shares);
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Failed to load session shares.", "error");
    } finally {
      setLoading(false);
    }
  }, [showToast]);

  useEffect(() => {
    loadShares();
  }, [loadShares]);

  const handleCopy = async (shareId: string) => {
    const url = buildClientShareUrl(shareId);
    try {
      await navigator.clipboard.writeText(url);
      setCopiedId(shareId);
      showToast("Share link copied.", "success");
      window.setTimeout(() => setCopiedId((c) => (c === shareId ? null : c)), 2000);
    } catch {
      showToast("Unable to copy link.", "error");
    }
  };

  const confirmDelete = async () => {
    if (!deleteTarget) return;
    const token = getDeletionToken(deleteTarget.share_id);
    if (!token) {
      showToast("Deletion token missing for this browser session.", "error");
      setDeleteTarget(null);
      return;
    }

    setDeleting(true);
    try {
      await deleteShare(deleteTarget.share_id, token);
      removeDeletionToken(deleteTarget.share_id);
      setShares((prev) => prev.filter((s) => s.share_id !== deleteTarget.share_id));
      showToast(`Deleted ${deleteTarget.original_filename}`, "success");
      setDeleteTarget(null);
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Failed to delete file.", "error");
    } finally {
      setDeleting(false);
    }
  };

  const totalDownloads = shares.reduce((acc, s) => acc + s.download_count, 0);
  const activeCount = shares.filter((s) => !s.is_expired).length;

  return (
    <div className="mx-auto max-w-5xl px-4 py-10 sm:px-6 sm:py-12">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl dark:text-white">
            My Shares
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            Files uploaded from this browser session, with live download counts and ownership controls.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={loadShares}
            disabled={loading}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 transition hover:bg-slate-50 disabled:opacity-60 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
          >
            <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} />
            Refresh
          </button>
          <Link
            to="/"
            className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 text-sm font-semibold text-white transition hover:bg-indigo-500"
          >
            <FolderUp className="h-4 w-4" />
            New Upload
          </Link>
        </div>
      </div>

      {/* Summary Cards */}
      <div className="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-3">
        <div className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <p className="text-xs font-semibold uppercase tracking-wider text-slate-400">
            Session Uploads
          </p>
          <p className="mt-1 text-2xl font-bold text-slate-900 dark:text-white">{shares.length}</p>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <p className="text-xs font-semibold uppercase tracking-wider text-slate-400">
            Active Links
          </p>
          <p className="mt-1 text-2xl font-bold text-emerald-600 dark:text-emerald-400">
            {activeCount}
          </p>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <p className="text-xs font-semibold uppercase tracking-wider text-slate-400">
            Total Downloads
          </p>
          <p className="mt-1 text-2xl font-bold text-indigo-600 dark:text-indigo-400">
            {totalDownloads}
          </p>
        </div>
      </div>

      {/* Shares List */}
      <div className="mt-8">
        {loading ? (
          <div className="flex h-48 items-center justify-center gap-2 text-sm text-slate-500 dark:text-slate-400">
            <Loader2 className="h-5 w-5 animate-spin text-indigo-500" />
            <span>Loading your shares...</span>
          </div>
        ) : shares.length === 0 ? (
          <div className="rounded-3xl border border-dashed border-slate-300 bg-white/70 p-12 text-center dark:border-slate-800 dark:bg-slate-900/50">
            <FolderUp className="mx-auto h-10 w-10 text-slate-400" />
            <h2 className="mt-4 text-lg font-semibold text-slate-900 dark:text-white">
              No shares in this session yet
            </h2>
            <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
              Upload a file on the home page to generate a link, QR code, and track downloads here.
            </p>
            <Link
              to="/"
              className="mt-5 inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-indigo-500"
            >
              Upload a File
            </Link>
          </div>
        ) : (
          <div className="space-y-4">
            {shares.map((item) => {
              const clientUrl = buildClientShareUrl(item.share_id);
              const hasDeletionToken = Boolean(getDeletionToken(item.share_id));

              return (
                <div
                  key={item.share_id}
                  className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs transition hover:shadow-md dark:border-slate-800 dark:bg-slate-900"
                >
                  <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
                    <div className="flex min-w-0 items-start gap-3.5">
                      <FileTypeBadge mimeType={item.mime_type} />
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <h3 className="truncate text-base font-semibold text-slate-900 dark:text-white">
                            {item.original_filename}
                          </h3>
                          {item.is_expired ? (
                            <span className="rounded-full bg-rose-100 px-2.5 py-0.5 text-xs font-medium text-rose-700 dark:bg-rose-500/15 dark:text-rose-300">
                              Expired
                            </span>
                          ) : (
                            <span className="rounded-full bg-emerald-100 px-2.5 py-0.5 text-xs font-medium text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300">
                              {formatTimeRemaining(item.expires_at)}
                            </span>
                          )}
                          {item.is_password_protected && (
                            <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2.5 py-0.5 text-xs font-medium text-amber-800 dark:bg-amber-500/15 dark:text-amber-300">
                              <Lock className="h-3 w-3" />
                              Protected
                            </span>
                          )}
                        </div>

                        <div className="mt-1.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-500 dark:text-slate-400">
                          <span>{formatBytes(item.file_size)}</span>
                          <span className="inline-flex items-center gap-1">
                            <Download className="h-3.5 w-3.5 text-indigo-500" />
                            <strong className="text-slate-700 dark:text-slate-200">
                              {item.download_count}
                            </strong>{" "}
                            {item.download_count === 1 ? "download" : "downloads"}
                          </span>
                          <span className="inline-flex items-center gap-1">
                            <Clock className="h-3.5 w-3.5" />
                            Last download:{" "}
                            {item.last_downloaded_at
                              ? formatDateTime(item.last_downloaded_at)
                              : "Never"}
                          </span>
                        </div>

                        <p className="mt-2 truncate font-mono text-xs text-slate-500 dark:text-slate-400">
                          {clientUrl}
                        </p>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        disabled={item.is_expired}
                        onClick={() => handleCopy(item.share_id)}
                        className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 transition hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
                      >
                        {copiedId === item.share_id ? (
                          <Check className="h-3.5 w-3.5 text-emerald-500" />
                        ) : (
                          <Copy className="h-3.5 w-3.5" />
                        )}
                        {copiedId === item.share_id ? "Copied" : "Copy Link"}
                      </button>

                      <button
                        type="button"
                        disabled={item.is_expired}
                        onClick={() => setQrTarget(item)}
                        className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 transition hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
                      >
                        <QrCode className="h-3.5 w-3.5" />
                        QR Code
                      </button>

                      {!item.is_expired && (
                        <Link
                          to={`/share/${item.share_id}`}
                          className="inline-flex items-center gap-1.5 rounded-xl border border-indigo-200 bg-indigo-50 px-3 py-2 text-xs font-semibold text-indigo-700 transition hover:bg-indigo-100 dark:border-indigo-500/30 dark:bg-indigo-500/15 dark:text-indigo-300"
                        >
                          <ExternalLink className="h-3.5 w-3.5" />
                          Open
                        </Link>
                      )}

                      <button
                        type="button"
                        disabled={!hasDeletionToken}
                        title={
                          hasDeletionToken
                            ? "Delete this share permanently"
                            : "Deletion token unavailable in this browser"
                        }
                        onClick={() => setDeleteTarget(item)}
                        className="inline-flex items-center gap-1.5 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-700 transition hover:bg-rose-100 disabled:opacity-40 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-300 dark:hover:bg-rose-500/20"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        Delete
                      </button>
                    </div>
                  </div>

                  {item.recent_downloads.length > 0 && (
                    <div className="mt-4 border-t border-slate-100 pt-3 dark:border-slate-800">
                      <p className="mb-1.5 flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                        <Activity className="h-3.5 w-3.5 text-indigo-500" />
                        Recent Download Activity
                      </p>
                      <div className="flex flex-wrap gap-2">
                        {item.recent_downloads.slice(0, 5).map((ev, idx) => (
                          <span
                            key={`${item.share_id}-ev-${idx}`}
                            className="rounded-lg bg-slate-100 px-2.5 py-1 text-[11px] text-slate-600 dark:bg-slate-800 dark:text-slate-300"
                          >
                            {formatDateTime(ev.downloaded_at)}
                          </span>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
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

      {deleteTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-label="Confirm file deletion"
        >
          <div className="animate-fade-slide-up w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl dark:border-slate-800 dark:bg-slate-900">
            <h3 className="text-lg font-bold text-slate-900 dark:text-white">Delete shared file?</h3>
            <p className="mt-2 text-sm text-slate-600 dark:text-slate-400">
              This will permanently remove{" "}
              <strong className="text-slate-900 dark:text-white">
                {deleteTarget.original_filename}
              </strong>{" "}
              from object storage and disable its sharing link immediately.
            </p>
            <div className="mt-6 flex justify-end gap-2">
              <button
                type="button"
                disabled={deleting}
                onClick={() => setDeleteTarget(null)}
                className="rounded-xl border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700 transition hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={deleting}
                onClick={confirmDelete}
                className="inline-flex items-center gap-2 rounded-xl bg-rose-600 px-4 py-2 text-sm font-semibold text-white transition hover:bg-rose-500 disabled:opacity-60"
              >
                {deleting && <Loader2 className="h-4 w-4 animate-spin" />}
                Delete Permanently
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
