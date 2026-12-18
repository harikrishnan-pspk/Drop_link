import {
  Clock,
  Download,
  Link2,
  Lock,
  QrCode,
  ShieldCheck,
  Sparkles,
  UploadCloud,
  UserCheck,
  Zap,
} from "lucide-react";
import { useEffect, useState } from "react";
import { UploadZone } from "../components/UploadZone";
import { fetchAppConfig } from "../lib/api";
import type { AppConfig } from "../types/api";

const DEFAULT_CONFIG: AppConfig = {
  app_name: "DropLink",
  max_file_size_bytes: 50 * 1024 * 1024,
  max_files_per_request: 10,
  allow_never_expires: false,
  supported_extensions: [
    ".csv",
    ".doc",
    ".docx",
    ".gif",
    ".jpeg",
    ".jpg",
    ".json",
    ".md",
    ".mp3",
    ".mp4",
    ".pdf",
    ".png",
    ".txt",
    ".webm",
    ".webp",
    ".zip",
  ],
  expiration_options: ["10m", "1h", "24h", "7d"],
};

const STEPS = [
  {
    number: "01",
    title: "Upload your file",
    description: "Drag and drop one or multiple files up to the size limit, with optional password protection.",
    icon: UploadCloud,
  },
  {
    number: "02",
    title: "Generate a unique link",
    description: "DropLink validates the file server-side and creates an unpredictable, private sharing URL.",
    icon: Link2,
  },
  {
    number: "03",
    title: "Share the link or QR code",
    description: "Copy the link, scan the instant QR code, or send via your device's native share sheet.",
    icon: QrCode,
  },
  {
    number: "04",
    title: "Download from any device",
    description: "Recipients preview supported files safely or download directly from any browser or phone.",
    icon: Download,
  },
];

const FEATURES = [
  {
    title: "Instant file sharing",
    description: "Upload files in seconds with real-time progress tracking and zero setup friction.",
    icon: Zap,
  },
  {
    title: "Secure sharing links",
    description: "High-entropy random share IDs prevent guessing, while internal storage keys stay hidden.",
    icon: ShieldCheck,
  },
  {
    title: "QR code sharing",
    description: "Every uploaded file gets a scannable, downloadable PNG QR code for instant mobile transfer.",
    icon: QrCode,
  },
  {
    title: "Password protection",
    description: "Lock sensitive shares with a password hashed via Argon2id and protected by rate limiting.",
    icon: Lock,
  },
  {
    title: "Automatic expiration",
    description: "Choose 10 minutes, 1 hour, 24 hours, or 7 days. Expired files are blocked and purged automatically.",
    icon: Clock,
  },
  {
    title: "No mandatory registration",
    description: "Start sharing immediately without creating an account, while still managing your session uploads.",
    icon: UserCheck,
  },
];

