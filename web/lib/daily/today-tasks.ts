// ── Today's Tasks ─────────────────────────────────────────────────────────────
// Single source for "what should the user do today". Used by the daily email
// and the MCP (get_today_tasks tool + daily_growth_tasks prompt) so both agree.
//
// Up to 3 slots, filled in this order:
//   1. alert — something broke or changed (DNS, Meta Ads, business stage)
//   2. play  — the action that best fixes the current bottleneck (lib/daily/diagnosis.ts)
//   3. item  — a checklist quick win (concrete one-time fix only), preferring modules
//              that match the bottleneck
// Leftover slots are filled from whatever remains.
//
// Overdue escalation: the first day each task is shown is remembered (snapshot
// 'today-history'). A task still pending OVERDUE_DAYS later is flagged overdue and
// bumped one priority level; after DROP_ASK_DAYS Claude asks to do it or drop it.

import { db } from '@/lib/db'
import { brands, brandIntegrations, modules, moduleItems, moduleCategories } from '@/lib/db/schema'
import { and, eq, inArray } from 'drizzle-orm'
import { getOpenSignals, getSnapshot, saveSnapshot } from '@/lib/signals'
import { tidySearchFor } from '@/lib/agents/search-agent'
import { runDiagnosis, type Diagnosis, type GrowthStage } from '@/lib/daily/diagnosis'
import type { ActionCard, ActionCardType } from '@/lib/daily/signals'
import { MODULE_MAP, isPathModule, isScoredItem } from '@/lib/modules/registry'
import { isElementEvidence } from '@/lib/audit/elements'
import { isNotChecked } from '@/lib/modules/types'
import { isPagePreview } from '@/lib/audit/page-preview'
import { connectUrl } from '@/lib/integrations/connect-url'
import { pausedAreas, areaOfSignal } from '@/lib/daily/done-elsewhere'
import { getDoneElsewhere } from '@/lib/daily/done-elsewhere-store'
import { BRAND } from '@/lib/brand'

// How a task gets done:
//   code    — Claude changes the website codebase (GitHub repo)
//   content — Claude creates content (social posts, blog, emails) via connected tools
//   manual  — needs the human (external accounts, ads manager, DNS, real data)
export type TaskRoute = 'code' | 'content' | 'manual'

export interface TodayTask {
  id: string
  key: string // signal key or checklist item slug
  // alert / play → complete with resolve_signal; item → complete with toggle_item
  kind: 'alert' | 'play' | 'item'
  label: string
  priority: 'critical' | 'important' | 'minor'
  route: TaskRoute
  module: string
  moduleType: string
  moduleId: string | null
  category: string
  finding: string | null // why this task, with the numbers behind it
  helps: string | null // how doing it helps the business
  action: string | null
  needsUserInput: boolean
  daysPending: number // days since this task was first shown (0 = new today)
  overdue: boolean // daysPending >= OVERDUE_DAYS; priority already bumped one level
  askToDrop: boolean // daysPending >= DROP_ASK_DAYS; ask the user to do it now or drop it
  // The check's picture (failing elements on the page screenshot, or a Google / share preview) and its
  // suggested wordings, for the Today card. Left out of the MCP get_today_tasks response.
  visual?: unknown
  choiceOptions?: string[] | null
}

export interface TodayTasks {
  brandName: string
  websiteUrl: string | null
  githubRepo: string | null
  focus: { stage: GrowthStage; summary: string; computedAt: string } | null
  tasks: TodayTask[]
}

const WEIGHT_LABEL: Record<number, TodayTask['priority']> = { 3: 'critical', 2: 'important', 1: 'minor' }

// How work in each area pays off, for alerts and plays (checklist items carry their own note).
const AREA_BENEFIT: Record<string, string> = {
  foundation: 'Solid basics let Google read your site properly and make visitors trust it.',
  website: 'A faster, clearer site turns more of your visitors into sign-ups.',
  seo: 'Better search rankings bring you more visitors without paying for ads.',
  geo: 'Helps ChatGPT, Perplexity and other AI assistants find and recommend you.',
  'social-media': 'Regular, on-topic posts grow your audience and bring people back to your site.',
  'brand-audit': 'A consistent brand makes you look established and easier to trust.',
  'content-audit': 'Fresh, focused pages keep your traffic from slipping and rank for more searches.',
  'competitor-analysis': 'Shows where you can win customers your competitors are missing.',
  'email-marketing': 'Gets your emails into inboxes instead of spam, so people actually read them.',
  'user-analytics': 'Shows where people drop off, so you fix what actually loses users.',
  'meta-ads': 'Puts your ad budget where it brings in customers.',
  'gmail-outreach': 'Direct outreach gets you your first users and partners faster.',
  diagnosis: 'Focuses you on the one thing holding your growth back right now.',
}

