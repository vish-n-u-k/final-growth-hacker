'use client'

// "I do this myself": one switch per area the owner handles outside GrowJin. While on, GrowJin
// stops asking for it on Today, in the daily email and in Claude's daily tasks
// (lib/daily/done-elsewhere.ts). Used in Settings → Account and Today's Settings.

import { useEffect, useState } from 'react'
import { AREA_TEXT, ELSEWHERE_AREAS, type DoneElsewhere, type ElsewhereArea } from '@/lib/daily/done-elsewhere'
import { BRAND } from '@/lib/brand'

type Length = 'open' | '14' | '30'
const LENGTHS: { v: Length; label: string }[] = [
  { v: 'open', label: 'until I turn it back on' },
  { v: '14', label: 'for 2 weeks' },
  { v: '30', label: 'for a month' },
]

const untilFor = (len: Length) => len === 'open' ? null : new Date(Date.now() + Number(len) * 864e5).toISOString().slice(0, 10)
const fmt = (d: string) => new Date(`${d}T00:00:00Z`).toLocaleDateString([], { day: 'numeric', month: 'short', timeZone: 'UTC' })

export default function DoneElsewhereToggles() {
  const [state, setState] = useState<DoneElsewhere | null>(null)
  const [saving, setSaving] = useState<ElsewhereArea | null>(null)
  const [error, setError] = useState(false)

  useEffect(() => {
    fetch('/api/today/done-elsewhere').then(r => r.ok ? r.json() : null)
      .then(d => setState(d?.doneElsewhere ?? {}))
      .catch(() => setState({}))
  }, [])

  async function save(area: ElsewhereArea, on: boolean, len: Length = 'open') {
    setSaving(area)
    setError(false)
    try {
      const res = await fetch('/api/today/done-elsewhere', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ area, on, until: untilFor(len) }),
      })
      if (!res.ok) throw new Error()
      setState((await res.json()).doneElsewhere)
    } catch {
      setError(true)
    } finally {
      setSaving(null)
    }
  }

  const today = new Date().toISOString().slice(0, 10)

  return (
    <div className="dx">
      <div className="dx-title">Things I do myself</div>
      <div className="dx-sub">Doing these in another tool? Switch them on and {BRAND.name} stops reminding you about them on Today and in the daily email.</div>
      <ul className="dx-list">
        {ELSEWHERE_AREAS.map(area => {
          const p = state?.[area]
          const on = !!p && (!p.until || p.until >= today)
          return (
            <li key={area} className="dx-row">
              <div className="dx-text">
                <div className="dx-label">{AREA_TEXT[area].label}</div>
                <div className="dx-hint">
                  {on
                    ? <>No reminders {p!.until ? `until ${fmt(p!.until)}` : 'until you turn this off'}.{' '}
                        {!p!.until && <select className="dx-len" aria-label="For how long" value="open" disabled={saving === area}
                          onChange={e => save(area, true, e.target.value as Length)}>
                          {LENGTHS.map(l => <option key={l.v} value={l.v}>{l.v === 'open' ? 'Change…' : l.label}</option>)}
                        </select>}
                      </>
                    : <>Hides {AREA_TEXT[area].hides}.</>}
                </div>
              </div>
              <button
                type="button" role="switch" aria-checked={on} aria-label={`I do ${AREA_TEXT[area].label.toLowerCase()} myself`}
                disabled={!state || saving === area}
                className={`dx-switch${on ? ' is-on' : ''}`} onClick={() => save(area, !on)}
              ><span className="dx-knob" /></button>
            </li>
          )
        })}
      </ul>
      {error && <p className="dx-err" role="status">Couldn’t save that. Check your connection and try again.</p>}
      <style>{CSS}</style>
    </div>
  )
}

const CSS = `
.dx { display: flex; flex-direction: column; gap: 4px; }
.dx-title { font-size: 13.5px; font-weight: 600; color: var(--text); }
.dx-sub { font-size: 12px; color: var(--text-faint); }
.dx-list { list-style: none; margin: 8px 0 0; padding: 0; display: flex; flex-direction: column; gap: 10px; }
.dx-row { display: flex; align-items: center; gap: 12px; }
.dx-text { flex: 1; min-width: 0; }
.dx-label { font-size: 13px; font-weight: 500; color: var(--text); }
.dx-hint { font-size: 12px; color: var(--text-faint); margin-top: 2px; }
.dx .dx-len { appearance: none; -webkit-appearance: none; width: auto; height: auto; min-height: 0; box-shadow: none; border-radius: 0; font: inherit; font-size: 12px; color: var(--text-dim); background: transparent; border: none; padding: 0; cursor: pointer; text-decoration: underline; }
.dx-switch { position: relative; flex: none; width: 36px; height: 20px; border-radius: 99px; border: none; padding: 0; cursor: pointer; background: var(--line); transition: background .2s; }
.dx-switch.is-on { background: var(--text-dim); }
.dx-switch:disabled { cursor: default; opacity: .6; }
.dx-switch:focus-visible { outline: 2px solid var(--green); outline-offset: 2px; }
.dx-knob { position: absolute; top: 2px; left: 2px; width: 16px; height: 16px; border-radius: 50%; background: #fff; box-shadow: 0 1px 3px rgba(0,0,0,.25); transition: left .2s; }
.dx-switch.is-on .dx-knob { left: 18px; }
.dx-err { margin: 4px 0 0; font-size: 12px; color: #dc2626; }
`
