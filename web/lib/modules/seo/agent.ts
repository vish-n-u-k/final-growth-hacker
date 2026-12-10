import * as cheerio from 'cheerio'
import { previewFor } from '@/lib/audit/page-preview'
import { NOT_CHECKED_DETAIL, type ElementEvidence } from '@/lib/audit/elements'
import { blockedSkipText } from '@/lib/audit/blocked'
import { callAI } from '@/lib/ai/client'
import type { SeoAuditResult } from '@/lib/audit/seo-audit'
import type { ModuleAnalysisResult, ModuleItemDefinition } from '../types'
import { SEO_MODULE } from './definition'
import { getAllItems } from '../types'
import {
  extractSeedKeyword,
  fetchAutocompleteSuggestions,
  fetchCategorizedAutocomplete,
  fetchGoogleTrends,
  fetchSerpApiPAA,
  fetchGscTopQueries,
  brandedQueryMatcher,
} from './keyword-fetchers'
import { fetchGscIndexing, type GscIndexingResult, type InspectedUrl } from './gsc-indexing'
import { BRAND } from '@/lib/brand'

export interface SeoIntegrations {
  serpApiKey?: string
  gscClientEmail?: string
  gscPrivateKey?: string
}

// ── Page content extractor (lightweight cheerio fetch for keyword analysis) ───

// Extracts a quoted string from audit finding text e.g. 'Title tag found: "My Title"' → 'My Title'
function extractQuotedText(text: string): string {
  return text.match(/[""''](.+?)[""'']/)?.[1] ?? ''
}

// Truncates body text to only include 3 sentences before and after the seed keyword
function truncateToKeywordContext(bodyText: string, seedKeyword: string): string {
  if (!bodyText || !seedKeyword) return bodyText.slice(0, 500)

  const keywordLower = seedKeyword.toLowerCase()
  const bodyLower = bodyText.toLowerCase()
  const keywordIndex = bodyLower.indexOf(keywordLower)

  if (keywordIndex === -1) return bodyText.slice(0, 500)

  // Split by sentence markers
  const sentences = bodyText.split(/(?<=[.!?])\s+/)

  // Find which sentence contains the keyword
  let currentPos = 0
  let targetSentenceIdx = 0
  for (let i = 0; i < sentences.length; i++) {
    if (currentPos + sentences[i].length > keywordIndex) {
      targetSentenceIdx = i
      break
    }
    currentPos += sentences[i].length + 1
  }

  // Extract 3 sentences before and after (inclusive of target)
  const startIdx = Math.max(0, targetSentenceIdx - 3)
  const endIdx = Math.min(sentences.length - 1, targetSentenceIdx + 3)

  return sentences.slice(startIdx, endIdx + 1).join(' ').trim()
}

async function fetchPageContent(websiteUrl: string): Promise<{
  title: string
  description: string
  h1: string
  headings: string[]
  bodyText: string
  urlPath: string
  internalLinks: string[]
}> {
  const empty = { title: '', description: '', h1: '', headings: [], bodyText: '', urlPath: '', internalLinks: [] }
  try {
    const url = websiteUrl.startsWith('http') ? websiteUrl : `https://${websiteUrl}`
    const urlPath = new URL(url).pathname.replace(/\/$/, '')
    const domain = new URL(url).hostname
    const res = await fetch(url, {
      headers: { 'User-Agent': `Mozilla/5.0 (compatible; ${BRAND.name}Bot/1.0; +https://${BRAND.domain})` },
      signal: AbortSignal.timeout(10000),
    })
    if (!res.ok) return { ...empty, urlPath }
    const html = await res.text()
    const $ = cheerio.load(html)
    const title = $('title').text().trim()
    const description = $('meta[name="description"]').attr('content') ?? ''
    const h1 = $('h1').first().text().trim()
    const headings = $('h2, h3').map((_, el) => $(el).text().trim()).get().filter(Boolean).slice(0, 20)
    // Extract internal link anchor texts for topic coverage analysis
    const internalLinks = $('a[href]')
      .map((_, el) => {
        const href = $(el).attr('href') ?? ''
        const text = $(el).text().trim()
        if (!text || text.length < 2 || text.length > 60) return null
        if (href.startsWith('/') || href.startsWith('#') || href.includes(domain)) return text
        return null
      })
      .get()
      .filter((t): t is string => Boolean(t))
      .slice(0, 25)
    $('script, style, nav, footer, header').remove()
    const bodyText = ($('main, article, [role="main"], body').first().text() ?? '')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 4000)
    return { title, description, h1, headings, bodyText, urlPath, internalLinks }
  } catch {
    return empty
  }
}

