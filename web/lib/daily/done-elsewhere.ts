// "I do this myself": areas the owner handles outside GrowJin (their own blog tool, their own
// outreach app…). While an area is paused, GrowJin stops nagging about it: its tasks leave Today,
// the daily email and the MCP's get_today_tasks, and its recurring reminders leave the daily email.
// Nothing is deleted: turning the area back on brings the tasks back. Replies to emails GrowJin
// sent are never hidden (someone wrote back).
//
// Stored per brand in signal_snapshots, key 'done-elsewhere' (done-elsewhere-store.ts). This file
// has no server imports, so the Settings switch can use it.

export const ELSEWHERE_AREAS = ['blog', 'outreach', 'social'] as const
export type ElsewhereArea = typeof ELSEWHERE_AREAS[number]

export const AREA_TEXT: Record<ElsewhereArea, { label: string; hides: string }> = {
  blog: { label: 'Blog posts', hides: '“Publish a blog post”, blog drafts waiting and the weekly blog reminder' },
  outreach: { label: 'Outreach emails', hides: '“Send outreach emails”, emails waiting for your OK and sites to pitch' },
  social: { label: 'Social posts', hides: '“Post on social media today”' },
}

// until: YYYY-MM-DD (the last paused day), or null = until turned back on
export type DoneElsewhere = Partial<Record<ElsewhereArea, { since: string; until: string | null }>>

const today = () => new Date().toISOString().slice(0, 10)

/** Areas paused today (a dated pause ends after its last day). */
export function pausedAreas(d: DoneElsewhere, on = today()): Set<ElsewhereArea> {
  const out = new Set<ElsewhereArea>()
  for (const a of ELSEWHERE_AREAS) {
    const p = d[a]
    if (p && (!p.until || p.until >= on)) out.add(a)
  }
  return out
}

/** The area a Today task / signal belongs to, by its source and key. Replies are never an area. */
export function areaOfSignal(source: string, key: string): ElsewhereArea | null {
  if (key === 'blog-weekly' || key.startsWith('blog-query:')) return 'blog'
  if (source === 'search-agent' && key.startsWith('draft:')) return 'blog'
  if (key === 'outreach-batch') return 'outreach'
  if (source === 'lead-agent' && key === 'approvals') return 'outreach'
  if (source === 'search-agent' && key === 'links') return 'outreach'
  if (key === 'social-post') return 'social'
  return null
}

/** The area a recurring reminder belongs to, by its category. */
export function areaOfReminder(category: string): ElsewhereArea | null {
  if (category === 'audit:blog-post') return 'blog'
  return null
}
