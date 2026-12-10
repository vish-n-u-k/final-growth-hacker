import * as cheerio from 'cheerio'
import { BRAND } from '@/lib/brand'

export interface ProbedPages {
  privacyUrl: string | null
  contactUrl: string | null
  termsUrl: string | null
}

export interface FoundationExtracted {
  title: string
  metaRobots: string
  metaViewport: string
  metaDescription: string
  favicon: string
  themeColor: string
  styleContent: string
  gscVerification: string
  ga4Id: string
  gtmId: string
  hasAnalyticsScript: boolean
  posthogDetected: boolean
  metaPixelId: string
  tiktokPixelDetected: boolean
  h1: string
  h2s: string[]
  bodyTextSnippet: string
  footerLinks: { text: string; href: string }[]
  navLinks: { text: string; href: string }[]
  allLinks: { text: string; href: string }[]
  ctaTexts: string[]
  socialLinks: Record<string, string>
  privacyLinkHref: string | null  // found anywhere in the page (not limited to the first 50 links)
  hasTiktokLink: boolean
  // Google Business Profile signals on the page: a link to the profile, its reviews or its map
  // (or an embedded Google map), and LocalBusiness structured data
  googleProfileLink: string | null
  localBusinessSchema: boolean
  probedPages: ProbedPages
}

// Links that point at a Google Business Profile: share links, review links, place pages, map embeds
const GOOGLE_PROFILE_RE = /^https?:\/\/(?:g\.page\/|maps\.app\.goo\.gl\/|goo\.gl\/maps\/|g\.co\/kgs\/|business\.google\.com\/|search\.google\.com\/local\/(?:writereview|reviews)|(?:www\.)?google\.[a-z.]+\/maps\/(?:place|embed)|maps\.google\.[a-z.]+\/(?:\?cid=|maps\?cid=|maps\/place))/i
const LOCAL_BUSINESS_RE = /"@type"\s*:\s*\[?[^\]}]*"(?:LocalBusiness|Restaurant|Store|MedicalBusiness|ProfessionalService|HealthAndBeautyBusiness|HomeAndConstructionBusiness|FoodEstablishment|AutomotiveBusiness|LodgingBusiness|SportsActivityLocation|LegalService|FinancialService|Dentist|Physician|BeautySalon|HairSalon|DaySpa|ExerciseGym|RealEstateAgent|TravelAgency|CafeOrCoffeeShop|Bakery|BarOrPub|Hotel)"/

const SOCIAL_DETECTORS: { key: string; test: (href: string) => boolean }[] = [
  {
    key: 'instagram',
    test: (h) => h.includes('instagram.com/') && !/instagram\.com\/(p\/|reel\/|stories\/|explore\/|accounts\/)/.test(h),
  },
  {
    key: 'linkedin',
    test: (h) => /linkedin\.com\/(company|in|school)\//.test(h),
  },
  {
    key: 'twitter',
    test: (h) =>
      /(twitter\.com\/|x\.com\/)/.test(h) &&
      !/(twitter|x)\.com\/(home|search|login|signup|intent|share|i\/)/.test(h),
  },
  {
    key: 'facebook',
    test: (h) =>
      h.includes('facebook.com/') &&
      !/facebook\.com\/(login|dialog|sharer|share|events\/)/.test(h),
  },
  {
    key: 'youtube',
    test: (h) => /youtube\.com\/(channel\/|c\/|@|user\/)/.test(h),
  },
  {
    key: 'tiktok',
    test: (h) => h.includes('tiktok.com/@'),
  },
  {
    key: 'pinterest',
    test: (h) => h.includes('pinterest.com/') && !/pinterest\.com\/(pin\/|search\/)/.test(h),
  },
]

function detectSocialLinks(links: { href: string }[]): Record<string, string> {
  const found: Record<string, string> = {}
  for (const { href } of links) {
    const lower = href.toLowerCase()
    for (const { key, test } of SOCIAL_DETECTORS) {
      if (!found[key] && test(lower)) found[key] = href
    }
  }
  return found
}