type FindingEntry = { text: string; level: string; fix?: string; elements?: SeoAuditResult['findings'][number]['elements'] }
function buildFindingMap(audit: SeoAuditResult): Map<string, FindingEntry> {
  const map = new Map<string, FindingEntry>()
  for (const finding of audit.findings) {
    map.set(finding.key, { text: finding.text, level: finding.level, fix: finding.fix, elements: finding.elements })
  }
  return map
}

async function generateNarratives(
  websiteUrl: string,
  failedItems: { slug: string; label: string; detail: string; action: string }[],
  brandName?: string,
  brainCtx?: string,
): Promise<Map<string, { highlight: string; narrative: string; exportType?: 'auto' | 'needs_choice' | 'external'; choiceOptions?: string[] }>> {
  if (failedItems.length === 0) return new Map()

  const itemList = failedItems
    .map((i, idx) => `${idx + 1}. [${i.slug}] ${i.label}\n   Finding: ${i.detail}\n   Fix: ${i.action || 'No specific fix available'}`)
    .join('\n\n')

  const raw = await callAI({
    system: SEO_MODULE.systemPrompt,
    prompt: `Website: ${websiteUrl}${brandName ? `\nBrand: ${brandName}` : ''}
${brainCtx ? `\n${brainCtx}\n` : ''}
For each failing SEO check below, return in plain English any business owner can understand — no jargon:
- highlight: 5–8 plain English words capturing the key point (no period, no full sentence)
- narrative: exactly 1 plain English sentence on why this hurts the business; wrap the key risk in **double asterisks**
- exportType: classify how this fix can be implemented — one of:
  "auto" = Claude Code can implement it from code alone with no input (inserting a canonical tag, robots noindex removal, og:url template — deterministic code insertions)
  "needs_choice" = the fix needs the user to decide the exact value (title tag wording, meta description copy, H1 text, alt text — content decisions only a human can make for their brand)
  "external" = requires action outside the codebase entirely (creating a Google Search Console account, Google Analytics setup, social media registration, DNS changes at a registrar)
- choiceOptions: (ONLY when exportType is "needs_choice") exactly 3 specific, ready-to-use strings the user can pick. For title tags: 3 actual title strings (50–60 chars, brand name included). For meta descriptions: 3 actual description strings (140–155 chars). Specific to this brand — never generic placeholders. Omit for auto/external.

${itemList}

Return ONLY a valid JSON array:
[{ "slug": "...", "highlight": "...", "narrative": "...", "exportType": "auto|needs_choice|external", "choiceOptions": ["...", "...", "..."] }, ...]
No markdown fences, no text outside the array.`,
    maxTokens: 5000,
    model: 'claude-haiku-4-5-20251001',
  })

  const nStart = raw.indexOf('[')
  const nEnd = raw.lastIndexOf(']')
  if (nStart === -1 || nEnd === -1 || nEnd < nStart) return new Map()
  try {
    const rows = JSON.parse(raw.slice(nStart, nEnd + 1)) as { slug: string; highlight: string; narrative: string; exportType?: string; choiceOptions?: string[] }[]
    return new Map(rows.filter((r) => r.slug && r.narrative).map((r) => [r.slug, {
      highlight: r.highlight ?? '',
      narrative: r.narrative,
      exportType: (r.exportType === 'auto' || r.exportType === 'needs_choice' || r.exportType === 'external') ? r.exportType : undefined,
      choiceOptions: r.choiceOptions,
    }]))
  } catch {
    return new Map()
  }
}

// ── Link building content generator ──────────────────────────────────────────

async function generateLinkBuildingContent(
  websiteUrl: string,
  items: ModuleItemDefinition[],
  brainContext?: string,
): Promise<Map<string, { detail: string; narrative: string; action: string }>> {
  if (items.length === 0) return new Map()

  const itemList = items
    .map((item, idx) => `${idx + 1}. [${item.slug}] ${item.label}\nGuidance: ${item.prompt}`)
    .join('\n\n')

  const raw = await callAI({
    system: 'You are a link building specialist for early-stage SaaS and AI tools. Generate specific, actionable submission advice for each platform based on the website context. Be direct and include exact URLs and steps.',
    prompt: `Website: ${websiteUrl}
${brainContext ? `\nBrand context:\n${brainContext}\n` : ''}
For each platform below, generate:
- detail: 1 sentence — what this platform is and why it's a good fit for this specific product; wrap the platform name in **double asterisks**
- narrative: 1-2 sentences — what a successful listing here achieves (traffic, backlink authority, credibility)
- action: Exact step-by-step instructions following the guidance provided. Include the direct submission URL.

${itemList}

Return ONLY a valid JSON array. No markdown fences, no text outside the array:
[{"slug": "...", "detail": "...", "narrative": "...", "action": "..."}]`,
    maxTokens: 7000,
    model: 'claude-haiku-4-5-20251001',
  })

  const lbStart = raw.indexOf('[')
  const lbEnd = raw.lastIndexOf(']')
  if (lbStart === -1 || lbEnd === -1 || lbEnd < lbStart) return new Map()
  try {
    const rows = JSON.parse(raw.slice(lbStart, lbEnd + 1)) as { slug: string; detail: string; narrative: string; action: string }[]
    return new Map(rows.filter((r) => r.slug && r.detail).map((r) => [r.slug, r]))
  } catch {
    return new Map()
  }
}

