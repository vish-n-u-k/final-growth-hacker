import { fetchAnalyticsData, type AnalyticsData } from './analytics-fetcher'
import { BRAND } from '@/lib/brand'

const META_BASE = 'https://graph.facebook.com/v23.0'

// ── Types ──────────────────────────────────────────────────────────────────────

export interface MetaCampaign {
  id: string
  name: string
  objective: string
  status: string
  dailyBudgetUsd: number | null
}

export interface MetaCampaignInsight {
  campaignId: string
  campaignName: string
  spend: number
  impressions: number
  clicks: number
  ctr: number
  cpc: number
  cpm: number
  frequency: number
  reach: number
  totalActions: number
}

export interface MetaTrackingStatus {
  hasPixel: boolean
  pixelCount: number
  primaryPixelId: string | null
  primaryPixelName: string | null
  lastFiredTime: string | null
  pixelStale: boolean
  hasCapi: boolean | null  // null = could not determine
  pixelInHtml: boolean | null  // null = website URL not available or fetch failed
  sdkInHtml: boolean | null    // Meta SDK for apps (fbq or Meta App Events)
}

export interface MetaAdsFetchResult {
  brandName: string
  campaigns: MetaCampaign[]
  insights: MetaCampaignInsight[]
  totalSpend: number
  totalImpressions: number
  totalClicks: number
  totalReach: number
  totalActions: number
  avgCtr: number
  avgCpc: number
  avgCpm: number
  avgFrequency: number
  tracking: MetaTrackingStatus
  analytics: AnalyticsData
}

// ── Helpers ────────────────────────────────────────────────────────────────────

async function safeFetch(url: string): Promise<unknown> {
  try {
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), 15000)
    const res = await fetch(url, { signal: controller.signal })
    clearTimeout(timer)
    return await res.json()
  } catch {
    return null
  }
}

function checkForApiError(data: unknown): string | null {
  const d = data as { error?: { message: string; code: number } } | null
  if (!d?.error) return null
  if (d.error.code === 190) return 'META_TOKEN_EXPIRED'
  if (d.error.code === 200) {
    return `Insufficient permissions: ${d.error.message}. Ensure the token has ads_read permission.`
  }
  return d.error.message
}

// ── Website pixel check ────────────────────────────────────────────────────────

async function checkWebsiteForPixel(websiteUrl: string): Promise<{ pixelInHtml: boolean; sdkInHtml: boolean } | null> {
  if (!websiteUrl) return null
  try {
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), 10000)
    const res = await fetch(websiteUrl, {
      signal: controller.signal,
      headers: { 'User-Agent': `Mozilla/5.0 (compatible; ${BRAND.name}/1.0)` },
    })
    clearTimeout(timer)
    if (!res.ok) return null
    const html = await res.text()
    // Meta Pixel: fbevents.js script or fbq( calls
    const pixelInHtml = /connect\.facebook\.net.*fbevents\.js|fbq\s*\(/.test(html)
    // Meta SDK for apps / business SDK
    const sdkInHtml = /connect\.facebook\.net.*sdk\.js|FB\.init\s*\(/.test(html)
    return { pixelInHtml, sdkInHtml }
  } catch {
    return null
  }
}

// ── Demo / mock data ───────────────────────────────────────────────────────────