const PRIVACY_TEXT_RE = /privacy|data protection|datenschutz|confidentialit/i
const PRIVACY_HREF_RE = /privacy|datenschutz|data-protection/i
// Third-party privacy links that don't count (reCAPTCHA badge, cookie banners, embeds)
const THIRD_PARTY_PRIVACY_RE = /google\.com|cookielaw\.org|onetrust\.com|hubspot\.com|youtube\.com|vimeo\.com|stripe\.com|facebook\.com/i
// Matches a quoted site-relative path containing "privacy" anywhere in the raw HTML — covers
// footers rendered from JS payloads (Next.js, Framer, Webflow) that cheerio can't see as <a> tags
const RAW_PRIVACY_PATH_RE = /["'](\/[a-z0-9\-_/]*privacy[a-z0-9\-_/]*)["']/i

function extractFoundationData(html: string): FoundationExtracted {
  const $ = cheerio.load(html)
  const rawPrivacyMatch = html.match(RAW_PRIVACY_PATH_RE)
  const hasTiktokLink = /tiktok\.com\/@/i.test(html)

  // title
  const title = $('title').first().text().trim()

  // meta tags
  const metaRobots = $('meta[name="robots"]').attr('content') ?? ''
  const metaViewport = $('meta[name="viewport"]').attr('content') ?? ''
  const metaDescription = $('meta[name="description"]').attr('content') ?? ''

  // favicon
  const favicon =
    $('link[rel="icon"]').attr('href') ??
    $('link[rel="shortcut icon"]').attr('href') ??
    ''

  // capture inline style content for AI color extraction (before styles are stripped)
  const styleContent = $('style').map((_, el) => $(el).html() ?? '').get().join('\n').slice(0, 6000)

  // theme color — meta tag first, then CSS :root vars as fallback
  let themeColor = $('meta[name="theme-color"]').attr('content')?.trim() ?? ''
  if (!themeColor) {
    // Collect all inline <style> tag content and look for :root { --primary: ... } patterns
    const CSS_VAR_NAMES = ['--primary', '--brand', '--color-primary', '--colour-primary', '--accent', '--theme-color', '--main-color', '--key-color']
    const CSS_COLOR_RE = /(#[0-9a-fA-F]{3,8}|rgba?\([^)]+\)|hsla?\([^)]+\))/
    const styleText = $('style').map((_, el) => $(el).html() ?? '').get().join('\n')
    // Find :root blocks
    const rootBlocks = styleText.match(/:root\s*\{([^}]+)\}/g) ?? []
    const rootCss = rootBlocks.join('\n')
    for (const varName of CSS_VAR_NAMES) {
      const re = new RegExp(`${varName}\\s*:\\s*([^;]+);`)
      const m = rootCss.match(re)
      if (m) {
        const colorMatch = m[1].trim().match(CSS_COLOR_RE)
        if (colorMatch) { themeColor = colorMatch[1]; break }
      }
    }
  }

  // Google verification
  const gscVerification = $('meta[name="google-site-verification"]').attr('content') ?? ''

  // GA4 / GTM / PostHog detection — must run BEFORE scripts are stripped
  let ga4Id = ''
  let gtmId = ''
  let hasAnalyticsScript = false
  let posthogDetected = false
  let metaPixelId = ''
  let tiktokPixelDetected = false
  $('script').each((_, el) => {
    const src = $(el).attr('src') ?? ''
    const inline = $(el).html() ?? ''
    if (src.includes('googletagmanager.com') || src.includes('gtag/js')) hasAnalyticsScript = true
    if (src.includes('gtm.js')) hasAnalyticsScript = true
    const ga4Match = inline.match(/['"]?(G-[A-Z0-9]+)['"]?/) ?? src.match(/[?&]id=(G-[A-Z0-9]+)/)
    if (ga4Match) { ga4Id = ga4Match[1]; hasAnalyticsScript = true }
    const gtmMatch = inline.match(/['"]?(GTM-[A-Z0-9]+)['"]?/) ?? src.match(/[?&]id=(GTM-[A-Z0-9]+)/)
    if (gtmMatch) { gtmId = gtmMatch[1]; hasAnalyticsScript = true }
    if (inline.includes('gtag(') || inline.includes('dataLayer')) hasAnalyticsScript = true
    // PostHog detection
    if (
      src.includes('posthog-js') ||
      src.includes('us.posthog.com') ||
      src.includes('eu.posthog.com') ||
      src.includes('app.posthog.com') ||
      inline.includes('posthog.init(') ||
      inline.includes("require('posthog-js')") ||
      inline.includes('require("posthog-js")')
    ) posthogDetected = true
    // Meta Pixel detection
    if (src.includes('connect.facebook.net') || inline.includes('fbq(')) {
      const fbMatch = inline.match(/fbq\s*\(\s*['"]init['"]\s*,\s*['"]?(\d+)['"]?/)
      metaPixelId = fbMatch ? fbMatch[1] : 'detected'
    }
    // TikTok Pixel detection
    if (
      src.includes('analytics.tiktok.com') ||
      inline.includes('ttq.load(') ||
      inline.includes('ttq.page(')
    ) tiktokPixelDetected = true
  })
  // Also check noscript iframes for GTM (fallback)
  if (!gtmId) {
    $('noscript').each((_, el) => {
      const html = $(el).html() ?? ''
      const m = html.match(/GTM-[A-Z0-9]+/)
      if (m) gtmId = m[0]
    })
  }

  // remove noise before text extraction
  $('script, style, svg, noscript').remove()

  // headings
  const h1 = $('h1').first().text().trim()
  const h2s = $('h2').map((_, el) => $(el).text().trim()).get().slice(0, 5)

  // body text snippet (first 800 chars of visible text)
  const bodyText = $('body').text().replace(/\s+/g, ' ').trim()
  const bodyTextSnippet = bodyText.slice(0, 800)

  // nav links
  const navLinks: { text: string; href: string }[] = []
  $('nav a, header a').each((_, el) => {
    const text = $(el).text().trim()
    const href = $(el).attr('href') ?? ''
    if (text && href) navLinks.push({ text, href })
  })

  // footer links
  const footerLinks: { text: string; href: string }[] = []
  $('footer a, [class*="footer"] a, [id*="footer"] a').each((_, el) => {
    const text = $(el).text().trim()
    const href = $(el).attr('href') ?? ''
    if (text && href) footerLinks.push({ text, href })
  })

  // all links (for contact/privacy detection)
  const allLinks: { text: string; href: string }[] = []
  $('a').each((_, el) => {
    const text = $(el).text().trim()
    const href = $(el).attr('href') ?? ''
    if (text || href) allLinks.push({ text, href })
  })

  // CTA detection: buttons and prominent links
  const ctaTexts: string[] = []
  $('button, [class*="btn"], [class*="cta"], a[class*="button"]').each((_, el) => {
    const text = $(el).text().trim()
    if (text) ctaTexts.push(text)
  })

  const socialLinks = detectSocialLinks(allLinks)

  const googleProfileLink =
    allLinks.find(l => GOOGLE_PROFILE_RE.test(l.href))?.href
    ?? $('iframe[src]').map((_, el) => $(el).attr('src') ?? '').get().find(src => GOOGLE_PROFILE_RE.test(src))
    ?? null
  const localBusinessSchema = $('script[type="application/ld+json"]').toArray()
    .some(el => LOCAL_BUSINESS_RE.test($(el).html() ?? ''))

  // privacy link — search every link, not just the first 50 (footers are at the end of the page)
  const privacyLink = allLinks.find(l =>
    (PRIVACY_TEXT_RE.test(l.text) || PRIVACY_HREF_RE.test(l.href)) && !THIRD_PARTY_PRIVACY_RE.test(l.href))
  const privacyLinkHref = privacyLink?.href || rawPrivacyMatch?.[1] || null

  return {
    title,
    metaRobots,
    metaViewport,
    metaDescription,
    favicon,
    themeColor,
    styleContent,
    gscVerification,
    ga4Id,
    gtmId,
    hasAnalyticsScript,
    posthogDetected,
    metaPixelId,
    tiktokPixelDetected,
    h1,
    h2s,
    bodyTextSnippet,
    footerLinks,
    navLinks,
    allLinks: allLinks.slice(0, 50),
    ctaTexts: ctaTexts.slice(0, 10),
    socialLinks,
    privacyLinkHref,
    hasTiktokLink,
    googleProfileLink,
    localBusinessSchema,
    probedPages: { privacyUrl: null, contactUrl: null, termsUrl: null },
  }
}

const FREE_HOSTING_DOMAINS: { pattern: RegExp; platform: string }[] = [
  { pattern: /\.vercel\.app$/i,        platform: 'Vercel' },
  { pattern: /\.netlify\.app$/i,       platform: 'Netlify' },
  { pattern: /\.github\.io$/i,         platform: 'GitHub Pages' },
  { pattern: /\.pages\.dev$/i,         platform: 'Cloudflare Pages' },
  { pattern: /\.web\.app$/i,           platform: 'Firebase Hosting' },
  { pattern: /\.firebaseapp\.com$/i,   platform: 'Firebase Hosting' },
  { pattern: /\.herokuapp\.com$/i,     platform: 'Heroku' },
  { pattern: /\.onrender\.com$/i,      platform: 'Render' },
  { pattern: /\.railway\.app$/i,       platform: 'Railway' },
  { pattern: /\.fly\.dev$/i,           platform: 'Fly.io' },
  { pattern: /\.amplifyapp\.com$/i,    platform: 'AWS Amplify' },
  { pattern: /\.azurewebsites\.net$/i, platform: 'Azure App Service' },
  { pattern: /\.wixsite\.com$/i,       platform: 'Wix' },
  { pattern: /\.webflow\.io$/i,        platform: 'Webflow' },
  { pattern: /\.myshopify\.com$/i,     platform: 'Shopify (dev store)' },
  { pattern: /\.glitch\.me$/i,         platform: 'Glitch' },
  { pattern: /\.replit\.dev$/i,        platform: 'Replit' },
  { pattern: /\.repl\.co$/i,           platform: 'Replit' },
  { pattern: /\.surge\.sh$/i,          platform: 'Surge' },
]

function detectFreeHosting(url: string): { customDomain: boolean; hostingPlatform: string | null } {
  try {
    const hostname = new URL(url).hostname
    for (const { pattern, platform } of FREE_HOSTING_DOMAINS) {
      if (pattern.test(hostname)) return { customDomain: false, hostingPlatform: platform }
    }
    return { customDomain: true, hostingPlatform: null }
  } catch {
    return { customDomain: true, hostingPlatform: null }
  }
}

export interface FoundationFetchResult {
  extracted: FoundationExtracted | null
  url: string
  customDomain: boolean
  hostingPlatform: string | null
  jinaFallback: boolean
}

export async function getFaviconColor(faviconUrl: string): Promise<string> {
  try {
    const sharp = (await import('sharp')).default
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), 8000)
    const res = await fetch(faviconUrl, {
      signal: controller.signal,
      headers: { 'User-Agent': `${BRAND.name}Bot/1.0` },
    })
    clearTimeout(timer)
    if (!res.ok) return ''
    const buffer = Buffer.from(await res.arrayBuffer())
    // Resize to 50x50, remove alpha, get stats — average color per channel
    const { dominant } = await sharp(buffer)
      .resize(50, 50, { fit: 'cover' })
      .removeAlpha()
      .stats()
    const { r, g, b } = dominant
    // Skip near-white and near-black results (not useful as brand colors)
    const brightness = (r + g + b) / 3
    if (brightness > 240 || brightness < 15) return ''
    return `#${r.toString(16).padStart(2, '0')}${g.toString(16).padStart(2, '0')}${b.toString(16).padStart(2, '0')}`
  } catch {
    return ''
  }
}

const PRIVACY_PATHS = [
  '/privacy-policy', '/privacy', '/privacy-notice', '/legal/privacy', '/legal/privacy-policy',
  '/policies/privacy-policy', '/pages/privacy-policy', '/privacy-policy/', '/legal', '/terms-privacy',
]
const CONTACT_PATHS = ['/contact', '/contact-us', '/support', '/help', '/reach-us']
const TERMS_PATHS  = ['/terms', '/terms-of-service', '/terms-and-conditions', '/tos', '/legal/terms']

const PROBE_UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36'

async function probeOne(url: string): Promise<boolean> {
  const opts = { signal: AbortSignal.timeout(6000), headers: { 'User-Agent': PROBE_UA }, redirect: 'follow' as const }
  try {
    const head = await fetch(url, { ...opts, method: 'HEAD' })
    if (head.ok) return true
    // Many servers/CDNs reject HEAD (405) or bot-ish requests (403) — retry with a real GET
    if (head.status !== 404 && head.status !== 410) {
      const get = await fetch(url, { ...opts, signal: AbortSignal.timeout(6000) })
      get.body?.cancel().catch(() => {})
      return get.ok
    }
    return false
  } catch {
    return false
  }
}

async function probeFirstMatch(origin: string, paths: string[]): Promise<string | null> {
  const results = await Promise.all(
    paths.map(async (path) => ((await probeOne(`${origin}${path}`)) ? `${origin}${path}` : null)),
  )
  return results.find((r) => r !== null) ?? null
}

async function probePages(url: string): Promise<ProbedPages> {
  try {
    const origin = new URL(url).origin
    const [privacyUrl, contactUrl, termsUrl] = await Promise.all([
      probeFirstMatch(origin, PRIVACY_PATHS),
      probeFirstMatch(origin, CONTACT_PATHS),
      probeFirstMatch(origin, TERMS_PATHS),
    ])
    return { privacyUrl, contactUrl, termsUrl }
  } catch {
    return { privacyUrl: null, contactUrl: null, termsUrl: null }
  }
}

const BROWSER_UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36'

async function safeFetch(url: string, timeoutMs = 20000): Promise<string | null> {
  const headers = {
    'User-Agent': BROWSER_UA,
    'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
    'Accept-Language': 'en-US,en;q=0.5',
    'Accept-Encoding': 'gzip, deflate, br',
    'Cache-Control': 'no-cache',
  }
  // First attempt with browser UA
  try {
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), timeoutMs)
    const res = await fetch(url, { signal: controller.signal, headers, redirect: 'follow' })
    clearTimeout(timer)
    if (res.ok) return await res.text()
    // 403/429 — try without some headers
    if (res.status === 403 || res.status === 429) throw new Error(`status ${res.status}`)
    return null
  } catch {
    // Retry with minimal headers
    try {
      const controller = new AbortController()
      const timer = setTimeout(() => controller.abort(), timeoutMs)
      const res = await fetch(url, {
        signal: controller.signal,
        headers: { 'User-Agent': BROWSER_UA },
        redirect: 'follow',
      })
      clearTimeout(timer)
      if (!res.ok) return null
      return await res.text()
    } catch {
      return null
    }
  }
}


export async function fetchFoundationData(requirements: Record<string, string>): Promise<FoundationFetchResult> {
  const rawUrl = requirements['website_url'] ?? ''
  const url = rawUrl.startsWith('http') ? rawUrl : `https://${rawUrl}`
  const [html, { customDomain, hostingPlatform }, probedPagesResult] = await Promise.all([
    safeFetch(url),
    Promise.resolve(detectFreeHosting(url)),
    probePages(url),
  ])

  if (html) {
    const extracted = extractFoundationData(html)
    extracted.probedPages = probedPagesResult
    return { extracted, url, customDomain, hostingPlatform, jinaFallback: false }
  }

  return { extracted: null, url, customDomain, hostingPlatform, jinaFallback: false }
}
