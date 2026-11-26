import { NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { db } from '@/lib/db'
import { brands } from '@/lib/db/schema'
import { eq } from 'drizzle-orm'
import { ELSEWHERE_AREAS, type ElsewhereArea } from '@/lib/daily/done-elsewhere'
import { getDoneElsewhere, setDoneElsewhere } from '@/lib/daily/done-elsewhere-store'

export const dynamic = 'force-dynamic'

async function brandId() {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return null
  const [brand] = await db.select({ id: brands.id }).from(brands).where(eq(brands.userId, user.id)).limit(1)
  return brand?.id ?? null
}

/** Areas the owner does outside GrowJin: { blog: { since, until }, … } */
export async function GET() {
  const id = await brandId()
  if (!id) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  return NextResponse.json({ doneElsewhere: await getDoneElsewhere(id) })
}

/** Body { area, on, until? } — until is YYYY-MM-DD (last paused day) or null for "until I turn it back on". */
export async function POST(request: Request) {
  const id = await brandId()
  if (!id) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  const body = await request.json().catch(() => null) as { area?: string; on?: unknown; until?: unknown } | null
  const area = body?.area as ElsewhereArea
  if (!ELSEWHERE_AREAS.includes(area) || typeof body?.on !== 'boolean') {
    return NextResponse.json({ error: 'Send { area: blog | outreach | social, on: true | false }' }, { status: 400 })
  }
  const until = typeof body.until === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(body.until) ? body.until : null
  return NextResponse.json({ doneElsewhere: await setDoneElsewhere(id, area, body.on, until) })
}