export function HomePage() {
  const [config, setConfig] = useState<AppConfig>(DEFAULT_CONFIG);

  useEffect(() => {
    fetchAppConfig()
      .then((data) => setConfig(data))
      .catch(() => {
        // Keep defaults if config endpoint is temporarily unreachable
      });
  }, []);

  return (
    <div>
      {/* Hero Section */}
      <section className="relative overflow-hidden pt-12 pb-20 sm:pt-16 sm:pb-24">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 -top-40 -z-10 flex justify-center overflow-hidden blur-3xl"
        >
          <div className="h-80 w-[44rem] rounded-full bg-gradient-to-tr from-indigo-500/20 via-violet-500/15 to-sky-400/20 dark:from-indigo-500/15 dark:via-violet-500/10 dark:to-sky-400/15" />
        </div>

        <div className="mx-auto max-w-6xl px-4 sm:px-6">
          <div className="mx-auto max-w-2xl text-center">
            <div className="mb-4 inline-flex items-center gap-1.5 rounded-full border border-indigo-200/80 bg-indigo-50/80 px-3 py-1 text-xs font-semibold text-indigo-700 dark:border-indigo-500/30 dark:bg-indigo-500/10 dark:text-indigo-300">
              <Sparkles className="h-3.5 w-3.5" />
              Fast, ephemeral &amp; privacy-first file transfer
            </div>

            <h1 className="text-4xl font-extrabold tracking-tight text-slate-900 sm:text-5xl dark:text-white">
              Share Files.{" "}
              <span className="bg-gradient-to-r from-indigo-600 via-violet-600 to-sky-500 bg-clip-text text-transparent">
                Instantly. Anywhere.
              </span>
            </h1>

            <p className="mt-4 text-base leading-relaxed text-slate-600 sm:text-lg dark:text-slate-300">
              Upload your files and share them securely with anyone using a simple link.
            </p>
          </div>

          <div className="mt-10">
            <UploadZone config={config} />
          </div>
        </div>
      </section>

      {/* How It Works */}
      <section className="border-t border-slate-200/80 bg-white/70 py-16 sm:py-20 dark:border-slate-800/80 dark:bg-slate-900/40">
        <div className="mx-auto max-w-6xl px-4 sm:px-6">
          <div className="mx-auto max-w-xl text-center">
            <h2 className="text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl dark:text-white">
              How It Works
            </h2>
            <p className="mt-2 text-sm text-slate-600 sm:text-base dark:text-slate-400">
              From your device to anyone else&apos;s screen in four effortless steps.
            </p>
          </div>

          <div className="mt-10 grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-4">
            {STEPS.map((step) => {
              const Icon = step.icon;
              return (
                <div
                  key={step.number}
                  className="relative rounded-2xl border border-slate-200/90 bg-white p-6 shadow-xs transition hover:-translate-y-0.5 hover:shadow-md dark:border-slate-800 dark:bg-slate-900"
                >
                  <div className="mb-4 flex items-center justify-between">
                    <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-indigo-50 text-indigo-600 dark:bg-indigo-500/15 dark:text-indigo-400">
                      <Icon className="h-5 w-5" />
                    </div>
                    <span className="font-mono text-xs font-bold text-slate-300 dark:text-slate-700">
                      {step.number}
                    </span>
                  </div>
                  <h3 className="text-base font-semibold text-slate-900 dark:text-white">
                    {step.title}
                  </h3>
                  <p className="mt-1.5 text-sm leading-relaxed text-slate-600 dark:text-slate-400">
                    {step.description}
                  </p>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* Features */}
      <section className="border-t border-slate-200/80 py-16 sm:py-20 dark:border-slate-800/80">
        <div className="mx-auto max-w-6xl px-4 sm:px-6">
          <div className="mx-auto max-w-xl text-center">
            <h2 className="text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl dark:text-white">
              Built for speed, simplicity, and security
            </h2>
            <p className="mt-2 text-sm text-slate-600 sm:text-base dark:text-slate-400">
              Everything you need for frictionless file delivery without sacrificing safety.
            </p>
          </div>

          <div className="mt-10 grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {FEATURES.map((feature) => {
              const Icon = feature.icon;
              return (
                <div
                  key={feature.title}
                  className="rounded-2xl border border-slate-200/90 bg-white p-6 shadow-xs transition hover:border-indigo-200 hover:shadow-md dark:border-slate-800 dark:bg-slate-900 dark:hover:border-indigo-500/30"
                >
                  <div className="mb-3.5 flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-indigo-500/10 to-sky-500/10 text-indigo-600 dark:text-indigo-400">
                    <Icon className="h-5 w-5" />
                  </div>
                  <h3 className="text-base font-semibold text-slate-900 dark:text-white">
                    {feature.title}
                  </h3>
                  <p className="mt-1.5 text-sm leading-relaxed text-slate-600 dark:text-slate-400">
                    {feature.description}
                  </p>
                </div>
              );
            })}
          </div>
        </div>
      </section>
    </div>
  );
}