const CODE_MODULES = new Set(['foundation', 'seo', 'geo'])
const CONTENT_MODULES = new Set(['social-media', 'content-audit'])

// Checklist modules that help with each bottleneck
const STAGE_MODULES: Record<GrowthStage, Set<string>> = {
  awareness: new Set(['seo', 'geo', 'content-audit', 'social-media']),
  conversion: new Set(['foundation', 'website', 'brand-audit']),
  retention: new Set(['email-marketing']),
  growth: new Set(['seo', 'social-media', 'content-audit', 'competitor-analysis']),
  unknown: new Set(['foundation']),
}
const CONVERSION_SLUG = /cta|value|proof|testimonial|trust|pricing|headline|hero|h1/i

const DIAGNOSIS_MAX_AGE_MS = 20 * 3600000
// A diagnosis made without traffic data while GA is connected is re-checked sooner: GA was
// probably just connected or fixed, and "not connected" shouldn't linger for 20 hours
const NO_TRAFFIC_MAX_AGE_MS = 30 * 60000

const OVERDUE_DAYS = 2
const DROP_ASK_DAYS = 5
const BUMP: Record<TodayTask['priority'], TodayTask['priority']> = { minor: 'important', important: 'critical', critical: 'critical' }

// task key (`signal:<id>` / `item:<id>`) → UTC date it was first shown
type TaskHistory = Record<string, string>
const utcDate = (d = new Date()) => d.toISOString().slice(0, 10)
const daysBetween = (from: string, to: string) => Math.round((Date.parse(to) - Date.parse(from)) / 864e5)

function routeFor(exportType: string | null, moduleType: string): TaskRoute {
  if (exportType === 'auto' || exportType === 'needs_choice') return 'code'
  if (exportType === 'external' || exportType === 'skip') return 'manual'
  if (CODE_MODULES.has(moduleType)) return 'code'
  if (CONTENT_MODULES.has(moduleType)) return 'content'
  return 'manual'
}

