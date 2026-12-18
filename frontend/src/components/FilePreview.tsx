import { AlertCircle, Eye, Loader2 } from "lucide-react";
import { useEffect, useState } from "react";
import { fetchPreviewBlob } from "../lib/api";
import type { PreviewKind } from "../types/api";

interface FilePreviewProps {
  shareId: string;
  filename: string;
  previewKind: PreviewKind;
  accessToken: string | null;
}

export function FilePreview({ shareId, filename, previewKind, accessToken }: FilePreviewProps) {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [objectUrl, setObjectUrl] = useState<string | null>(null);
  const [textContent, setTextContent] = useState<string | null>(null);

  useEffect(() => {
    if (previewKind === "none") return;

    let cancelled = false;
    let createdUrl: string | null = null;

    setLoading(true);
    setError(null);
    setObjectUrl(null);
    setTextContent(null);

    fetchPreviewBlob(shareId, accessToken)
      .then(async (blob) => {
        if (cancelled) return;
        if (previewKind === "text") {
          const text = await blob.text();
          if (!cancelled) {
            setTextContent(text);
            setLoading(false);
          }
        } else {
          createdUrl = URL.createObjectURL(blob);
          setObjectUrl(createdUrl);
          setLoading(false);
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : "Preview could not be loaded.");
          setLoading(false);
        }
      });

    return () => {
      cancelled = true;
      if (createdUrl) {
        URL.revokeObjectURL(createdUrl);
      }
    };
  }, [shareId, previewKind, accessToken]);

  if (previewKind === "none") {
    return null;
  }

  return (
    <div className="mt-6 overflow-hidden rounded-2xl border border-slate-200 bg-slate-50/70 dark:border-slate-800 dark:bg-slate-950/60">
      <div className="flex items-center justify-between border-b border-slate-200/80 px-4 py-3 dark:border-slate-800">
        <div className="flex items-center gap-2 text-sm font-medium text-slate-700 dark:text-slate-200">
          <Eye className="h-4 w-4 text-indigo-500" />
          <span>Safe File Preview</span>
        </div>
        <span className="rounded-md bg-slate-200/70 px-2 py-0.5 text-xs font-medium uppercase text-slate-600 dark:bg-slate-800 dark:text-slate-300">
          {previewKind}
        </span>
      </div>

      <div className="p-4">
        {loading && (
          <div className="flex h-48 items-center justify-center gap-2 text-sm text-slate-500 dark:text-slate-400">
            <Loader2 className="h-5 w-5 animate-spin text-indigo-500" />
            <span>Loading preview...</span>
          </div>
        )}

        {error && (
          <div className="flex items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-700 dark:border-rose-900/50 dark:bg-rose-950/40 dark:text-rose-300">
            <AlertCircle className="h-4 w-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {!loading && !error && previewKind === "image" && objectUrl && (
          <div className="flex justify-center">
            <img
              src={objectUrl}
              alt={filename}
              className="max-h-[520px] w-auto rounded-xl border border-slate-200 bg-white object-contain shadow-sm dark:border-slate-800 dark:bg-slate-900"
            />
          </div>
        )}

        {!loading && !error && previewKind === "pdf" && objectUrl && (
          <iframe
            title={`PDF preview of ${filename}`}
            src={objectUrl}
            className="h-[560px] w-full rounded-xl border border-slate-200 bg-white dark:border-slate-800"
          />
        )}

        {!loading && !error && previewKind === "text" && textContent !== null && (
          <pre className="max-h-[480px] overflow-auto rounded-xl border border-slate-200 bg-white p-4 font-mono text-xs leading-relaxed text-slate-800 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-200">
            {textContent}
          </pre>
        )}
      </div>
    </div>
  );
}
