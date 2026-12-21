# Signal

One dashboard for MajorForm's research tools. Every run is saved, so anyone on the team can reopen it later.

| Tool | Modes | Ported from |
|---|---|---|
| Google Reviews | Reviews for a keyword + location: themes, pitch angles, quotes | `google-reviews` (Review Scraper) |
| Google Search | SERP map: who ranks, positioning angles, content gaps | `google-reviews` (Search Scraper) |
| TikTok | Landscape (#hashtag, keyword, @account) and Profile deep-dive | `google-reviews` + `tiktok-analysis` |
| Instagram | Landscape (#hashtag, @account) and Profile deep-dive | `google-reviews` + `instagram-analysis` |
| Competitor Ads | Meta brand (ROAST scores), Meta category, Google Ads | `competitor-analysis` (CREEP) |

The UI follows `DESIGN.md` (MajorView design language).

## Deploy on Railway

1. Create a service from this repo. Railway reads `railway.json`.
2. Add a **volume** to the service, mount path `/data`. Signal detects it automatically (Railway sets `RAILWAY_VOLUME_MOUNT_PATH`) and saves runs there, even if `DATA_DIR` is unset or wrong. Without a volume, runs are lost on every deploy and the app shows a warning.
3. Set variables:
   - `ANTHROPIC_API_KEY`
   - `APIFY_TOKEN`
   - optional: `RAPIDAPI_KEY` (TikTok profile fallback for regional accounts), `CLAUDE_MODEL`, `CLAUDE_FAST_MODEL`
4. `GET /api/health` shows which keys are set, where runs are saved, whether that survives a redeploy, and how many runs are saved.

There is no login. The URL is the only protection, so keep it within the team.

## Run locally

```bash
npm install
cp .env.example .env.local   # fill in keys, or set USE_MOCK=true
npm run dev
```

`USE_MOCK=true` runs every tool on demo data with no Apify or Claude calls. It's useful for UI work.

## How it works

- **Runs** (`lib/runner.ts`): every tool registers a job. `POST /api/runs` starts one in the background, and the page polls `GET /api/runs/:id` for progress.
- **Saving** (`lib/store.ts`): each run is one JSON file in `DATA_DIR/runs` (the same approach as ai-visibility-audit). Runs interrupted by a restart are marked failed with a "run it again" message.
- **24h cache**: the same search within 24 hours reopens the saved run instead of paying Apify again. **Run fresh** forces a new scrape.
- **Apify** (`lib/apify.ts`): one client. Timeouts abort the actor (to stop credit burn), keep partial data, and return plain-language errors that say what to retry.
- **Claude** (`lib/claude.ts`): one client using the Anthropic SDK with structured outputs (Zod schemas), so responses are validated rather than regex-parsed. The main analysis uses `claude-opus-5-5`; ROAST-style per-item work and caption translation use `claude-haiku-5-5`. Requests the larger model declines fall back server-side automatically.
- **TikTok / Instagram filters**: every scraped post is saved with flags (local, other market, non-Latin, relevant). Filters in the UI re-filter for free. **Re-analyse** re-runs only the Claude step on the filtered set, with no new scrape.

## Add a tool

1. Write a job in `lib/tools/<tool>.ts` with `registerJob(...)` and import it in `lib/jobs.ts`.
2. Add result types in `lib/types.ts` and an entry in `lib/tools-meta.ts` (this adds it to the sidebar).
3. Add `app/<tool>/page.tsx` + `tool.tsx` using `<ToolPage>` with a form and a result view.
