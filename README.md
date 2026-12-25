# SeedVault

Community-verified open-source and public-domain BitTorrent directory built with **React**, **TypeScript**, **Vite**, **Tailwind CSS v4**, and an **Azure Functions v4 (`api/`)** serverless backend designed for **\$0.00 Azure for Students credit burn**.

- **Live Preview (GitHub Pages — static + `localStorage`):** https://ariful-islam010.github.io/seedvault/
- **Repository:** https://github.com/Ariful-Islam010/seedvault

## Architecture

- **Frontend (`src/`):** Responsive dark/light tracker UI, live search (`/` shortcut), category & status filtering, desktop scrollable data table, mobile stacked cards, accessible Swarm Health detail drawer, Requests board, and Upload form.
- **Backend (`api/`):** Azure Functions v4 (Node.js 20 / TypeScript) HTTP API serving `/api/*`:
  - `GET /api/health` — Returns backend status and active storage engine (`postgres` | `file` | `memory`).
  - `GET /api/torrents` & `POST /api/torrents` — List and publish torrent entries.
  - `GET /api/torrents/{id}` — Fetch single torrent with comments.
  - `POST /api/torrents/{id}/comments` — Post a comment to a torrent.
  - `GET /api/requests` & `POST /api/requests` — List and submit community requests.
  - `POST /api/requests/{id}/vote` — Upvote or remove an upvote (`{ "delta": 1 | -1 }`).
- **Pluggable Storage (`api/src/store.ts`):**
  - If `DATABASE_URL` is set → **PostgreSQL** (auto-creates `sv_torrents`, `sv_comments`, `sv_requests` tables and seeds data on first request).
  - If `DATABASE_URL` is unset (local dev) → **Local JSON file** (`api/.data/db.json`).
  - If filesystem is read-only (Azure serverless without DB yet) → **In-memory** seeded catalog so `/api/*` works out-of-the-box with zero errors.
- **Graceful Fallback:** On GitHub Pages (static hosting without `/api/*`), the frontend automatically falls back to browser `localStorage`, keeping uploads, comments, and upvotes persistent across reloads.

## Local Full-Stack Development

```bash
# Terminal 1: Start the API backend on http://127.0.0.1:7071
cd api
npm install
npm run dev

# Terminal 2: Start Vite dev server (proxies /api -> localhost:7071)
cd ..
npm install
npm run dev
```

## Deploy on Azure for Students (\$0 Credit Burn)

Both the frontend and `api/` Azure Functions backend run inside **Azure Static Web Apps Free (`F0`)** — **\$0.00/month forever** with **zero student credit consumption**:

1. Open [Azure Portal](https://portal.azure.com) → **Create a resource** → **Static Web App**.
2. Select your **Azure for Students** subscription and choose **Hosting plan: Free (F0)** — *never choose Standard*.
3. Under **Deployment details**, select **GitHub** and pick:
   - Repository: `Ariful-Islam010/seedvault`
   - Branch: `main`
   - Build Presets: **React** (or Custom)
   - App location: `/`
   - Api location: `api`
   - Output location: `dist`
4. Click **Review + create** → **Create**.
   - If you already created the app manually, copy its **Deployment Token** and save it in GitHub → **Settings → Secrets and variables → Actions** as `AZURE_STATIC_WEB_APPS_API_TOKEN`, then run **Azure Static Web Apps CI/CD** from the Actions tab.

### Optional: Permanent PostgreSQL Database (\$0 / Free Forever)

To keep uploads, comments, and votes permanently across all users and serverless restarts without spending Azure credits:

1. Create a free PostgreSQL database on [Neon](https://neon.tech) or [Supabase](https://supabase.com) (both offer \$0 free tiers with no credit card).
2. Copy the PostgreSQL connection string (`postgresql://...`).
3. In your Azure Static Web App → **Settings → Environment variables**, add:
   - Name: `DATABASE_URL`
   - Value: your `postgresql://...` connection string
4. Click **Apply**. The backend automatically creates tables, seeds the 28 legal entries, and switches the sidebar indicator to **`API · Postgres · Online`**.
