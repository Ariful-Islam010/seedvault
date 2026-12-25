# SeedVault

Community-verified open-source and public-domain BitTorrent directory built with **React**, **TypeScript**, **Vite**, and **Tailwind CSS v4**.

- **Live Preview (GitHub Pages):** https://ariful-islam010.github.io/seedvault/
- **Repository:** https://github.com/Ariful-Islam010/seedvault

## Highlights

- **High-density tracker UI:** Graphite dark/light neutral ramp, burnt-orange accent, tabular `IBM Plex Mono` metrics, hairline borders, and zero visual clutter.
- **Responsive navigation across every screen size:** Fixed 248px sidebar on desktop (`lg+`), off-canvas accessible drawer on tablet/mobile, sticky search header with `/` keyboard shortcut, and safe-area-aware mobile bottom navigation bar.
- **Adaptive torrent directory:** Scrollable data table with keyboard focus states on desktop (`md+`), stacked touch-friendly cards on mobile (`< md`), live search, category/status filtering, sorting, and pagination.
- **Swarm Health Visualizer & detail drawer:** Accessible slide-over dialog with Escape & Tab focus trapping, seeder/leecher ratio bar, 12-hour SVG peer activity chart, copyable SHA-1 infohash, magnet URI copy, `.torrent.txt` metadata descriptor download, trackers list, and interactive comments.
- **Community views:** Upvotable torrent Requests board and mobile-first Upload form with inline validation (stored in browser state).
- **100% legal catalog:** Sample entries represent official Linux ISOs, Blender open movies, open-source software, Wikipedia/OSM/NASA datasets, Creative Commons audio, and Project Gutenberg / MIT OCW archives.

## Local Development

```bash
npm install
npm run dev
npm run build
```

## CI/CD Deployment

### 1. GitHub Pages (active automatically)
Every push to `main` triggers [`.github/workflows/deploy-pages.yml`](.github/workflows/deploy-pages.yml), building with `VITE_BASE_PATH=/seedvault/` and publishing to GitHub Pages.

### 2. Azure Static Web Apps (Free Tier)
This repository is pre-configured with [`.github/workflows/azure-static-web-apps.yml`](.github/workflows/azure-static-web-apps.yml) and [`public/staticwebapp.config.json`](public/staticwebapp.config.json).

To connect your free Azure Static Web Apps site in 3 steps:

1. Open the [Azure Portal](https://portal.azure.com) → **Create a resource** → **Static Web App** → select **Free** hosting plan.
2. Under **Deployment details**, choose **GitHub**, sign in, and select `Ariful-Islam010/seedvault` (branch `main`, App location `/`, Output location `dist`).
   - *Or* create the Static Web App manually, copy its **Deployment Token**, and add it as a GitHub repository secret named `AZURE_STATIC_WEB_APPS_API_TOKEN` under **Settings → Secrets and variables → Actions**.
3. Push any commit to `main` (or run the **Azure Static Web Apps CI/CD** workflow manually from the **Actions** tab) to publish your live `*.azurestaticapps.net` URL.
