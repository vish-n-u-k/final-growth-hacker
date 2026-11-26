import { getSnapshot, saveSnapshot } from '@/lib/signals'
import type { DoneElsewhere, ElsewhereArea } from './done-elsewhere'

const KEY = 'done-elsewhere'
const today = () => new Date().toISOString().slice(0, 10)

export async function getDoneElsewhere(brandId: string): Promise<DoneElsewhere> {
  return (await getSnapshot<DoneElsewhere>(brandId, KEY).catch(() => null)) ?? {}
}

export async function setDoneElsewhere(brandId: string, area: ElsewhereArea, on: boolean, until: string | null = null): Promise<DoneElsewhere> {
  const cur = await getDoneElsewhere(brandId)
  const next: DoneElsewhere = { ...cur }
  if (on) next[area] = { since: cur[area]?.since ?? today(), until }
  else delete next[area]
  await saveSnapshot(brandId, KEY, next)
  return next
}
