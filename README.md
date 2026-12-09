# ClarityScan

**Continuous quality monitoring for university guidance.**

ClarityScan monitors registered public guidance pages and surfaces possible broken links, stale references, contact inconsistencies, language gaps and conflicting instructions. Every finding is presented with inspectable evidence and requires human verification.

The working prototype is live at [clarityscan.sajjadrahat.com](https://clarityscan.sajjadrahat.com). It synchronizes the public Metropolia Student Guidance sitemap and currently monitors more than 600 pages. It does not contain seeded or demonstration findings.

![ClarityScan home](screenshots/clarityscan-home.png)

![Metropolia monitoring dashboard](screenshots/clarityscan-dashboard.png)

![Registered Metropolia sources](screenshots/clarityscan-sources.png)

## What works

- University-first entry screen with Metropolia as the active workspace
- Manual full-sitemap scans and an automatic scan every six hours
- Cloudflare Queue processing with bounded concurrency, retries and a dead-letter queue
- `robots.txt` checks and a descriptive scanner user agent
- D1 storage for sources, snapshots, runs, findings and review state
- Bounded HTTP, link, explicit current-year and contact checks
- Workers AI comparison only for changed Finnish/English RPL pages
- Exact-quote validation before any AI-assisted finding is stored
- Live overview, findings, sources, history and evidence review views

ClarityScan is an independent prototype. It is not affiliated with or endorsed by Metropolia, and it never edits university guidance.

## Architecture

```mermaid
flowchart LR
    S[Metropolia sitemap] --> Q[Cloudflare Queue]
    Q --> C[Deterministic crawler and checks]
    C --> H{Content changed?}
    H -- No --> D[(Cloudflare D1)]
    H -- Selected page pair --> A[Workers AI evidence comparison]
    A --> V[Exact-quote validation]
    V --> D
    D --> U[Public review workspace]
```

- Cloudflare Python Worker and static Assets
- Cloudflare D1 database for scan state, source metadata, snapshots and findings
- Cloudflare Queues for one idempotent job per sitemap page
- Cloudflare Workers AI using `@cf/meta/llama-3.3-70b-instruct-fp8-fast`
- Cron Trigger: `0 */6 * * *`
- Flask shell for local UI preview and automated tests

The LLM is not the crawler. Deterministic code fetches, hashes and checks all pages. The model runs only on selected changed page pairs and its exact quotations are verified before a finding can be saved. Fine-tuning is intentionally deferred until human review decisions produce a meaningful labelled dataset.

New universities are added as independent sitemap/source connectors instead of widening an unrestricted crawler.

## Run locally

```bash
python3 -m venv .venv
. .venv/bin/activate
pip install -e '.[dev]'
flask --app src.worker run --port 8080
```

Open <http://127.0.0.1:8080>.

## Test

```bash
pytest -q
node --check public/assets/app.js
```

The same checks run automatically in GitHub Actions. The release-quality benchmark and expansion gates are documented in [the evaluation plan](EVALUATION.md); planned work is tracked in [the roadmap](ROADMAP.md).

## Deploy to Cloudflare

The app is a Flask application packaged for Cloudflare Python Workers with static Assets, D1 and Workers AI bindings.

```bash
uv sync --group dev
uv run pywrangler deploy
```

Apply the migrations before the first deployment:

```bash
npx wrangler d1 migrations apply clarityscan-production --remote
```
