import { redirect } from 'next/navigation'
import { and, eq, isNotNull } from 'drizzle-orm'
import { db } from '@/lib/db'
import { modules } from '@/lib/db/schema'
import { getSessionUser, getBrandForUser, getAccessCached } from '@/lib/server-session'
import { hasEarlyAccess } from '@/lib/early-access'
import { askIsHome } from '@/lib/features'
import { isPathModule } from '@/lib/modules/registry'

export const dynamic = 'force-dynamic'

// Where people land after logging in (and when they open the app): users with an analysed
// roadmap go to Today. Until at least one Growth Path module has been analysed they go to Growth Path,
// which starts Foundation (and sends anyone who hasn't finished onboarding there). Today is a Pro tool,
// so Free users land on Growth Path instead of an upgrade screen.
export default async function Start() {
  const user = await getSessionUser()
  if (!user) redirect('/login')
  const brand = await getBrandForUser(user.id)
  if (!brand) redirect('/onboarding')
  // Ask is home for early-access users (lib/features.ts)
  if (askIsHome(await hasEarlyAccess(user.email))) redirect('/ask')
  const [analysed, access] = await Promise.all([
    db.select({ type: modules.type }).from(modules)
      .where(and(eq(modules.brandId, brand.id), isNotNull(modules.lastAnalyzedAt))),
    getAccessCached(brand.id, user.email),
  ])
  // Tools and internal modules (Meta Ads, Outreach, Growth Stage) aren't part of the roadmap
  const roadmapAnalysed = analysed.some(m => isPathModule(m.type))
  redirect(roadmapAnalysed && access.pro ? '/today' : '/dashboard')
}
