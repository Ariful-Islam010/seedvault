# SeedVault

100% real, zero-dummy BitTorrent directory built with **React**, **TypeScript**, **Vite**, **Tailwind CSS v4**, **Azure Functions v4 (`api/`)**, and **Azure Cosmos DB Always Free Tier** (`400 RU/s`, `25 GB`, **\$0.00/month forever**).

- **Live Azure Site (Full-Stack + Cosmos DB Free):** https://blue-forest-048babe00.5.azurestaticapps.net
- **GitHub Pages (Static Fallback):** https://ariful-islam010.github.io/seedvault/
- **Repository:** https://github.com/Ariful-Islam010/seedvault

## Real Functionality (Zero Dummy Data)

1. **Upload real `.torrent` files** — Client-side BEP-3 bencode parser previews the exact SHA-1 infohash, file tree, piece size, piece count, and embedded trackers before uploading the actual binary to Cosmos DB.
2. **Create real `.torrent` files in your browser** — Select any local file(s) from phone or PC; Web Crypto SHA-1 hashes pieces directly on your device, outputs a real downloadable `.torrent` file you can seed in qBittorrent/Flud/LibreTorrent, and publishes it to SeedVault.
3. **Add real Magnet URIs** — Supports both 40-char hex and 32-char Base32 `urn:btih:` hashes, extracts trackers, rejects duplicates (`HTTP 409`), and scrapes live trackers automatically.
4. **Real downloads** — `GET /api/torrents/{id}/download` streams genuine `application/x-bittorrent` binaries, while **Open Magnet** launches your installed BitTorrent client directly via `magnet:`. Both update the real download counter in Cosmos DB.
5. **Live tracker scraping** — `POST /api/torrents/{id}/scrape` queries real HTTP/HTTPS (BEP-48) and UDP (BEP-15) trackers for live seeders, leechers, completed snapshots, and latency.
6. **Verified official starter catalog** — Seeded strictly with real official `.torrent` files from Ubuntu, Debian, and Blender Foundation (Internet Archive) fetched via [`scripts/fetch-real-torrents.mjs`](scripts/fetch-real-torrents.mjs).
7. **Owner delete tokens** — Uploading returns a random delete token saved in your browser so you can permanently remove your own uploads (`DELETE /api/torrents/{id}` with `X-Delete-Token`).

## API Endpoints (`/api/*`)

- `GET /api/health`
- `GET /api/torrents`
- `POST /api/torrents` (`torrentBase64` or `magnetUri`)
- `GET /api/torrents/{id}`
- `DELETE /api/torrents/{id}` (requires `X-Delete-Token`)
- `GET /api/torrents/{id}/download` (real `application/x-bittorrent` binary)
- `POST /api/torrents/{id}/magnet-hit`
- `POST /api/torrents/{id}/scrape` (live tracker scrape)
- `POST /api/torrents/{id}/comments`
- `GET /api/requests`, `POST /api/requests`, `POST /api/requests/{id}/vote`

## Local Full-Stack Development

```bash
# Terminal 1: Start API backend on http://127.0.0.1:7071
cd api
npm install
npm run dev

# Terminal 2: Start Vite dev server (proxies /api -> 127.0.0.1:7071)
cd ..
npm install
npm run dev
```

## Azure Always-Free Hosting (\$0.00 Student Credit Burn)

GitHub Actions automatically provisions and deploys:
- **Azure Static Web Apps (`Free F0`)** — frontend (`dist/`) + serverless Azure Functions v4 (`api/`)
- **Azure Cosmos DB (`--enable-free-tier true`, `400 RU/s`, `25 GB`)** — permanent database with zero credit usage
