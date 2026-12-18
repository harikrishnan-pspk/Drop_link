import { AlertCircle, Clock, Database, KeyRound, Lock, ShieldCheck } from "lucide-react";
import { Link } from "react-router-dom";

const SECURITY_PILLARS = [
  {
    title: "Server-Side Content Validation",
    description:
      "Every upload is checked for file size limits, extension allowlists, and actual binary/text file signatures rather than trusting browser MIME headers.",
    icon: ShieldCheck,
  },
  {
    title: "Argon2id Password Hashing & Rate Limits",
    description:
      "Optional share passwords are hashed with Argon2id and never stored in plain text. Verification endpoints enforce strict per-IP rate limiting.",
    icon: Lock,
  },
  {
    title: "Token-Protected Ownership Deletion",
    description:
      "Each upload issues a one-time deletion token hashed with SHA-256 on the server. Knowing a public share URL never allows deleting the file.",
    icon: KeyRound,
  },
  {
    title: "Automatic Expiration & Purge",
    description:
      "Links expire automatically on the backend and a scheduled cleanup worker removes expired files from both object storage and PostgreSQL.",
    icon: Clock,
  },
  {
    title: "Direct Object Storage & Presigned URLs",
    description:
      "Production deployments store payloads in Cloudflare R2 or AWS S3-compatible object storage and serve downloads via short-lived presigned URLs.",
    icon: Database,
  },
];

export function AboutPage() {
  return (
    <div className="mx-auto max-w-4xl px-4 py-12 sm:px-6 sm:py-16">
      <div className="max-w-2xl">
        <h1 className="text-3xl font-extrabold tracking-tight text-slate-900 sm:text-4xl dark:text-white">
          About DropLink
        </h1>
        <p className="mt-3 text-base leading-relaxed text-slate-600 dark:text-slate-300">
          DropLink is an instant, privacy-conscious file sharing platform built to move files
          between devices quickly without mandatory accounts or bloated workflows.
        </p>
      </div>

      <div className="mt-10 grid grid-cols-1 gap-5 sm:grid-cols-2">
        {SECURITY_PILLARS.map((item) => {
          const Icon = item.icon;
          return (
            <div
              key={item.title}
              className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs dark:border-slate-800 dark:bg-slate-900"
            >
              <div className="mb-3 flex h-10 w-10 items-center justify-center rounded-xl bg-indigo-50 text-indigo-600 dark:bg-indigo-500/15 dark:text-indigo-400">
                <Icon className="h-5 w-5" />
              </div>
              <h2 className="text-base font-semibold text-slate-900 dark:text-white">{item.title}</h2>
              <p className="mt-1.5 text-sm leading-relaxed text-slate-600 dark:text-slate-400">
                {item.description}
              </p>
            </div>
          );
        })}
      </div>

      <div className="mt-8 rounded-2xl border border-amber-200 bg-amber-50/70 p-6 dark:border-amber-500/30 dark:bg-amber-500/10">
        <div className="flex items-start gap-3">
          <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-amber-600 dark:text-amber-400" />
          <div>
            <h3 className="text-sm font-semibold text-amber-900 dark:text-amber-200">
              Security Transparency &amp; Malware Scanning Notice
            </h3>
            <p className="mt-1 text-sm leading-relaxed text-amber-800/90 dark:text-amber-200/80">
              DropLink enforces strict content-type inspection, safe filename sanitization, download
              attachment headers, and non-executable browser previews. However, as an initial MVP
              without an integrated antivirus scanning engine, uploaded files are not scanned for
              malware—please only open files from senders you trust. Download analytics track total
              download counts and timestamps without storing visitor IP addresses or claiming unique
              visitor counts.
            </p>
          </div>
        </div>
      </div>

      <div className="mt-10">
        <Link
          to="/"
          className="inline-flex items-center rounded-xl bg-indigo-600 px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-indigo-500"
        >
          Start Sharing Files
        </Link>
      </div>
    </div>
  );
}