// ── Helper: filter external data based on item type ──────────────────────────

function buildFilteredExternalData(
  itemSlugs: string[],
  externalDataCache: {
    autocomplete: string[]
    categorized: { usecase: string[]; questions: string[]; modifiers: string[]; comparison: string[] } | null
    trendsScore: number | null
    paaQuestions: string[]
    gscQueries: { query: string; impressions: number; clicks: number; position: number }[]
    gscConnected: boolean
    seed: string
    isBranded: (query: string) => boolean
  },
): string {
  const sections: string[] = []
  const { autocomplete, categorized, trendsScore, paaQuestions, gscQueries, gscConnected, seed, isBranded } = externalDataCache

  const hasQuestionItems = itemSlugs.some((slug) => slug === 'kw-questions')
  const hasComparisonItems = itemSlugs.some((slug) => slug === 'kw-comparisons')
  const hasLongtailItems = itemSlugs.some((slug) => slug.startsWith('kw-longtail-'))
  const hasGscItems = itemSlugs.some((slug) => slug.startsWith('gsc-'))

  // Autocomplete and trends are relevant for all keyword items
  if (itemSlugs.some((s) => s.startsWith('kw-') || s.startsWith('gsc-'))) {
    if (autocomplete.length > 0) {
      sections.push(`Google Autocomplete suggestions for "${seed}":\n${autocomplete.map((s) => `  - ${s}`).join('\n')}`)
    }
    if (trendsScore !== null) {
      sections.push(`Google Trends interest score for "${seed}": ${trendsScore}/100 (average over last 12 months)`)
    }
  }

  // Include categorized data only if longtail items are present
  if (hasLongtailItems && categorized) {
    const catSections: string[] = []
    if (categorized.usecase.length > 0) {
      catSections.push(`Use-case suggestions ("${seed} for ..."):\n${categorized.usecase.map((s) => `  - ${s}`).join('\n')}`)
    }
    if (categorized.questions.length > 0) {
      catSections.push(`Question suggestions ("how to / what is ..."):\n${categorized.questions.map((s) => `  - ${s}`).join('\n')}`)
    }
    if (categorized.modifiers.length > 0) {
      catSections.push(`Modifier suggestions ("best / free / top ..."):\n${categorized.modifiers.map((s) => `  - ${s}`).join('\n')}`)
    }
    if (catSections.length > 0) {
      sections.push(catSections.join('\n\n'))
    }
  }

  // Include comparison data only if comparison items are present
  if (hasComparisonItems && categorized && categorized.comparison.length > 0) {
    sections.push(`Comparison/alternative suggestions:\n${categorized.comparison.map((s: string) => `  - ${s}`).join('\n')}`)
  }

  // Include PAA questions only if question items are present
  if (hasQuestionItems && paaQuestions.length > 0) {
    sections.push(`People Also Ask questions:\n${paaQuestions.map((q) => `  - ${q}`).join('\n')}`)
  }

  // Include GSC data only if GSC items are present
  if (hasGscItems) {
    if (!gscConnected) {
      sections.push('GSC data: Not connected. User must add Service Account credentials in Settings → Integrations → Google Search Console API.')
    } else if (gscQueries.length === 0) {
      sections.push('GSC data: Connected and verified. Search Analytics API returned no rows yet — this is normal for new properties or recently granted service account access. Data typically syncs within 24 hours. Do NOT suggest connecting GSC, adding a service account, or verifying the site — those steps are already done.')
    } else {
      // Branded searches (the brand's name, typos included) come from people who already know the
      // brand: report them apart, and keep them out of the quick wins and CTR fixes
      const branded = gscQueries.filter((r) => isBranded(r.query))
      const generic = gscQueries.filter((r) => !isBranded(r.query))
      const sum = (rows: typeof gscQueries, k: 'impressions' | 'clicks') => rows.reduce((n, r) => n + r[k], 0)
      const totalImpr = sum(gscQueries, 'impressions') || 1
      const quickWins = generic.filter((r) => r.position > 3 && r.position <= 20)
      const lowCtr = generic.filter((r) => r.impressions >= 50 && r.clicks / r.impressions < 0.05)
      const row = (r: (typeof gscQueries)[number]) => `  "${r.query}" — ${r.impressions} impressions, ${r.clicks} clicks, pos ${r.position}`
      const gscSections: string[] = [
        `GSC branded vs non-branded (top ${gscQueries.length} queries, last 90 days): branded (searches for the brand name) ${branded.length} queries, ${sum(branded, 'impressions')} impressions (${Math.round((sum(branded, 'impressions') / totalImpr) * 100)}%), ${sum(branded, 'clicks')} clicks; non-branded (new people finding the site) ${generic.length} queries, ${sum(generic, 'impressions')} impressions (${Math.round((sum(generic, 'impressions') / totalImpr) * 100)}%), ${sum(generic, 'clicks')} clicks. Judge search growth on the non-branded numbers.`,
        generic.length > 0
          ? `GSC top non-branded queries (by impressions):\n${generic.slice(0, 10).map(row).join('\n')}`
          : 'GSC non-branded queries: none — every query with data is a search for the brand name.',
        ...(branded.length > 0 ? [`GSC branded queries:\n${branded.slice(0, 5).map(row).join('\n')}`] : []),
      ]
      if (quickWins.length > 0) {
        gscSections.push(`GSC quick win keywords (non-branded, positions 4–20):\n${quickWins.slice(0, 10).map((r) => `  "${r.query}" — pos ${r.position}, ${r.impressions} impressions`).join('\n')}`)
      } else {
        gscSections.push('GSC quick wins: No non-branded keywords currently ranking in positions 4–20.')
      }
      if (lowCtr.length > 0) {
        gscSections.push(`GSC low CTR keywords (non-branded, ≥50 impressions, <5% CTR):\n${lowCtr.slice(0, 10).map((r) => `  "${r.query}" — ${r.impressions} impressions, CTR ${((r.clicks / r.impressions) * 100).toFixed(1)}%, pos ${r.position}`).join('\n')}`)
      } else {
        gscSections.push('GSC low CTR: No non-branded high-impression, low-CTR keywords found.')
      }
      sections.push(gscSections.join('\n\n'))
    }
  }

  return sections.filter(Boolean).join('\n\n')
}