// diagnose: 'auto' recomputes when the stored diagnosis is missing or older than 20h
// (live GA4 / GSC / PostHog calls, a few seconds). 'never' only reads the stored one —
// used by the email cron, which runs after the daily-signals cron has refreshed it.
// 'force' always recomputes (Today's Refresh button).
export async function getTodayTasks(
  brandId: string,
  limit = 3,
  opts: { diagnose?: 'auto' | 'never' | 'force' } = {},
): Promise<TodayTasks | null> {
  const [brand] = await db.select().from(brands).where(eq(brands.id, brandId)).limit(1)
  if (!brand) return null
  // Search Agent suggestions that fail its current checks (a platform, a rival's blog) go before
  // their Today cards are read
  await tidySearchFor(brandId).catch(() => {})

  // Signal tables may not exist before the migration — degrade to checklist only
  let diagnosis = await getSnapshot<Diagnosis>(brandId, 'diagnosis').catch(() => null)
  const age = diagnosis ? Date.now() - new Date(diagnosis.computedAt).getTime() : Infinity
  let stale = age > DIAGNOSIS_MAX_AGE_MS || opts.diagnose === 'force'
  if (!stale && diagnosis && !diagnosis.metrics?.traffic && age > NO_TRAFFIC_MAX_AGE_MS) {
    const [ga] = await db.select({ id: brandIntegrations.id }).from(brandIntegrations)
      .where(and(eq(brandIntegrations.brandId, brandId), eq(brandIntegrations.provider, 'ga4_api'), eq(brandIntegrations.status, 'connected')))
      .limit(1)
    stale = !!ga
  }
  if (stale && opts.diagnose !== 'never') {
    const prev = diagnosis
    diagnosis = await runDiagnosis(brandId).catch((err) => {
      console.error('[today-tasks] diagnosis failed:', err)
      return prev
    })
  }
  const stage: GrowthStage = diagnosis?.stage ?? 'unknown'

  const [[github], allModules, allSignals, history, elsewhere] = await Promise.all([
    db.select({ metadata: brandIntegrations.metadata })
      .from(brandIntegrations)
      .where(and(
        eq(brandIntegrations.brandId, brandId),
        eq(brandIntegrations.provider, 'github'),
        eq(brandIntegrations.status, 'connected'),
      ))
      .limit(1),
    db.select().from(modules).where(eq(modules.brandId, brandId)).orderBy(modules.order),
    getOpenSignals(brandId).catch(() => []),
    getSnapshot<TaskHistory>(brandId, 'today-history').then((h) => h ?? {}).catch((): TaskHistory => ({})),
    getDoneElsewhere(brandId),
  ])
  // Areas the owner does outside GrowJin ("I do this myself" in Settings) aren't asked for
  const paused = pausedAreas(elsewhere)
  const signals = allSignals.filter((s) => {
    const area = areaOfSignal(s.source, s.signalKey)
    return !area || !paused.has(area)
  })
  const githubRepo = (github?.metadata as Record<string, string> | null)?.repo_url ?? null
  const activeModules = allModules.filter((m) => m.status !== 'locked' && m.status !== 'not-applicable')
  const modByType = new Map(activeModules.map((m) => [m.type, m]))

  // ── Overdue tracking ───────────────────────────────────────────────────────
  const todayDate = utcDate()
  const pendingDays = (key: string) => (history[key] ? Math.max(0, daysBetween(history[key], todayDate)) : 0)
  const escalation = (key: string, base: TodayTask['priority']) => {
    const daysPending = pendingDays(key)
    const overdue = daysPending >= OVERDUE_DAYS
    return { priority: overdue ? BUMP[base] : base, daysPending, overdue, askToDrop: daysPending >= DROP_ASK_DAYS }
  }

  // ── Alerts + plays (both stored as signals) ────────────────────────────────
  // Overdue signals rank one level higher so newer alerts don't push them out
  const effPriority = (s: (typeof signals)[number]) =>
    Math.min(3, s.priority + (pendingDays(`signal:${s.id}`) >= OVERDUE_DAYS ? 1 : 0))
  signals.sort((a, b) => effPriority(b) - effPriority(a) || (b.createdAt?.getTime() ?? 0) - (a.createdAt?.getTime() ?? 0))
  const toTask = (s: (typeof signals)[number]): TodayTask => {
    const isPlay = s.source === 'diagnosis'
    const mod = modByType.get(s.source)
    return {
      ...escalation(`signal:${s.id}`, WEIGHT_LABEL[s.priority] ?? 'important'),
      id: s.id,
      key: s.signalKey,
      kind: isPlay ? 'play' : 'alert',
      label: s.title,
      route: (s.route as TaskRoute) ?? 'manual',
      module: isPlay ? 'Growth focus' : mod?.name ?? AGENT_PAGES[s.source]?.label ?? s.source,
      moduleType: s.source,
      moduleId: mod?.id ?? null,
      category: isPlay ? `Focus: ${stage}` : 'Alert',
      finding: s.detail,
      helps: AREA_BENEFIT[s.source] ?? null,
      action: s.action,
      needsUserInput: false,
    }
  }
  const alerts = signals.filter((s) => s.source !== 'diagnosis').map(toTask)
  const plays = signals.filter((s) => s.source === 'diagnosis').map(toTask)

  // ── Checklist items, boosted when they match the bottleneck ────────────────
  // Quick wins come from Growth Path steps only (not tools or retired modules).
  const pathModules = activeModules.filter((m) => isPathModule(m.type))
  const moduleIds = pathModules.map((m) => m.id)
  const [items, cats] = moduleIds.length
    ? await Promise.all([
        db.select().from(moduleItems).where(inArray(moduleItems.moduleId, moduleIds)),
        db.select().from(moduleCategories).where(inArray(moduleCategories.moduleId, moduleIds)),
      ])
    : [[], []]
  const modMap = new Map(pathModules.map((m) => [m.id, { ...m, order: MODULE_MAP[m.type]?.order ?? m.order }]))
  const catMap = new Map(cats.map((c) => [c.id, c]))

  const matchesStage = (i: (typeof items)[number]) => {
    if (stage === 'conversion' && CONVERSION_SLUG.test(i.slug)) return true
    return STAGE_MODULES[stage].has(modMap.get(i.moduleId)?.type ?? '')
  }
  // critical+match > critical > important+match > important > ...
  const score = (i: (typeof items)[number]) => (i.weight ?? 1) * 2 + (matchesStage(i) ? 1 : 0)

  // Quick wins must be concrete one-time fixes: fixed checklist checks (Foundation, SEO, GEO…)
  // or items flagged as fixable in code. AI-generated strategy advice ("make educational
  // content your main pillar") stays in its module, not in today's list.
  const isConcrete = (i: (typeof items)[number]) => {
    const type = modMap.get(i.moduleId)?.type ?? ''
    return !MODULE_MAP[type]?.dynamic || !!i.fixable || i.exportType === 'auto' || i.exportType === 'needs_choice'
  }

  // Real checks only: still in the module's definition (a removed check keeps its old saved row)
  // and not an insight (keyword ideas etc. are suggestions, not things to fix)
  const defined = (i: (typeof items)[number]) => isScoredItem(modMap.get(i.moduleId)?.type ?? '', i.slug)

  // Pending = not verified, not checked, not skipped, actually analysed (and really checked: not a
  // "couldn't check this time"), concrete, and still a check in its module
  const pending = items.filter((i) => !i.aiVerified && !i.userChecked && !i.userSkipped && i.aiDetail && !isNotChecked(i.aiDetail) && isConcrete(i) && defined(i))
  pending.sort((a, b) =>
    score(b) - score(a) ||
    (modMap.get(a.moduleId)?.order ?? 99) - (modMap.get(b.moduleId)?.order ?? 99) ||
    a.slug.localeCompare(b.slug),
  )
  const itemTasks = pending.slice(0, limit).map((item): TodayTask => {
    const mod = modMap.get(item.moduleId)!
    return {
      ...escalation(`item:${item.id}`, WEIGHT_LABEL[item.weight ?? 1] ?? 'minor'),
      id: item.id,
      key: item.slug,
      kind: 'item',
      label: item.label,
      route: routeFor(item.exportType ?? null, mod.type),
      module: mod.name,
      moduleType: mod.type,
      moduleId: mod.id,
      category: catMap.get(item.categoryId)?.label ?? 'Uncategorized',
      finding: item.aiDetail ?? null,
      // aiNarrative is the check's "why this hurts the business" line, i.e. what fixing it gains
      helps: item.aiNarrative ?? AREA_BENEFIT[mod.type] ?? null,
      action: item.aiAction ?? null,
      needsUserInput: item.exportType === 'needs_choice' && !item.userChoice,
      ...(isElementEvidence(item.aiData) || isPagePreview(item.aiData)
        ? { visual: item.aiData, choiceOptions: (item.choiceOptions as string[] | null) ?? null }
        : {}),
    }
  })

  // ── Fill slots: alert → play → quick win → leftovers ──────────────────────
  const tasks: TodayTask[] = []
  const take = (list: TodayTask[], n: number) => {
    while (n-- > 0 && list.length && tasks.length < limit) tasks.push(list.shift()!)
  }
  take(alerts, 1)
  take(plays, 1)
  take(itemTasks, 1)
  take(alerts, limit) // more breakage beats more suggestions
  take(plays, limit)
  take(itemTasks, limit)

  // Remember first-shown dates. Drop entries for tasks no longer pending (done,
  // dismissed, cleared, verified) so a task that comes back later starts fresh.
  const stillPending = new Set([
    ...signals.map((s) => `signal:${s.id}`),
    ...pending.map((i) => `item:${i.id}`),
  ])
  const nextHistory: TaskHistory = {}
  for (const [key, date] of Object.entries(history)) if (stillPending.has(key)) nextHistory[key] = date
  for (const t of tasks) {
    const key = `${t.kind === 'item' ? 'item' : 'signal'}:${t.id}`
    nextHistory[key] ??= todayDate
  }
  if (JSON.stringify(nextHistory) !== JSON.stringify(history)) {
    await saveSnapshot(brandId, 'today-history', nextHistory).catch((err) => {
      console.error('[today-tasks] saving task history failed:', err)
    })
  }

  return {
    brandName: brand.name,
    websiteUrl: brand.websiteUrl ?? null,
    githubRepo,
    focus: diagnosis ? { stage: diagnosis.stage, summary: diagnosis.summary, computedAt: diagnosis.computedAt } : null,
    tasks,
  }
}

