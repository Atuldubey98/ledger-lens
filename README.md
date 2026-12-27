# LedgerLens — Conversational Banking Data Analyst

LedgerLens is a full-stack TypeScript web application that converts natural-language banking questions into validated, data-backed answers with text summaries, KPI cards, sortable tables, and interactive Recharts visualizations.

Instead of executing unrestricted LLM-generated SQL, LedgerLens runs every question through a deterministic **4-step safe-query pipeline** backed by Zod validation, a hardcoded schema allowlist, parameterized query compilation, and a read-only SQLite connection.

## Architecture & Safe Query Pipeline

```mermaid
flowchart LR
  U["User Question"] --> A["Express API (Zod + Rate Limit + Helmet)"]
  A --> P0["Prompt Safety Check"]
  P0 --> L["LLMProvider Adapter (Structured JSON)"]
  L --> V["Zod + Allowlist Validator"]
  V --> S["Parameterized SQL Builder"]
  S --> D["SQLite Read-Only Connection"]
  D --> N["Chart Normalizer / 2D Pivot"]
  N --> R["Summary + KPIs + Recharts + Table"]
```

### 1. Structured JSON Query Plan (`server/llm/`)
- Defines a provider-agnostic `LLMProvider` interface (`mock`, `groq`, `gemini`, `openrouter`, `openai`).
- Uses **Axios** exclusively for all HTTP requests and enforces **single-turn structured JSON output** (`response_format: { type: 'json_object' }` for OpenAI-compatible providers; `responseMimeType: 'application/json'` for Gemini with the API key sent via the `x-goog-api-key` header, never in the URL).
- No `tools` array or multi-turn tool-calling loops are used.
- Automatically falls back to the deterministic `mock` provider when `LLM_PROVIDER=mock` or when `LLM_API_KEY` is empty.

### 2. Zod + Allowlist Validation (`server/pipeline/allowlist.ts`, `validator.ts`)
- Validates the query plan strictly against Zod schemas and hardcoded allowlists:
  - **Tables:** `branches`, `customers`, `onboarding_applications`, `transactions`
  - **Columns:** explicit per-table column catalog with semantic types (`id`, `string`, `number`, `date`, `enum`)
  - **Joins:** explicit directed join graph (`LEFT` / `INNER` only)
  - **Aggregations:** `COUNT`, `SUM`, `AVG`, `MIN`, `MAX`, plus banking-specific `REJECTION_RATE` and `APPROVAL_RATE` (restricted to `onboarding_applications.status`)
  - **Date buckets:** `month` (`strftime('%Y-%m', col)` restricted to date columns)
  - **Operators:** `=`, `!=`, `>`, `<`, `>=`, `<=`, `IN`
  - **Limits:** integer clamped to `1..100`
- Rejects disallowed identifiers, unjoined table references, invalid enum values, invalid `ORDER BY` aliases, DDL/DML keywords, SQL comments, and prompt-override patterns.

### 3. Parameterized Read-Only SQL Builder (`server/pipeline/sqlBuilder.ts`)
- Compiles the validated plan into a single read-only `SELECT` query in pure TypeScript using canonical identifiers from the allowlist.
- Binds **every** filter value (including `IN` list members) and `LIMIT` as `?` parameters.
- Executes exclusively against a read-only `better-sqlite3` connection (`{ readonly: true, fileMustExist: true }`).

### 4. Chart Normalizer & Pivot (`server/pipeline/chartNormalizer.ts`, `summaryGenerator.ts`)
- Reshapes SQLite rows into Recharts-ready `chartData` and `chartConfig` (`xKey`, `yKeys`, `nameKey`, `valueKey`, `seriesLabels`, `valueFormat`).
- Automatically pivots 2D `groupBy` results (e.g., `month` + `segment`) into multi-series objects with zero-filled missing buckets.
- Generates factual KPI cards and summary prose strictly from the returned database rows.

## Switching LLM Providers

Copy `.env.example` to `.env` and update the provider variables:

