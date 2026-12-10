// Tools that are parked for now: hidden from the sidebar and the Tools page, and their pages
// send people to /tools. Remove a route from this list to bring it back.
// Early-access users (lib/early-access.ts) see them as live.
export const COMING_SOON_ROUTES: readonly string[] = ['/gmail-hub', '/lead-finder', '/agents', '/leads', '/search-ai', '/engagement']

export function isComingSoon(href: string, earlyAccess = false): boolean {
  if (routeOff(href)) return true // switched off for this deployment, early access or not
  if (earlyAccess) return false
  return COMING_SOON_ROUTES.some(r => href === r || href.startsWith(r + '/'))
}

// Ask (/ask) can be the home page for early-access users: Today and Growth Path hidden from the
// sidebar, their pages sending people to /ask, logging in landing there. Off for now (11 Nov: the app
// works as before and Ask is opened from its sidebar item or by typing /ask); NEXT_PUBLIC_ASK_HOME=on brings it back.
export function askIsHome(earlyAccess: boolean): boolean {
  return !routeOff('/ask') && earlyAccess && process.env.NEXT_PUBLIC_ASK_HOME === 'on'
}

// ── Features per deployment ───────────────────────────────────────────────────────────────────
// A brand can launch with a few features and add the rest one at a time. NEXT_PUBLIC_FEATURES is a
// comma list of the ids below, e.g. "growth-path,lead-finder". Unset = everything on (GrowJin).
// A feature that's off is hidden from the sidebar and the Tools page for everyone (early access
// included), and its pages send people to the home page (middleware.ts). Settings, Tools, pricing,
// onboarding and admin are always on. Redeploy after changing it (it's baked in at build time).
export const FEATURES = {
  'growth-path': ['/dashboard'],
  'today': ['/today'],
  'ask': ['/ask'],
  'lead-finder': ['/leads', '/lead-finder'],
  'engagement': ['/engagement', '/engagement-hub'],
  'lead-agent': ['/agents/leads'],
  'search-agent': ['/agents/search'],
  'email-outreach': ['/gmail-hub'],
  'search-ai': ['/search-ai'],
  'social': ['/social'],
  'meta-ads': ['/dashboard/meta-ads'],
  'reminders': ['/reminders'],
  'analytics': ['/analytics'],
} as const satisfies Record<string, readonly string[]>

export type FeatureId = keyof typeof FEATURES

const enabledList = (process.env.NEXT_PUBLIC_FEATURES ?? '').split(',').map(s => s.trim().toLowerCase()).filter(Boolean)

export function featureOn(id: FeatureId): boolean {
  return enabledList.length === 0 || enabledList.includes(id)
}

// Which feature a page belongs to: the longest matching route wins (/dashboard/meta-ads is Meta Ads,
// not Growth Path). null = not a feature page.
export function featureOf(pathname: string): FeatureId | null {
  let best: FeatureId | null = null, len = 0
  for (const [id, routes] of Object.entries(FEATURES) as [FeatureId, readonly string[]][]) {
    for (const r of routes) {
      if ((pathname === r || pathname.startsWith(r + '/')) && r.length > len) { best = id; len = r.length }
    }
  }
  return best
}

export function routeOff(pathname: string): boolean {
  if (enabledList.length === 0) return false
  // /agents is the agents overview: there while either agent is on
  if (pathname === '/agents') return !featureOn('lead-agent') && !featureOn('search-agent')
  const id = featureOf(pathname)
  return id !== null && !featureOn(id)
}

// Where to land when the usual home page is switched off.
export function homePath(): string {
  for (const r of ['/today', '/dashboard', '/ask']) if (!routeOff(r)) return r
  for (const id of enabledList) {
    const routes = FEATURES[id as FeatureId]
    if (routes) return routes[0]
  }
  return '/settings'
}