// Cards for the in-app /today page. Plays the page can act on inline (outreach,
// social post, blog) keep those card types so the existing inline panels open.
// Signals raised by the AI Agents open that agent's page
const AGENT_PAGES: Record<string, { label: string; url: string }> = {
  'lead-agent': { label: 'Lead Finder', url: '/leads' },
  'search-agent': { label: 'Search Agent', url: '/agents/search' },
}

// Plays fixed in Settings → the integration they need
const PLAY_SETTINGS: Record<string, string> = { 'connect-ga4': 'ga4_api', 'fix-ga4-tracking': 'ga4_api', 'fix-ga4-access': 'ga4_api' }

export function tasksToCards(today: TodayTasks): ActionCard[] {
  return today.tasks.map((t, i): ActionCard => {
    let type: ActionCardType = t.kind === 'alert' ? 'alert' : t.kind === 'play' ? 'play' : 'module-item'
    if (t.key === 'social-post') type = 'social'
    else if (t.key === 'outreach-batch') type = 'outreach'
    else if (t.key === 'blog-weekly' || t.key.startsWith('blog-query:')) type = 'blog'

    // Open that module on Growth Path, with a checklist item's check expanded
    const agent = AGENT_PAGES[t.moduleType]
    const ctaUrl = t.moduleId
      ? `/dashboard?module=${encodeURIComponent(t.moduleType)}${t.kind === 'item' ? `&item=${encodeURIComponent(t.key)}` : ''}`
      : agent ? agent.url : PLAY_SETTINGS[t.key] ? connectUrl(PLAY_SETTINGS[t.key]) : '/dashboard'
    return {
      id: `${t.kind}-${t.id}`,
      type,
      priority: i,
      headline: t.label,
      reason: (t.overdue ? `Overdue: waiting ${t.daysPending} days. ` : '') + (t.finding ?? ''),
      cta: t.moduleId ? `Open ${t.module}` : agent ? `Open ${agent.label}` : PLAY_SETTINGS[t.key] ? 'Open Google Analytics settings' : 'Open modules',
      ctaUrl,
      sourceModule: t.moduleId ?? undefined,
      data: { taskKind: t.kind, taskId: t.id, slug: t.key, action: t.action, route: t.route, moduleType: t.moduleType, finding: t.finding, helps: t.helps, daysPending: t.daysPending, overdue: t.overdue, visual: t.visual ?? null, choiceOptions: t.choiceOptions ?? null },
    }
  })
}