// ── Keyword research content generator ───────────────────────────────────────

function chunk<T>(array: T[], size: number): T[][] {
  const chunks: T[][] = []
  for (let i = 0; i < array.length; i += size) {
    chunks.push(array.slice(i, i + size))
  }
  return chunks
}

async function callHaikuForBatch(
  batchItems: ModuleItemDefinition[],
  websiteUrl: string,
  pageSnapshot: string,
  externalData: string,
  brainContext?: string,
): Promise<{ slug: string; detail: string; narrative: string; action: string }[]> {
  const itemList = batchItems
    .map((item, idx) => `${idx + 1}. [${item.slug}] ${item.label}\nInstructions: ${item.prompt}`)
    .join('\n\n')

  const maxTokens = Math.min(batchItems.length * 200, 2400)

  // Shared across all parallel batch calls — cached so only the first call pays full input price
  const cachePrefix = `Website: ${websiteUrl}
${brainContext ? `\nBrand context:\n${brainContext}\n` : ''}
── Page content ──
${pageSnapshot}
${externalData ? `\n── External keyword data ──\n${externalData}` : ''}

For each check, respond with ONLY this schema:
[{"slug": "...", "d": "...", "n": "...", "a": "..."}]`

  const raw = await callAI({
    system: 'You are a senior SEO strategist specialising in keyword research. Output ONLY terse JSON. Keep responses concise: d (detail) under 10 words, n (narrative) under 15 words, a (action) under 20 words. Name actual keywords and questions, not generic advice. In d wrap the single most important keyword or finding in **double asterisks**.',
    cachePrefix,
    prompt: itemList,
    maxTokens,
    model: 'claude-haiku-4-5-20251001',
  })

  const start = raw.indexOf('[')
  const end = raw.lastIndexOf(']')
  if (start === -1 || end === -1 || end < start) return []
  try {
    const parsed = JSON.parse(raw.slice(start, end + 1)) as { slug: string; d?: string; n?: string; a?: string; detail?: string; narrative?: string; action?: string }[]
    return parsed
      .map(r => ({
        slug: r.slug,
        detail: r.d ?? r.detail ?? '',
        narrative: r.n ?? r.narrative ?? '',
        action: r.a ?? r.action ?? '',
      }))
      .filter(r => r.slug && r.detail)
  } catch {
    return []
  }
}

