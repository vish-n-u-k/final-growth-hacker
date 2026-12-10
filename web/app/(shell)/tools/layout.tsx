import ProGate from '@/components/ProGate'
import { BRAND } from '@/lib/brand'

export default function Layout({ children }: { children: React.ReactNode }) {
  return <ProGate feature="Tools" blurb={`The full ${BRAND.name} toolset — outreach, social, leads and more.`}>{children}</ProGate>
}
