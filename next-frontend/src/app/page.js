import Link from 'next/link';
import { Panel } from '../components/panel.jsx';
export default function Home() {
  return <main className="mx-auto max-w-4xl px-5 py-12 sm:px-8">
    <header className="mb-8 flex items-center gap-3"><img src="/bluecode-logo.png" alt="" width="40" height="40"/><div><h1 className="text-xl font-bold">BlueCode OS</h1><p className="text-sm text-muted">Founder workspace</p></div></header>
    <Panel><p className="mb-3 text-sm font-semibold text-brand">NX-01 · Passive foundation</p><h2 className="mb-3 text-2xl font-bold">Next.js migration</h2><p className="mb-6 text-muted">Live API access is disabled. Founder workflows will be migrated in subsequent checkpoints.</p><Link className="inline-flex rounded-lg bg-brand px-4 py-3 text-sm font-semibold text-white hover:bg-brand-dark" href="/dashboard">Open workspace foundation</Link></Panel>
  </main>;
}
