import { redirect } from 'next/navigation'
import { eq } from 'drizzle-orm'
import { db } from '@/lib/db'
import { modules } from '@/lib/db/schema'
import { getSessionUser, getBrandForUser, getAccessCached } from '@/lib/server-session'
import { hasEarlyAccess } from '@/lib/early-access'
import { askIsHome } from '@/lib/features'
import { isPathModule, MODULE_MAP } from '@/lib/modules/registry'

export const dynamic = 'force-dynamic'

// Where people land after logging in (and when they open the app): users whose whole
// roadmap has been analysed go to Today. While any step is still not analysed they go to Growth Path,
// which starts Foundation on a first visit (and sends anyone who hasn't finished onboarding there). Today is a Pro tool,
// so Free users land on Growth Path instead of an upgrade screen.
export default async function Start() {
  const user = await getSessionUser()
  if (!user) redirect('/login')
  const brand = await getBrandForUser(user.id)
  if (!brand) redirect('/onboarding')
  // Ask is home for early-access users (lib/features.ts)
  if (askIsHome(await hasEarlyAccess(user.email))) redirect('/ask')
  const [rows, access] = await Promise.all([
    db.select({ type: modules.type, status: modules.status, lastAnalyzedAt: modules.lastAnalyzedAt })
      .from(modules).where(eq(modules.brandId, brand.id)),
    getAccessCached(brand.id, user.email),
  ])
  // The roadmap's steps for this brand (the same ones the sidebar locks in order): not tools or internal
  // modules, not steps that don't apply to this kind of business, not coming-soon ones
  const steps = rows.filter(m => isPathModule(m.type) && m.status !== 'not-applicable' && !MODULE_MAP[m.type].comingSoon)
  const roadmapAnalysed = steps.length > 0 && steps.every(m => m.lastAnalyzedAt)
  redirect(roadmapAnalysed && access.pro ? '/today' : '/dashboard')
}