// Prompt handed to Claude (email deep link + MCP prompt). Keeps instructions in
// one place so the email and MCP never drift apart.
export function buildTodayPrompt(t: Pick<TodayTasks, 'brandName' | 'websiteUrl' | 'githubRepo'>): string {
  return [
    `Use the ${BRAND.name} MCP to work through today's growth tasks for ${t.brandName}${t.websiteUrl ? ` (${t.websiteUrl})` : ''}.`,
    '',
    '1. Call get_today_tasks. Start by telling me today\'s focus (my current bottleneck) in one sentence. Do overdue tasks first and tell me how many days each has been waiting. For any task with askToDrop=true, ask me whether to do it now or drop it: to drop an "item" call skip_item; to drop an "alert" or "play" call resolve_signal with status="dismissed".',
    `2. For each "code" task: make the change in the website codebase${t.githubRepo ? ` (${t.githubRepo})` : ''} and open a pull request. If you cannot edit the repo here, give me the exact code change to apply.`,
    `3. For each "content" task: draft the content (blog copy, emails). For social posts use create_social_post, show me the preview, and only call schedule_social_post after I approve. For a blog post already written in ${BRAND.name}, call get_blog_post, add it to the website, and call mark_blog_published once it is live.`,
    '4. For each "manual" task: give me short step-by-step instructions.',
    '5. If a task needs real data from me (stats, testimonials, quotes), ask instead of inventing it.',
    `6. When a task is done: if its kind is "item", call toggle_item with its id and checked=true; if its kind is "alert" or "play", call resolve_signal with its id and status="done". Either way pass link (the pull request, changed page or published post) and note (one sentence on what you changed) so I can see the result in ${BRAND.name}.`,
  ].join('\n')
}
