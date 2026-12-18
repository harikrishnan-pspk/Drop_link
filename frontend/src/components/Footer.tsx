import { ShieldCheck } from "lucide-react";
import { Link } from "react-router-dom";

export function Footer() {
  return (
    <footer className="border-t border-slate-200/80 bg-white/60 dark:border-slate-800/80 dark:bg-slate-950/60">
      <div className="mx-auto flex max-w-6xl flex-col items-center justify-between gap-4 px-4 py-8 text-sm text-slate-500 sm:flex-row sm:px-6 dark:text-slate-400">
        <div className="flex items-center gap-2">
          <ShieldCheck className="h-4 w-4 text-indigo-500" />
          <span>DropLink — Share Files. Instantly. Anywhere.</span>
        </div>
        <div className="flex items-center gap-6">
          <Link to="/" className="transition hover:text-slate-900 dark:hover:text-white">
            Upload
          </Link>
          <Link to="/my-shares" className="transition hover:text-slate-900 dark:hover:text-white">
            My Shares
          </Link>
          <Link to="/about" className="transition hover:text-slate-900 dark:hover:text-white">
            Security &amp; About
          </Link>
        </div>
      </div>
    </footer>
  );
}
