// The app's name, address, logo and main colour. One codebase runs more than one brand: each
// deployment sets these in its environment, and anything left unset falls back to GrowJin.
// NEXT_PUBLIC_ so the browser gets the same values as the server (they're baked in at build time,
// so redeploy after changing one).
//
//   NEXT_PUBLIC_BRAND_NAME         shown everywhere the app names itself      (GrowJin)
//   NEXT_PUBLIC_BRAND_DOMAIN       links in emails, MCP URLs, docs           (growjin.com)
//   NEXT_PUBLIC_BRAND_LOGO         path under public/ or a full URL          (/growjinlogo.svg)
//   NEXT_PUBLIC_BRAND_TAGLINE      the page description                       (Your road to 500 users)
//   NEXT_PUBLIC_BRAND_COLOR        the "next step" green in dark mode         (unset: globals.css)
//   NEXT_PUBLIC_BRAND_COLOR_LIGHT  the same in light mode                     (unset: BRAND_COLOR)

const env = (v: string | undefined) => (v && v.trim()) || ''

export const BRAND = {
  name: env(process.env.NEXT_PUBLIC_BRAND_NAME) || 'GrowJin',
  domain: env(process.env.NEXT_PUBLIC_BRAND_DOMAIN) || 'growjin.com',
  logo: env(process.env.NEXT_PUBLIC_BRAND_LOGO) || '/growjinlogo.svg',
  tagline: env(process.env.NEXT_PUBLIC_BRAND_TAGLINE) || 'Your road to 500 users',
  color: env(process.env.NEXT_PUBLIC_BRAND_COLOR),
  colorLight: env(process.env.NEXT_PUBLIC_BRAND_COLOR_LIGHT) || env(process.env.NEXT_PUBLIC_BRAND_COLOR),
} as const

export const BRAND_URL = `https://${BRAND.domain}`

// Doubled selectors so these win over globals.css whatever order the styles load in.
// Overrides the green tokens in globals.css when a brand colour is set; empty otherwise.
export function brandColorCss(): string {
  const ok = (c: string) => /^#[0-9a-f]{3,8}$|^(rgb|hsl|oklch)a?\([^;{}]*\)$/i.test(c)
  const rules: string[] = []
  if (BRAND.color && ok(BRAND.color)) {
    rules.push(`:root:root{--green:${BRAND.color};--green-bright:${BRAND.color};--green-glow:color-mix(in srgb,${BRAND.color} 15%,transparent)}`)
  }
  if (BRAND.colorLight && ok(BRAND.colorLight)) {
    rules.push(`html.light.light{--green:${BRAND.colorLight};--green-bright:${BRAND.colorLight};--green-glow:color-mix(in srgb,${BRAND.colorLight} 20%,transparent)}`)
  }
  return rules.join('')
}
