import {
  File as GenericFileIcon,
  FileArchive,
  FileCode2,
  FileImage,
  FileSpreadsheet,
  FileText,
  Film,
  Music,
} from "lucide-react";

interface FileIconProps {
  mimeType: string;
  className?: string;
}

export function FileTypeBadge({ mimeType, className = "h-10 w-10" }: FileIconProps) {
  let Icon = GenericFileIcon;
  let colors = "bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300";

  if (mimeType.startsWith("image/")) {
    Icon = FileImage;
    colors = "bg-sky-50 text-sky-600 dark:bg-sky-500/15 dark:text-sky-400";
  } else if (mimeType === "application/pdf") {
    Icon = FileText;
    colors = "bg-rose-50 text-rose-600 dark:bg-rose-500/15 dark:text-rose-400";
  } else if (mimeType === "application/zip") {
    Icon = FileArchive;
    colors = "bg-amber-50 text-amber-600 dark:bg-amber-500/15 dark:text-amber-400";
  } else if (mimeType.startsWith("video/")) {
    Icon = Film;
    colors = "bg-violet-50 text-violet-600 dark:bg-violet-500/15 dark:text-violet-400";
  } else if (mimeType.startsWith("audio/")) {
    Icon = Music;
    colors = "bg-emerald-50 text-emerald-600 dark:bg-emerald-500/15 dark:text-emerald-400";
  } else if (mimeType === "application/json") {
    Icon = FileCode2;
    colors = "bg-indigo-50 text-indigo-600 dark:bg-indigo-500/15 dark:text-indigo-400";
  } else if (mimeType === "text/csv") {
    Icon = FileSpreadsheet;
    colors = "bg-teal-50 text-teal-600 dark:bg-teal-500/15 dark:text-teal-400";
  } else if (mimeType.startsWith("text/") || mimeType.includes("word")) {
    Icon = FileText;
    colors = "bg-indigo-50 text-indigo-600 dark:bg-indigo-500/15 dark:text-indigo-400";
  }

  return (
    <div className={`flex shrink-0 items-center justify-center rounded-xl ${colors} ${className}`}>
      <Icon className="h-5 w-5" />
    </div>
  );
}