```env
LLM_PROVIDER=mock
LLM_API_KEY=
LLM_MODEL=
PORT=3001
HOST=127.0.0.1
CORS_ORIGIN=http://localhost:5173,http://127.0.0.1:5173
DB_PATH=./data/banking.db
```

| `LLM_PROVIDER` | Endpoint | Default `LLM_MODEL` | Auth Header |
| --- | --- | --- | --- |
| `mock` | Local deterministic matcher | n/a | None |
| `groq` | `https://api.groq.com/openai/v1/chat/completions` | `llama-3.3-70b-versatile` | `Authorization: Bearer` |
| `gemini` | `https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent` | `gemini-2.0-flash` | `x-goog-api-key` |
| `openrouter` | `https://openrouter.ai/api/v1/chat/completions` | `openrouter/free` | `Authorization: Bearer` |
| `openai` | `https://api.openai.com/v1/chat/completions` | `gpt-4o-mini` | `Authorization: Bearer` |

Leaving `LLM_API_KEY` blank safely activates the `mock` provider so the application runs offline with zero external credentials. With `LLM_PROVIDER=openrouter` and `LLM_MODEL=openrouter/free`, OpenRouter automatically routes requests only to zero-cost models that support structured output.

## Database Schema & Seed Data

`server/db/schema.sql` defines four normalized relational tables with `CHECK` constraints, foreign keys, and indexes:
- `branches` (`id`, `name`, `region`, `city`)
- `customers` (`id`, `name`, `segment`, `branch_id`, `joined_at`)
- `onboarding_applications` (`id`, `customer_id`, `branch_id`, `segment`, `status`, `submitted_at`)
- `transactions` (`id`, `customer_id`, `branch_id`, `amount`, `type`, `category`, `created_at`)

`server/db/seed.ts` uses a fixed deterministic PRNG (`20261226`) to populate:
- **8 branches** across North, South, East, and West regions with distinct rejection-rate profiles
- **120 customers** (66 Retail, 36 SME, 18 Corporate)
- **526 onboarding applications** spanning `2026-07` through `2026-12`
- **1,608 transactions** spanning all segments and payment categories

## Setup & Run Instructions

```bash
npm install
npm run seed
npm test
npm run dev
```

Additional commands:
- `npm run typecheck` — strict TypeScript check for both `tsconfig.server.json` and `tsconfig.client.json`
- `npm run build` — compiles the Express API (`dist/server/`) and Vite frontend (`dist/client/`)
- `npm start` — serves the compiled API and built frontend from `http://127.0.0.1:3001`

## API Reference

All endpoints are versioned under `/api/v1`:

- `GET /api/v1/health` — service status, API version, and active LLM provider
- `GET /api/v1/suggestions` — curated sample banking questions
- `POST /api/v1/query` — body `{ "question": "...", "previousPlan"?: { ... } }` (`question` max 500 chars; optional `previousPlan` is re-validated against the allowlist for safe single-call follow-up refinements like *"Show top 3 instead"*, *"Make it a bar chart"*, or *"Filter to North region"*, and cleared automatically on **New Chat**)
  - Returns structured JSON: `status`, `summary`, `visualizationType`, `kpis`, `columns`, `rows`, `chartData`, `chartConfig`, `executedQueryMeta`, `queryPlan` (plus `suggestions` and `rejectionReason` when rejected)

## Completed Functionality & Assumptions

- **Zero-setup SQLite persistence** with deterministic re-seeding (`npm run seed`).
- **4 core showcase queries** plus additional banking questions (monthly volume by type, transactions by category, pending applications by branch, onboarding by status, customers by branch/region, average transaction by segment, portfolio KPI overview).
- **Responsive `100dvh` chat UI** working cleanly across mobile (`390x844`), tablet, and desktop (`1280x800`) viewports with `overflow-x-auto` tables and `ResponsiveContainer` charts.
- **New Chat / Clear Chat** button that resets message history, clears error banners, and aborts any in-flight request.
- **Copy Controls** on every response: Copy Summary, Copy CSV, Copy TSV, and Copy Chart PNG (SVG → 2x Canvas → Clipboard, with automatic PNG download fallback if clipboard image writing is blocked by browser permissions).
- **Security Controls**: Helmet strict CSP, explicit CORS origin allowlist (no wildcard `*`), `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Permissions-Policy`, `Cache-Control: no-store` on `/api/*`, `express-rate-limit`, Zod request validation (max 500 chars), read-only DB connection, and no leaked stack traces or raw SQL errors.
- **Assumptions**:
  - Single-currency USD reporting for transaction amounts.
  - Authentication is intentionally omitted for local single-user evaluation; see **How to Productionize** below.
  - No comments are kept in source files per assignment code style.