function getMockMetaAdsData(brandName: string): MetaAdsFetchResult {
  const campaigns: MetaCampaign[] = [
    { id: '1001', name: 'Brand Awareness — Q3', objective: 'REACH',        status: 'ACTIVE',  dailyBudgetUsd: 30 },
    { id: '1002', name: 'Traffic — Blog Posts',  objective: 'TRAFFIC',     status: 'ACTIVE',  dailyBudgetUsd: 20 },
    { id: '1003', name: 'Lead Gen — Free Trial', objective: 'LEAD_GENERATION', status: 'ACTIVE', dailyBudgetUsd: 50 },
    { id: '1004', name: 'Retargeting — Buyers',  objective: 'CONVERSIONS', status: 'PAUSED',  dailyBudgetUsd: 40 },
    { id: '1005', name: 'Video Views — Product', objective: 'VIDEO_VIEWS', status: 'PAUSED',  dailyBudgetUsd: 25 },
  ]

  const insights: MetaCampaignInsight[] = [
    {
      campaignId: '1001', campaignName: 'Brand Awareness — Q3',
      spend: 198.40, impressions: 54200, clicks: 324, ctr: 0.60, cpc: 0.61, cpm: 3.66,
      frequency: 4.8, reach: 11292, totalActions: 12,
    },
    {
      campaignId: '1002', campaignName: 'Traffic — Blog Posts',
      spend: 134.20, impressions: 28700, clicks: 512, ctr: 1.78, cpc: 0.26, cpm: 4.68,
      frequency: 1.9, reach: 15100, totalActions: 38,
    },
    {
      campaignId: '1003', campaignName: 'Lead Gen — Free Trial',
      spend: 342.80, impressions: 19400, clicks: 186, ctr: 0.96, cpc: 1.84, cpm: 17.67,
      frequency: 2.3, reach: 8435, totalActions: 4,
    },
    {
      campaignId: '1004', campaignName: 'Retargeting — Buyers',
      spend: 0,   impressions: 0,     clicks: 0,   ctr: 0,    cpc: 0,    cpm: 0,
      frequency: 0,    reach: 0,      totalActions: 0,
    },
    {
      campaignId: '1005', campaignName: 'Video Views — Product',
      spend: 0,   impressions: 0,     clicks: 0,   ctr: 0,    cpc: 0,    cpm: 0,
      frequency: 0,    reach: 0,      totalActions: 0,
    },
  ]

  const activeInsights = insights.filter((i) => i.spend > 0)
  const totalSpend       = activeInsights.reduce((s, i) => s + i.spend, 0)
  const totalImpressions = activeInsights.reduce((s, i) => s + i.impressions, 0)
  const totalClicks      = activeInsights.reduce((s, i) => s + i.clicks, 0)
  const totalReach       = activeInsights.reduce((s, i) => s + i.reach, 0)
  const totalActions     = activeInsights.reduce((s, i) => s + i.totalActions, 0)

  const avgCtr       = totalImpressions > 0 ? (totalClicks / totalImpressions) * 100 : 0
  const avgCpc       = totalClicks > 0 ? totalSpend / totalClicks : 0
  const avgCpm       = totalImpressions > 0 ? (totalSpend / totalImpressions) * 1000 : 0
  const avgFrequency = activeInsights.reduce((s, i) => s + i.frequency, 0) / (activeInsights.length || 1)

  return {
    brandName,
    campaigns,
    insights,
    totalSpend,
    totalImpressions,
    totalClicks,
    totalReach,
    totalActions,
    avgCtr:       Math.round(avgCtr * 100) / 100,
    avgCpc:       Math.round(avgCpc * 100) / 100,
    avgCpm:       Math.round(avgCpm * 100) / 100,
    avgFrequency: Math.round(avgFrequency * 100) / 100,
    tracking: {
      hasPixel: true,
      pixelCount: 1,
      primaryPixelId: 'px_demo_001',
      primaryPixelName: 'Main Website Pixel',
      lastFiredTime: new Date(Date.now() - 2 * 24 * 60 * 60 * 1000).toISOString(),
      pixelStale: false,
      hasCapi: false,
      pixelInHtml: true,
      sdkInHtml: false,
    },
    analytics: {
      ga4: {
        topPages: [
          { page: '/pricing', sessions: 1840, bounceRate: 58.2, conversions: 94 },
          { page: '/', sessions: 3210, bounceRate: 71.4, conversions: 38 },
          { page: '/features', sessions: 920, bounceRate: 44.6, conversions: 27 },
        ],
        channels: [
          { channel: 'Organic Search', sessions: 3100, conversions: 82 },
          { channel: 'Direct', sessions: 1540, conversions: 41 },
          { channel: 'Paid Search', sessions: 720, conversions: 28 },
          { channel: 'Referral', sessions: 340, conversions: 8 },
        ],
        countries: [
          { country: 'United States', sessions: 2840, conversions: 97 },
          { country: 'United Kingdom', sessions: 890, conversions: 24 },
          { country: 'Canada', sessions: 540, conversions: 18 },
        ],
        totalSessions: 5700,
        totalConversions: 159,
      },
      posthog: {
        topConversionEvents: [
          { event: 'signed_up', count: 142 },
          { event: 'trial_started', count: 87 },
          { event: 'checkout_completed', count: 34 },
          { event: 'demo_requested', count: 21 },
        ],
        totalPageviews: 18400,
        uniqueUsers: 4320,
      },
    },
  }
}