async function generateKeywordResearchContent(
  websiteUrl: string,
  items: ModuleItemDefinition[],
  audit: SeoAuditResult,
  integrations: SeoIntegrations,
  pageContent: Awaited<ReturnType<typeof fetchPageContent>>,
  brainContext?: string,
  seedHint?: { brandName?: string; brandKeywords?: string },
): Promise<Map<string, { detail: string; narrative: string; action: string }>> {
  if (items.length === 0) return new Map()

  // Fallback: when cheerio returns empty (JS-rendered site), extract from audit findings
  const findingText = (key: string) => audit.findings.find((f) => f.key === key)?.text ?? ''
  const title = pageContent.title
  const description = pageContent.description || extractQuotedText(findingText('description.present'))
  const h1 = pageContent.h1 || extractQuotedText(findingText('h1.exists'))
  const headings = pageContent.headings.length > 0
    ? pageContent.headings
    : [findingText('hierarchy.h2_exists'), findingText('hierarchy.descriptive')].filter(Boolean)
  const bodyText = pageContent.bodyText || (brainContext ? '' : 'Page body text could not be extracted.')
  const internalLinks = pageContent.internalLinks

  const urlPath = pageContent.urlPath
  const urlLine = urlPath ? `URL slug: ${urlPath}` : `URL: homepage (${websiteUrl}) — no slug present`

  // Research seed: the brand's own keywords (Settings → Brand) describe the market people search
  // for; else the page's title / H1 with the brand name taken out (a brand name only returns
  // "<brand> for…" suggestions). Last resort: the domain, when the page is JS-rendered.
  const brandKeyword = (seedHint?.brandKeywords ?? '').split(',').map((k) => k.trim().toLowerCase()).find(Boolean) ?? ''
  const seed = brandKeyword || extractSeedKeyword(title, h1, seedHint?.brandName) || (() => {
    try {
      const hostname = new URL(websiteUrl.startsWith('http') ? websiteUrl : `https://${websiteUrl}`).hostname
      return hostname.replace(/^www\./, '').split('.')[0]
    } catch { return '' }
  })()
  const hasLongtailItems = items.some((i) => i.slug.startsWith('kw-longtail-'))
  const [autocomplete, categorized, trendsScore, paaQuestions, gscQueries] = await Promise.all([
    fetchAutocompleteSuggestions(seed),
    hasLongtailItems ? fetchCategorizedAutocomplete(seed) : Promise.resolve(null),
    fetchGoogleTrends(seed),
    items.some((i) => i.slug === 'kw-questions') && integrations.serpApiKey
      ? fetchSerpApiPAA(seed, integrations.serpApiKey)
      : Promise.resolve([] as string[]),
    items.some((i) => i.slug.startsWith('gsc-')) && integrations.gscClientEmail && integrations.gscPrivateKey
      ? fetchGscTopQueries(integrations.gscClientEmail, integrations.gscPrivateKey, websiteUrl, 100)
      : Promise.resolve([] as Awaited<ReturnType<typeof fetchGscTopQueries>>),
  ])

  const truncatedBodyText = bodyText ? truncateToKeywordContext(bodyText, seed) : ''

  const pageSnapshot = [
    title ? `Title: ${title}` : '',
    description ? `Meta description: ${description}` : '',
    h1 ? `H1: ${h1}` : '',
    urlLine,
    headings.length > 0 ? `Headings (H2/H3):\n${headings.map((h) => `  - ${h}`).join('\n')}` : 'Headings: none found',
    internalLinks.length > 0 ? `Internal links (anchor texts):\n${internalLinks.map((l) => `  - ${l}`).join('\n')}` : '',
    truncatedBodyText ? `Body text excerpt:\n${truncatedBodyText}` : '',
  ]
    .filter(Boolean)
    .join('\n\n')

  // Build external data with dynamic context pruning
  const externalData = buildFilteredExternalData(
    items.map((i) => i.slug),
    {
      autocomplete,
      categorized,
      trendsScore,
      paaQuestions,
      gscQueries,
      gscConnected: !!(integrations.gscClientEmail && integrations.gscPrivateKey),
      seed,
      isBranded: brandedQueryMatcher(seedHint?.brandName, websiteUrl),
    },
  )

  // Split items into batches of 4 and call AI in parallel
  const batches = chunk(items, 4)
  const batchResults = await Promise.all(
    batches.map((batchItems) =>
      callHaikuForBatch(batchItems, websiteUrl, pageSnapshot, externalData, brainContext),
    ),
  )

  // Merge all batch results into a single map
  const resultMap = new Map<string, { detail: string; narrative: string; action: string }>()
  for (const batchRows of batchResults) {
    for (const row of batchRows) {
      if (row.slug && row.detail) {
        resultMap.set(row.slug, row)
      }
    }
  }

  return resultMap
}

// ── Google indexing (idx.*) — Search Console URL Inspection + Sitemaps ───────

