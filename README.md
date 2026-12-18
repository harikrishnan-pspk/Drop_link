# DropLink — Instant File Sharing

**Tagline:** *Share Files. Instantly. Anywhere.*

DropLink is a full-stack file-sharing web application built with **React + TypeScript + Vite + Tailwind CSS** on the frontend, **FastAPI + SQLAlchemy + Alembic + PostgreSQL** on the backend, and **Cloudflare R2 / AWS S3-compatible object storage** for durable file storage.

---

## Core Features

- **Drag & Drop + Multi-File Upload:** Real byte-level upload progress, per-file success/failure states, supported format guidance, and size limits enforced both client- and server-side.
- **Server-Side File Validation:** Validates file size, extension allowlist (`.pdf`, `.doc`, `.docx`, `.txt`, `.md`, `.csv`, `.json`, `.jpg`, `.jpeg`, `.png`, `.gif`, `.webp`, `.zip`, `.mp4`, `.mp3`, `.webm`), and actual binary/text content signatures instead of trusting browser-provided MIME headers.
- **Unique Sharing Links & QR Codes:** Generates unpredictable high-entropy `share_id`s, renders crisp downloadable PNG QR codes (`GET /api/files/{share_id}/qr`), and supports Clipboard copy and the Web Share API.
- **Expiration Enforcement & Scheduled Cleanup:** Supports `10m`, `1h`, `24h`, `7d`, and optional `never` (gated by `ALLOW_NEVER_EXPIRES`). Expired links return `410 Gone` and are purged from object storage and PostgreSQL via background task and standalone CLI (`python -m app.cleanup`).
- **Optional Password Protection:** Hashes passwords with **Argon2id**, issues short-lived HMAC-signed access tokens scoped to the unlocked `share_id`, enforces strict per-IP rate limiting on verification attempts, and returns generic `401` errors on mismatch.
- **My Shares (Browser Session) & Ownership Deletion:** Tracks uploads created in the current browser session via an opaque `X-Session-Token` (stored hashed in PostgreSQL), displays live download counts and timestamps without storing visitor IP addresses, and protects `DELETE /api/files/{share_id}` with a one-time SHA-256-hashed `X-Deletion-Token`.
- **Safe File Previews:** Supports inline previews for raster images (`jpeg`, `png`, `gif`, `webp`), PDFs, and UTF-8 plain text/markdown/CSV/JSON with `X-Content-Type-Options: nosniff` and non-executable rendering.
- **Light & Dark Mode:** Responsive SaaS UI with persistent light/dark theme toggle.

---

## Project Structure

```text
drop link/
├── backend/
│   ├── alembic/                  # Database migrations
│   ├── alembic.ini
│   ├── app/
│   │   ├── cleanup.py            # Expired file cleanup worker & CLI
│   │   ├── config.py             # Pydantic settings & production checks
│   │   ├── database.py           # SQLAlchemy engine & session setup
│   │   ├── main.py               # FastAPI app, CORS, security headers, lifespan
│   │   ├── models.py             # SharedFile & DownloadEvent ORM models
│   │   ├── routers/
│   │   │   ├── files.py          # Upload, metadata, verify, download, preview, QR, delete
│   │   │   └── session.py        # Current session shares & download stats
│   │   ├── schemas.py            # Pydantic request/response schemas
│   │   └── services/
│   │       ├── file_validator.py # Filename sanitization & magic-byte validation
│   │       ├── qr_service.py     # PNG QR code generator
│   │       ├── rate_limiter.py   # Sliding-window rate limiter
│   │       ├── security.py       # Argon2id, SHA-256 token hashing, HMAC tokens
│   │       └── storage.py        # S3/R2 storage backend + local dev backend
│   ├── tests/
│   │   ├── conftest.py
│   │   └── test_api.py           # Automated integration & unit tests
│   ├── .env.example
│   └── requirements.txt
├── frontend/
│   ├── src/
│   │   ├── components/           # Navbar, Footer, UploadZone, FilePreview, QRModal, Toast
│   │   ├── lib/                  # API client, formatting, session tokens, theme
│   │   ├── pages/                # HomePage, SharePage, MySharesPage, AboutPage
│   │   └── types/                # TypeScript API types
│   ├── .env.example
│   ├── package.json
│   ├── vercel.json
│   └── vite.config.ts
└── render.yaml                   # Render blueprint (API + Cron + PostgreSQL)
```

---

## API Endpoints & Documentation

Once the backend is running, interactive Swagger/OpenAPI docs are available at:
- **Swagger UI:** `http://localhost:8000/docs`
- **ReDoc:** `http://localhost:8000/redoc`