// ── Main fetcher ───────────────────────────────────────────────────────────────

export async function fetchMetaAdsData(
  requirements: Record<string, string>,
): Promise<MetaAdsFetchResult> {
  const accessToken = requirements['access_token'] ?? ''
  const rawAccountId = requirements['ad_account_id'] ?? ''
  const brandName = requirements['brand_name'] ?? ''

  if (!accessToken || !rawAccountId) {
    throw new Error('Meta Ads credentials not provided. Please add your Access Token and Ad Account ID.')
  }

  // Demo mode — use mock data without hitting the Meta API
  if (accessToken === 'demo') {
    return getMockMetaAdsData(brandName)
  }

  // Normalise account ID — strip act_ prefix, it gets added in URL construction
  const accountId = rawAccountId.replace(/^act_/, '')

  // Validate token first
  const meData = await safeFetch(
    `${META_BASE}/me?access_token=${encodeURIComponent(accessToken)}`,
  )
  const meError = checkForApiError(meData)
  if (meError === 'META_TOKEN_EXPIRED') {
    throw new Error('Access token expired or invalid. Please update your Meta Ads credentials.')
  }
  if (meError) {
    throw new Error(`Meta API error: ${meError}`)
  }

  // Fetch campaigns and insights in parallel
  const campaignsUrl = `${META_BASE}/act_${accountId}/campaigns?fields=id,name,objective,status,daily_budget&access_token=${encodeURIComponent(accessToken)}`
  const insightsUrl = `${META_BASE}/act_${accountId}/insights?level=campaign&date_preset=last_7d&fields=campaign_id,campaign_name,spend,impressions,clicks,ctr,cpc,cpm,frequency,reach,actions&access_token=${encodeURIComponent(accessToken)}`

  const [campaignsRaw, insightsRaw] = await Promise.all([
    safeFetch(campaignsUrl),
    safeFetch(insightsUrl),
  ])

  const campaignError = checkForApiError(campaignsRaw)
  if (campaignError === 'META_TOKEN_EXPIRED') throw new Error('Access token expired or invalid. Please update your Meta Ads credentials.')
  if (campaignError) throw new Error(`Campaigns fetch failed: ${campaignError}`)

  const insightError = checkForApiError(insightsRaw)
  if (insightError === 'META_TOKEN_EXPIRED') throw new Error('Access token expired or invalid. Please update your Meta Ads credentials.')
  if (insightError) throw new Error(`Insights fetch failed: ${insightError}`)

  // Parse campaigns
  const campaignData = (campaignsRaw as {
    data?: {
      id: string
      name: string
      objective: string
      status: string
      daily_budget?: string
    }[]
  } | null)?.data ?? []

  const campaigns: MetaCampaign[] = campaignData.map((c) => ({
    id: c.id,
    name: c.name,
    objective: c.objective,
    status: c.status,
    dailyBudgetUsd: c.daily_budget ? parseInt(c.daily_budget) / 100 : null,
  }))

  // Parse insights — actions is an array of { action_type, value }, sum all into one total
  const insightData = (insightsRaw as {
    data?: {
      campaign_id: string
      campaign_name: string
      spend: string
      impressions: string | number
      clicks: string | number
      ctr: string
      cpc: string
      cpm: string
      frequency: string
      reach: string | number
      actions?: { action_type: string; value: string }[]
    }[]
  } | null)?.data ?? []

  const insights: MetaCampaignInsight[] = insightData.map((i) => {
    const totalActions = Array.isArray(i.actions)
      ? i.actions.reduce((sum, a) => sum + parseInt(a.value || '0'), 0)
      : 0

    return {
      campaignId: i.campaign_id,
      campaignName: i.campaign_name,
      spend: parseFloat(i.spend ?? '0'),
      impressions: parseInt(String(i.impressions ?? '0')),
      clicks: parseInt(String(i.clicks ?? '0')),
      ctr: parseFloat(i.ctr ?? '0'),
      cpc: parseFloat(i.cpc ?? '0'),
      cpm: parseFloat(i.cpm ?? '0'),
      frequency: parseFloat(i.frequency ?? '0'),
      reach: parseInt(String(i.reach ?? '0')),
      totalActions,
    }
  })

  // Fetch pixels, check website HTML, and fetch analytics in parallel
  const pixelsUrl = `${META_BASE}/act_${accountId}/adspixels?fields=id,name,last_fired_time,is_unavailable&access_token=${encodeURIComponent(accessToken)}`
  const websiteUrl = requirements['website_url'] ?? ''
  const [pixelsRaw, htmlCheck, analytics] = await Promise.all([
    safeFetch(pixelsUrl),
    checkWebsiteForPixel(websiteUrl),
    fetchAnalyticsData(requirements),
  ])
  const pixelData = (pixelsRaw as { data?: { id: string; name: string; last_fired_time?: string; is_unavailable?: boolean }[] } | null)?.data ?? []

  const primaryPixel = pixelData[0] ?? null
  const lastFiredTime = primaryPixel?.last_fired_time ?? null
  const pixelStale = !lastFiredTime || (Date.now() - new Date(lastFiredTime).getTime()) > 7 * 24 * 60 * 60 * 1000

  // Check CAPI status via da_checks for the primary pixel
  let hasCapi: boolean | null = null
  if (primaryPixel) {
    const checksUrl = `${META_BASE}/${primaryPixel.id}/da_checks?checks=SERVER_API_CONFIGURED&access_token=${encodeURIComponent(accessToken)}`
    const checksRaw = await safeFetch(checksUrl)
    const checksData = (checksRaw as { data?: { check_name: string; status: string }[] } | null)?.data ?? []
    const capiCheck = checksData.find((c) => c.check_name === 'SERVER_API_CONFIGURED')
    if (capiCheck) hasCapi = capiCheck.status === 'PASS'
  }

  const tracking: MetaTrackingStatus = {
    hasPixel: pixelData.length > 0,
    pixelCount: pixelData.length,
    primaryPixelId: primaryPixel?.id ?? null,
    primaryPixelName: primaryPixel?.name ?? null,
    lastFiredTime,
    pixelStale,
    hasCapi,
    pixelInHtml: htmlCheck?.pixelInHtml ?? null,
    sdkInHtml: htmlCheck?.sdkInHtml ?? null,
  }

  // Account-level aggregates
  const totalSpend = insights.reduce((s, i) => s + i.spend, 0)
  const totalImpressions = insights.reduce((s, i) => s + i.impressions, 0)
  const totalClicks = insights.reduce((s, i) => s + i.clicks, 0)
  const totalReach = insights.reduce((s, i) => s + i.reach, 0)
  const totalActions = insights.reduce((s, i) => s + i.totalActions, 0)

  const avgCtr = totalImpressions > 0 ? (totalClicks / totalImpressions) * 100 : 0
  const avgCpc = totalClicks > 0 ? totalSpend / totalClicks : 0
  const avgCpm = totalImpressions > 0 ? (totalSpend / totalImpressions) * 1000 : 0
  const avgFrequency =
    insights.length > 0
      ? insights.reduce((s, i) => s + i.frequency, 0) / insights.length
      : 0

  return {
    brandName,
    campaigns,
    insights,
    totalSpend,
    totalImpressions,
    totalClicks,
    totalReach,
    totalActions,
    avgCtr: Math.round(avgCtr * 100) / 100,
    avgCpc: Math.round(avgCpc * 100) / 100,
    avgCpm: Math.round(avgCpm * 100) / 100,
    avgFrequency: Math.round(avgFrequency * 100) / 100,
    tracking,
    analytics,
  }
}