function fmtDay(iso: string): string {
  const d = new Date(iso)
  return isNaN(d.getTime()) ? '' : d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })
}

function pathOf(url: string): string {
  try { return new URL(url).pathname || '/' } catch { return url }
}

// What to do about a page Google hasn't indexed, based on why.
function indexFix(p: InspectedUrl): string {
  const where = `Search Console → URL Inspection → ${p.url}`
  if (p.indexingState.startsWith('BLOCKED_BY')) return `Remove the noindex ${p.indexingState === 'BLOCKED_BY_HTTP_HEADER' ? 'X-Robots-Tag header' : 'meta tag'} from this page, then in ${where} click Request Indexing.`
  if (p.robotsTxtState === 'DISALLOWED') return `Your robots.txt blocks this page. Remove the Disallow rule for it, then in ${where} click Request Indexing.`
  if (p.googleCanonical && p.userCanonical && p.googleCanonical !== p.userCanonical) return `Google picked ${p.googleCanonical} as the main version instead. Make the canonical tags and internal links point to one URL, then request indexing.`
  const isHome = pathOf(p.url) === '/'
  if (/discovered - currently not indexed/i.test(p.coverageState)) return `Google knows this page exists but hasn't visited it yet, usually because few pages link to it. ${isHome ? '' : 'Link to it from your homepage or menu, then '}in ${where} click Request Indexing.`
  if (/crawled - currently not indexed/i.test(p.coverageState)) return `Google saw the page but didn't think it was worth indexing yet. Add more unique, useful content${isHome ? '' : ' and link to it from your homepage'}, then request indexing in ${where}.`
  return `In ${where}, click Request Indexing.${isHome ? '' : ' Linking to the page from your homepage also helps Google find it.'}`
}

export function indexingResults(
  data: GscIndexingResult | null,
  sitemapPath: string,
): (ModuleAnalysisResult & { isFail: boolean })[] {
  // Not connected or Search Console unreachable: say what to do, no AI narrative.
  const unavailable = (detail: string, action: string) => ['idx.homepage', 'idx.pages', 'idx.sitemap'].map(slug => ({
    slug, detail, narrative: '', action, verified: false, isFail: false,
  }))
  if (!data) return unavailable('Not checked yet: Google Search Console isn\'t connected.', `Connect the Google Search Console API in Settings → Integrations so ${BRAND.name} can check this with Google's own data, then re-analyse.`)
  if (!data.ok) return unavailable(`Not checked: ${BRAND.name} couldn't read your Search Console data.`, data.reason)

  const out: (ModuleAnalysisResult & { isFail: boolean })[] = []

  // Homepage
  const h = data.homepage
  if (!h) {
    out.push({ slug: 'idx.homepage', detail: 'Search Console didn\'t return a result for your homepage. Re-analyse to try again.', narrative: '', action: '', verified: false, isFail: false })
  } else if (h.indexed) {
    const crawled = fmtDay(h.lastCrawlTime)
    out.push({ slug: 'idx.homepage', detail: `Google has indexed your homepage (${h.coverageState}).${crawled ? ` Last crawled ${crawled}.` : ''}`, narrative: '', action: '', verified: true, isFail: false })
  } else {
    out.push({ slug: 'idx.homepage', detail: `Your homepage is not on Google yet. Search Console says: "${h.coverageState}".`, narrative: '', action: indexFix(h), verified: false, isFail: true })
  }

  // Other pages from the sitemap
  if (data.pages.length === 0) {
    out.push({ slug: 'idx.pages', detail: 'No other pages were found in your sitemap to check, so only the homepage matters for now.', narrative: '', action: '', verified: true, isFail: false })
  } else {
    // A sitemap URL that redirects (e.g. /features → /features/) isn't a page problem: Google
    // indexes the destination. Leave it out of the count and just suggest tidying the sitemap.
    const redirects = data.pages.filter(p => !p.indexed && /redirect/i.test(p.coverageState))
    const checked = data.pages.filter(p => !redirects.includes(p))
    const missing = checked.filter(p => !p.indexed)
    const indexed = checked.length - missing.length
    const ok = checked.length === 0 || indexed / checked.length >= 0.8
    const list = missing.slice(0, 5).map(p => `${pathOf(p.url)} (${p.coverageState})`).join('; ')
    const redirectNote = redirects.length
      ? ` Your sitemap also lists ${redirects.map(p => pathOf(p.url)).join(', ')}, which redirect${redirects.length === 1 ? 's' : ''} to another URL; that's fine, but list the final URL in your sitemap instead.`
      : ''
    const redirectFix = redirects.map(p => `${pathOf(p.url)}: this URL redirects${p.googleCanonical && p.googleCanonical !== p.url ? ` to ${p.googleCanonical}` : ''}. Put the final URL in your sitemap and internal links instead.`)
    out.push({
      slug: 'idx.pages',
      detail: (checked.length === 0
        ? 'No other pages in your sitemap could be checked.'
        : missing.length === 0
          ? `All ${checked.length} pages we checked from your sitemap are indexed on Google.`
          : `${indexed} of ${checked.length} pages we checked are indexed on Google. Not indexed: ${list}.`) + redirectNote,
      narrative: '',
      action: [...missing.slice(0, 5).map(p => `${pathOf(p.url)}: ${indexFix(p)}`), ...redirectFix].join('\n'),
      verified: ok,
      isFail: !ok,
    })
  }

  // Sitemap submitted in Search Console
  const sm = data.sitemaps
  if (sm === null) {
    out.push({ slug: 'idx.sitemap', detail: 'Couldn\'t read your sitemaps from Search Console. Re-analyse to try again.', narrative: '', action: '', verified: false, isFail: false })
  } else if (sm.length === 0) {
    out.push({
      slug: 'idx.sitemap',
      detail: 'No sitemap has been submitted to Google Search Console, so Google has to find your pages on its own.',
      narrative: '',
      action: `In Search Console → Sitemaps, enter ${sitemapPath} and click Submit.`,
      verified: false,
      isFail: true,
    })
  } else {
    const broken = sm.filter(s => s.errors > 0)
    const s0 = sm[0]
    if (broken.length) {
      out.push({
        slug: 'idx.sitemap',
        detail: `Your sitemap ${broken[0].path} has ${broken[0].errors} error${broken[0].errors === 1 ? '' : 's'} in Search Console.`,
        narrative: '',
        action: `Open Search Console → Sitemaps → ${broken[0].path} to see the errors, fix them, then resubmit.`,
        verified: false,
        isFail: true,
      })
    } else {
      const read = s0.isPending ? 'Google hasn\'t read it yet' : s0.lastDownloaded ? `last read by Google ${fmtDay(s0.lastDownloaded)}` : ''
      out.push({
        slug: 'idx.sitemap',
        detail: `Sitemap submitted to Google: ${s0.path}${s0.urls ? ` (${s0.urls} URLs)` : ''}${read ? `, ${read}` : ''}.`,
        narrative: '',
        action: '',
        verified: true,
        isFail: false,
      })
    }
  }
  return out
}