## Known Limitations

- The deterministic `mock` provider uses keyword/intent matching and only covers predefined banking query templates; free-form ad-hoc combinations require configuring a real LLM provider (`groq`, `gemini`, `openrouter`, or `openai`).
- Follow-up refinements pass only the previous **validated** JSON query plan (`previousPlan`) rather than full raw chat transcripts; ambiguous multi-step pronouns across unrelated topics may still require rephrasing.
- Derived ratio metrics are limited to `REJECTION_RATE` and `APPROVAL_RATE` on `onboarding_applications`; arbitrary arithmetic expressions between metrics are disallowed by design.
- Exporting Recharts SVGs to PNG uses browser Canvas APIs; very small mobile browsers or headless contexts may restrict `ClipboardItem` image writes and trigger the PNG download fallback instead.
- SQLite is intended for local/single-node evaluation rather than high-concurrency multi-tenant production workloads.

## How to Productionize

1. **Authentication & RBAC:** Put the API behind OIDC/OAuth2 (short-lived JWTs or `HttpOnly`, `Secure`, `SameSite=Strict` sessions with CSRF protection) and enforce row-level/branch-level authorization inside the SQL builder before queries execute.
2. **PostgreSQL Read Replicas:** Swap the SQLite adapter for PostgreSQL (`pg`) using a dedicated read-only database role (`SELECT` only, no DDL/DML, `statement_timeout` enforced, mTLS enabled) pointing to read replicas.
3. **Caching & Cost Control:** Cache identical validated query plans and normalized results in Redis with short TTLs invalidated on ETL refreshes, and add per-user token/query budgets.
4. **Observability & Audit Logging:** Emit structured JSON logs (correlation ID, hashed user ID, intent, latency, validation rejection code, LLM latency/cost — never raw PII or API keys) with OpenTelemetry traces and alerting on elevated rejection or provider-error rates.
5. **Multi-Turn Memory & Evaluation:** Add a bounded, server-validated conversation state for safe follow-up refinements, plus an automated LLM regression suite verifying plan validity across target prompts and adversarial injection payloads.
6. **Hardened Deployment:** Terminate TLS 1.2+ at an API gateway/WAF, move secrets to a KMS/Secrets Manager, run the server behind strict egress rules allowing only the configured LLM endpoint, and split frontend/backend into immutable container builds.

## Disclosure: AI Tools vs. Personal Engineering Decisions

- **AI Assistance:** Used Antigravity (Google DeepMind) to scaffold project files, generate the deterministic seed data names/lists, accelerate repetitive Recharts/Tailwind component markup, and draft test cases.
- **Engineering Decisions & Review:**
  - Chose a **single-turn structured JSON query plan** compiled in pure TypeScript rather than agentic tool-calling or LLM-written SQL to eliminate SQL injection risk and guarantee auditable execution.
  - Enforced a **two-layer safety boundary** (prompt injection detection + strict Zod/allowlist validation + read-only SQLite connection), verified with unit and rogue-LLM integration tests.
  - Selected **explicit derived banking metrics** (`REJECTION_RATE`, `APPROVAL_RATE`) in the allowlist rather than permitting arbitrary SQL expressions.
  - Designed the **single root `package.json`** workflow with explicit server/client TypeScript configs and `127.0.0.1` binding for clean cross-platform setup and local testing.
  - Built **2D pivot normalization** in TypeScript so multi-series charts render directly in Recharts without fragile SQL pivot hacks.