| Method | Endpoint | Purpose |
| :--- | :--- | :--- |
| `GET` | `/api/health` | Health check |
| `GET` | `/api/config` | Public upload limits, supported extensions, expiration policy |
| `POST` | `/api/files/upload` | Upload one or more files with optional expiration & password |
| `GET` | `/api/files/{share_id}` | Fetch public share metadata (and unlock status) |
| `POST` | `/api/files/{share_id}/verify-password` | Verify share password and receive short-lived access token |
| `GET` | `/api/files/{share_id}/download` | Record download stats and return presigned S3/R2 URL |
| `GET` | `/api/files/{share_id}/preview` | Safely stream previewable image, PDF, or text files |
| `GET` | `/api/files/{share_id}/qr` | Generate PNG QR code for the sharing link |
| `DELETE` | `/api/files/{share_id}` | Delete file permanently (requires `X-Deletion-Token`) |
| `GET` | `/api/session/shares` | List current browser session shares & download stats (`X-Session-Token`) |

---

## Local Development Setup

### Prerequisites
- Python 3.12+
- Node.js 20+ and npm
- PostgreSQL 15+ (for production-parity local DB; SQLite can be used for quick local experiments)
- Optional: Cloudflare R2 or AWS S3 bucket credentials (local dev mode can use `STORAGE_BACKEND=local`)

### 1. Backend Setup

```bash
cd backend
python -m venv .venv

# Windows PowerShell:
.\.venv\Scripts\Activate.ps1
# macOS / Linux:
# source .venv/bin/activate

pip install -r requirements.txt
cp .env.example .env
```

Edit `backend/.env` for local development. For quick local testing without PostgreSQL/R2:
```env
APP_ENV=development
DATABASE_URL=sqlite:///./droplink_dev.db
STORAGE_BACKEND=local
SECRET_KEY=replace-with-a-local-random-secret-at-least-32-chars
```
Or with local PostgreSQL:
```env
DATABASE_URL=postgresql+psycopg://postgres:postgres@localhost:5432/droplink
```

Run database migrations:
```bash
alembic upgrade head
```

Start the FastAPI server:
```bash
uvicorn app.main:app --reload --port 8000
```

### 2. Frontend Setup

```bash
cd frontend
npm install
cp .env.example .env
npm run dev
```

Open `http://localhost:5173`. Vite automatically proxies `/api/*` requests to `http://127.0.0.1:8000`.

### 3. Running Tests

```bash
cd backend
pytest -v
```

---

## Production Deployment Guide

### 1. Object Storage (Cloudflare R2 or AWS S3)
1. Create a private bucket (e.g., `droplink-files`). Keep public bucket access **disabled**; DropLink serves downloads through short-lived presigned URLs.
2. Create an API token / IAM access key with `s3:PutObject`, `s3:GetObject`, and `s3:DeleteObject` permissions scoped to that bucket.
3. For Cloudflare R2, your `S3_ENDPOINT_URL` is `https://<ACCOUNT_ID>.r2.cloudflarestorage.com` and `S3_REGION=auto`.

### 2. Database & Backend (Render)
1. Connect your repository to Render (or use `render.yaml` as a Render Blueprint).
2. Provision a managed PostgreSQL instance (`droplink-db`).
3. Configure environment variables on `droplink-api` (and `droplink-expired-cleanup` cron job):
   - `APP_ENV=production`
   - `STORAGE_BACKEND=s3`
   - `DATABASE_URL=<Render PostgreSQL connection string>` (note: if Render provides `postgres://`, replace prefix with `postgresql+psycopg://` if needed by your SQLAlchemy driver)
   - `SECRET_KEY=<strong random 64-char hex string>`
   - `FRONTEND_BASE_URL=https://your-app.vercel.app`
   - `CORS_ORIGINS=https://your-app.vercel.app`
   - `S3_ENDPOINT_URL`, `S3_REGION`, `S3_BUCKET_NAME`, `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY`
4. Render runs `alembic upgrade head` on pre-deploy and starts `uvicorn app.main:app --host 0.0.0.0 --port $PORT`.

### 3. Frontend (Vercel)
1. Import the `frontend` directory as the Root Directory in Vercel.
2. Framework Preset: **Vite** (`npm run build`, output directory `dist`).
3. Add environment variable:
   - `VITE_API_BASE_URL=https://your-render-backend.onrender.com`
4. `frontend/vercel.json` handles SPA rewrites for `/share/:id`, `/my-shares`, and `/about`.

---

## Security & Privacy Notes

- **No Malware Scanning in MVP:** DropLink validates file size, extension allowlists, and actual file signatures/contents on the server, sanitizes filenames, and forces `Content-Disposition: attachment` and `X-Content-Type-Options: nosniff`. However, this initial MVP does **not** integrate an antivirus/malware scanner, so files are never described as malware-free.
- **Privacy-First Download Metrics:** Only aggregate `download_count` and timestamps (`DownloadEvent`) are recorded; visitor IP addresses and browser fingerprints are not persisted.
- **Production Guards:** The backend refuses to start in `APP_ENV=production` if `STORAGE_BACKEND` is not `s3`, if `DATABASE_URL` uses SQLite, or if `SECRET_KEY` uses a placeholder value.