// ── Main export ───────────────────────────────────────────────────────────────

export async function analyzeSeo(
  audit: SeoAuditResult,
  websiteUrl: string,
  brainContext?: string,
  integrations: SeoIntegrations = {},
  brandName?: string,
  brandKeywords?: string,
): Promise<ModuleAnalysisResult[]> {
  const findingMap = buildFindingMap(audit)
  const allItems = getAllItems(SEO_MODULE)

  // Separate AI-generated items from rule-engine items
  const lbItems = allItems.filter((item) => item.slug.startsWith('lb-'))
  const kwItems = allItems.filter((item) => item.slug.startsWith('kw-') || item.slug.startsWith('gsc-'))
  const ruleItems = allItems.filter((item) => !item.slug.startsWith('lb-') && !item.slug.startsWith('kw-') && !item.slug.startsWith('gsc-') && !item.slug.startsWith('idx.'))

  // Google indexing runs alongside the page fetch (Search Console calls take a few seconds).
  const homepageUrl = audit.finalUrl || audit.url
  const indexingPromise = integrations.gscClientEmail && integrations.gscPrivateKey
    ? fetchGscIndexing(integrations.gscClientEmail, integrations.gscPrivateKey, homepageUrl, (audit.discoveredUrls?.urls ?? []).map((u) => u.url))
        .catch((): GscIndexingResult => ({ ok: false, reason: 'Could not reach Google Search Console right now. Re-analyse to try again.' }))
    : Promise.resolve(null)

  // Fetch page content once at the top (skip if no keyword items)
  // (not when a firewall blocked our checker: it would only see the firewall's page)
  const pageContent = (kwItems.length > 0 || lbItems.length > 0) && !audit.blocked ? await fetchPageContent(websiteUrl) : { title: '', description: '', h1: '', headings: [], bodyText: '', urlPath: '', internalLinks: [] }

  // Failing page elements from Google's scan, boxed on the saved screenshot
  const shot = audit.screenshot && !('data' in audit.screenshot) ? audit.screenshot : undefined
  const evidenceFor = (els: SeoAuditResult['findings'][number]['elements']): ElementEvidence | null =>
    els ? { kind: 'elements', ...els, ...(shot ? { shot } : {}), url: audit.finalUrl } : null

  const baseResults: (ModuleAnalysisResult & { isFail: boolean })[] = ruleItems.map((item) => {
    const finding = findingMap.get(item.slug)

    if (!finding && item.prompt.includes('Google Lighthouse')) {
      // Measured only by Google's page scan, which didn't answer this time: say so, don't guess
      return {
        slug: item.slug,
        detail: NOT_CHECKED_DETAIL,
        narrative: '',
        action: '',
        verified: false,
        aiData: null,
        isFail: false,
      }
    }

    if (!finding && audit.blocked) {
      // A firewall answered instead of the site: nothing to judge, so don't guess
      return { slug: item.slug, detail: blockedSkipText(audit.blocked), narrative: '', action: '', verified: false, aiData: null, isFail: false }
    }

    if (!finding) {
      // Rule engine didn't cover this item — send to Claude for best-effort judgment
      return {
        slug: item.slug,
        detail: item.prompt,
        narrative: '',
        action: '',
        verified: false,
        isFail: true,
      }
    }

    if (finding.level === 'skip') {
      // Couldn't be checked this time: saved as "not checked", not failed and not sent to the AI
      return { slug: item.slug, detail: finding.text, narrative: '', action: '', verified: false, aiData: null, isFail: false }
    }
    const verified = finding.level === 'good' || finding.level === 'info'
    return {
      slug: item.slug,
      detail: finding.text,
      narrative: '',
      action: finding.fix ?? '',
      verified,
      // How the page looks in Google / as a shared link, on failing title, description and share checks
      aiData: verified ? null : (evidenceFor(finding.elements) ?? previewFor(item.slug, audit.preview)),
      isFail: !verified,
    }
  })

  const sitemapPath = (() => { try { return new URL('/sitemap.xml', homepageUrl).href } catch { return 'sitemap.xml' } })()
  baseResults.push(...indexingResults(await indexingPromise, sitemapPath))

  // Generate narratives for failing items in one batch call
  const failedItems = baseResults
    .filter((r) => r.isFail)
    .map((r) => {
      const defItem = allItems.find((i) => i.slug === r.slug)
      return {
        slug: r.slug,
        label: defItem?.label ?? r.slug,
        detail: r.detail,
        action: r.action,
      }
    })

  const narrativeMap = await generateNarratives(websiteUrl, failedItems, brandName, brainContext)

  const ruleResults: ModuleAnalysisResult[] = baseResults.map(({ isFail: _, ...r }) => {
    const enrichment = narrativeMap.get(r.slug)
    let action = r.action
    if (enrichment?.exportType === 'needs_choice' && enrichment.choiceOptions?.length) {
      const currentMatch = r.detail.match(/[""''](.+?)[""'']/)?.[1]
      const currentLine = currentMatch ? `Current: "${currentMatch}"\n\n` : ''
      action = `${currentLine}Suggestions:\n${enrichment.choiceOptions.map((o, i) => `(${i + 1}) ${o}`).join('\n')}`
    }
    return {
      ...r,
      action,
      highlight: enrichment?.highlight ?? '',
      narrative: enrichment?.narrative ?? '',
      exportType: enrichment?.exportType,
      choiceOptions: enrichment?.choiceOptions,
    }
  })

  // Generate personalised content for lb-* and kw-* items in parallel
  const [lbContentMap, kwContentMap] = await Promise.all([
    generateLinkBuildingContent(websiteUrl, lbItems, brainContext),
    generateKeywordResearchContent(websiteUrl, kwItems, audit, integrations, pageContent, brainContext, { brandName, brandKeywords }),
  ])

  const lbResults: ModuleAnalysisResult[] = lbItems.map((item) => {
    const content = lbContentMap.get(item.slug)
    return {
      slug: item.slug,
      detail: content?.detail ?? 'Submit your product to this platform to earn a quality backlink.',
      narrative: content?.narrative ?? '',
      action: content?.action ?? '',
      verified: false,
    }
  })

  const gscConnected = !!(integrations.gscClientEmail && integrations.gscPrivateKey)
  const kwResults: ModuleAnalysisResult[] = kwItems.map((item) => {
    const content = kwContentMap.get(item.slug)
    const fallbackDetail = item.slug.startsWith('gsc-')
      ? gscConnected
        ? 'GSC is connected but ranking data could not be retrieved. Ensure the service account email is added as a user in your GSC property, then re-analyse.'
        : 'Connect the GSC API in Settings → Integrations to unlock this ranking insight.'
      : 'Keyword analysis could not be completed — re-analyse to retry.'
    return {
      slug: item.slug,
      detail: content?.detail ?? fallbackDetail,
      narrative: content?.narrative ?? '',
      action: content?.action ?? '',
      verified: false,
    }
  })

  return [...ruleResults, ...lbResults, ...kwResults]
}
