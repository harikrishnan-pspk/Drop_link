import type { ExpirationOption } from "../types/api";

export function formatBytes(bytes: number): string {
  if (bytes === 0) return "0 B";
  const units = ["B", "KB", "MB", "GB", "TB"];
  const k = 1024;
  const i = Math.min(Math.floor(Math.log(bytes) / Math.log(k)), units.length - 1);
  const value = bytes / Math.pow(k, i);
  return `${value >= 10 || i === 0 ? value.toFixed(0) : value.toFixed(1)} ${units[i]}`;
}

export function formatDateTime(iso: string | null): string {
  if (!iso) return "Never";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "Unknown";
  return date.toLocaleString(undefined, {
    year: "numeric",
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function formatTimeRemaining(expiresAt: string | null): string {
  if (!expiresAt) return "Never expires";
  const target = new Date(expiresAt).getTime();
  const diffMs = target - Date.now();
  if (diffMs <= 0) return "Expired";

  const totalMinutes = Math.floor(diffMs / 60000);
  const days = Math.floor(totalMinutes / (60 * 24));
  const hours = Math.floor((totalMinutes % (60 * 24)) / 60);
  const minutes = totalMinutes % 60;

  if (days > 0) return `${days}d ${hours}h left`;
  if (hours > 0) return `${hours}h ${minutes}m left`;
  if (minutes > 0) return `${minutes}m left`;
  return "< 1m left";
}

export function getExpirationLabel(option: ExpirationOption): string {
  switch (option) {
    case "10m":
      return "10 minutes";
    case "1h":
      return "1 hour";
    case "24h":
      return "24 hours";
    case "7d":
      return "7 days";
    case "never":
      return "Never expires";
  }
}

export function formatMimeLabel(mime: string, filename: string): string {
  const ext = filename.includes(".") ? filename.split(".").pop()?.toUpperCase() : "";
  if (mime === "application/pdf") return "PDF Document";
  if (mime.includes("wordprocessingml") || mime === "application/msword") return "Word Document";
  if (mime === "application/zip") return "ZIP Archive";
  if (mime.startsWith("image/")) return `${ext || "Image"} Image`;
  if (mime.startsWith("video/")) return `${ext || "Video"} Video`;
  if (mime.startsWith("audio/")) return `${ext || "Audio"} Audio`;
  if (mime === "application/json") return "JSON File";
  if (mime === "text/csv") return "CSV Spreadsheet";
  if (mime === "text/markdown") return "Markdown Text";
  if (mime.startsWith("text/")) return "Plain Text";
  return ext ? `${ext} File` : mime;
}

export function buildClientShareUrl(shareId: string): string {
  return `${window.location.origin}/share/${shareId}`;
}
