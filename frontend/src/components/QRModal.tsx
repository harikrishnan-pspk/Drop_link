import { Check, Copy, Download, Share2, X } from "lucide-react";
import { useState } from "react";
import { downloadQrPng, getQrImageUrl } from "../lib/api";
import { useToast } from "./Toast";

interface QRModalProps {
  shareId: string;
  filename: string;
  shareUrl: string;
  onClose: () => void;
}

export function QRModal({ shareId, filename, shareUrl, onClose }: QRModalProps) {
  const { showToast } = useToast();
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopied(true);
      showToast("Share link copied to clipboard.", "success");
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      showToast("Unable to copy link automatically.", "error");
    }
  };

  const handleDownloadQr = async () => {
    try {
      await downloadQrPng(shareId);
      showToast("QR code downloaded.", "success");
    } catch {
      showToast("Failed to download QR code.", "error");
    }
  };

  const handleNativeShare = async () => {
    if (!navigator.share) return;
    try {
      await navigator.share({
        title: `DropLink: ${filename}`,
        text: `Download ${filename} via DropLink`,
        url: shareUrl,
      });
    } catch {
      // User dismissed native share dialog
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label="Share QR code"
      onClick={onClose}
    >
      <div
        className="animate-fade-slide-up w-full max-w-sm rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl dark:border-slate-800 dark:bg-slate-900"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h3 className="text-base font-semibold text-slate-900 dark:text-white">Scan QR Code</h3>
            <p className="truncate text-xs text-slate-500 dark:text-slate-400">{filename}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="rounded-lg p-1.5 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="mt-5 flex justify-center rounded-2xl border border-slate-100 bg-white p-4 shadow-inner dark:border-slate-800">
          <img
            src={getQrImageUrl(shareId)}
            alt={`QR code for ${filename}`}
            className="h-52 w-52 rounded-lg object-contain"
          />
        </div>

        <div className="mt-4 flex items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 dark:border-slate-800 dark:bg-slate-950">
          <input
            type="text"
            readOnly
            value={shareUrl}
            aria-label="Share link"
            className="w-full bg-transparent font-mono text-xs text-slate-700 focus:outline-none dark:text-slate-300"
          />
          <button
            type="button"
            onClick={handleCopy}
            className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-slate-900 px-2.5 py-1.5 text-xs font-medium text-white transition hover:bg-slate-700 dark:bg-indigo-600 dark:hover:bg-indigo-500"
          >
            {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
            {copied ? "Copied" : "Copy"}
          </button>
        </div>

        <div className="mt-4 flex gap-2">
          <button
            type="button"
            onClick={handleDownloadQr}
            className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm font-medium text-slate-700 transition hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
          >
            <Download className="h-4 w-4" />
            Download QR
          </button>

          {typeof navigator !== "undefined" && typeof navigator.share === "function" && (
            <button
              type="button"
              onClick={handleNativeShare}
              className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-indigo-600 px-3 py-2.5 text-sm font-medium text-white transition hover:bg-indigo-500"
            >
              <Share2 className="h-4 w-4" />
              Share
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
