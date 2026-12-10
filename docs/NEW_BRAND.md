# Running the app under a new brand

The same code runs GrowJin and any new brand. A new brand is its own deployment with its own
settings, database and domain, so its users, leads and emails never mix with GrowJin's. Fixes
pushed to the code reach both.

## 1. Brand settings (Vercel → Settings → Environment Variables)

| Variable | What it changes | Example |
|---|---|---|
| `NEXT_PUBLIC_BRAND_NAME` | Every place the app names itself: sidebar, page titles, emails, AI prompts, MCP | `Nimbus` |
| `NEXT_PUBLIC_BRAND_DOMAIN` | Links in emails, the MCP address (`app.<domain>/api/mcp`) | `nimbus.app` |
| `NEXT_PUBLIC_BRAND_LOGO` | Logo in the sidebar, favicon | `/nimbus-logo.svg` (put the file in `web/public/`) |
| `NEXT_PUBLIC_BRAND_TAGLINE` | Page description, install prompt | `Grow without the guesswork` |
| `NEXT_PUBLIC_BRAND_COLOR` | The "next step" green (dark mode) | `#7c3aed` |
| `NEXT_PUBLIC_BRAND_COLOR_LIGHT` | Same in light mode (defaults to the one above) | `#6d28d9` |
| `NEXT_PUBLIC_APP_URL` | Already used: the app's own address | `https://app.nimbus.app` |

Anything left unset stays GrowJin's. These are read at build time, so redeploy after a change.

## 2. Features, one at a time

`NEXT_PUBLIC_FEATURES` is a comma list. Unset means every feature (how GrowJin runs today).

```
NEXT_PUBLIC_FEATURES=growth-path,lead-finder
```

Ids: `growth-path`, `today`, `ask`, `lead-finder`, `engagement`, `lead-agent`, `search-agent`,
`email-outreach`, `search-ai`, `social`, `meta-ads`, `reminders`, `analytics`.

A feature that's off is hidden from the sidebar and Tools page for everyone (early access
included), and its pages redirect home. Settings, Tools, pricing, onboarding and admin are always
on. To launch the next feature, add its id and redeploy. Features in `lib/features.ts`
`COMING_SOON_ROUTES` still need early access even when listed.

Not covered yet: API routes of an off feature still answer (nothing in the UI calls them), and
Today or emails may still mention an off tool.

## 3. The rest of a separate deployment

- New Supabase project: run every `web/drizzle/*.sql` in its SQL editor, set Google login (see
  `GOOGLE_LOGIN_SETUP.md`) with the new domain's callback.
- New Google OAuth consent screen named after the brand (Gmail, Search Console, GA4), Stripe
  products, Resend sender domain, PostHog project.
- Shared or separate API keys (DataForSEO, Hunter, Apify, Anthropic): either works; separate keys
  keep costs apart.
- Not branded by settings: `web/public/icons/*.png` (install icons), the internal keys such as
  `growjin_mcp_connected` (never shown), and `md_files/` / `design-previews/`.
