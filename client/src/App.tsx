
import { useCallback, useEffect, useState } from 'react'

import {
  LayoutDashboard,
  Users,
  HandCoins,
  ClipboardList,
  CalendarDays,
  Wallet,
  Download,
  Trash2,
  Settings,
  RefreshCw,
  Menu,
  X
} from 'lucide-react'

import {
  getDashboardSummary,
  type DashboardSummary
} from './services/dashboardService'

import { formatPeso } from './utils/currency'
import PeoplePage from './pages/People/PeoplePage'
import BackupPage from './pages/Backup/BackupPage'
import PayablesPage from './pages/Payables/PayablesPage'
import TrashPage from './pages/Trash/TrashPage'
import PayableSummaryPage from './pages/PayableSummary/PayableSummaryPage'
import { purgeExpiredTrash } from './services/payableManagementService'
import PaymentsPage from './pages/Payments/PaymentsPage'
import CalendarPage from './pages/Calendar/CalendarPage'
import SettingsPage from './pages/Settings/SettingsPage'
import SharedSummaryPage from './pages/SharedSummary/SharedSummaryPage'
import { startAutoShareSync } from './services/autoShareSyncService'

type Page =
  | 'Dashboard'
  | 'People'
  | 'Payables'
  | 'PayableSummary'
  | 'Calendar'
  | 'Payments'
  | 'Backup'
  | 'Trash'
  | 'Settings'

interface SummaryCardProps {
  title: string
  amount: number
  description: string
  color: string
}

function SummaryCard({
  title,
  amount,
  description,
  color
}: SummaryCardProps) {
  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
      <p className="text-sm font-medium text-slate-500">
        {title}
      </p>

      <p className={`mt-3 text-2xl font-bold ${color}`}>
        {formatPeso(amount)}
      </p>

      <p className="mt-2 text-xs text-slate-400">
        {description}
      </p>
    </div>
  )
}

function getInitialNightMode(): boolean {
  try {
    return localStorage.getItem('billmate_night_mode') === 'true'
  } catch {
    return false
  }
}

type NeonColor =
  | 'green'
  | 'cyan'
  | 'purple'
  | 'pink'
  | 'orange'
  | 'blue'
  | 'red'
  | 'yellow'
  | 'lime'
  | 'teal'
  | 'indigo'
  | 'magenta'

function getInitialNeonColor(): NeonColor {
  try {
    const saved = localStorage.getItem('billmate_neon_color')

    if (
      saved === 'green' ||
      saved === 'cyan' ||
      saved === 'purple' ||
      saved === 'pink' ||
      saved === 'orange' ||
      saved === 'blue' ||
      saved === 'red' ||
      saved === 'yellow' ||
      saved === 'lime' ||
      saved === 'teal' ||
      saved === 'indigo' ||
      saved === 'magenta'
    ) {
      return saved
    }
  } catch {
    // Use default color if local storage is unavailable.
  }

  return 'green'
}

function App() {
  const [activePage, setActivePage] = useState<Page>('Dashboard')

  const [summary, setSummary] = useState<DashboardSummary | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [nightMode, setNightMode] = useState(getInitialNightMode)
  const [neonColor, setNeonColor] =
    useState<NeonColor>(getInitialNeonColor)

  const loadDashboard = useCallback(async () => {
    try {
      setLoading(true)
      setError(null)

      const result = await getDashboardSummary()
      setSummary(result)
    } catch {
      setError('Unable to load dashboard data.')
    } finally {
      setLoading(false)
    }
  }, [])

  const [shareToken] = useState<string | null>(() => {
    const params = new URLSearchParams(window.location.search)
    return params.get('share')
  })

  const [mobileMenuOpen, setMobileMenuOpen] = useState(false)

  useEffect(() => {
    document.documentElement.classList.toggle('night-mode', nightMode)

    try {
      localStorage.setItem('billmate_night_mode', String(nightMode))
    } catch {
      // The current theme remains active for this session.
    }
  }, [nightMode])

  useEffect(() => {
    if (!shareToken && activePage === 'Dashboard') {
      void loadDashboard()
    }
  }, [shareToken, activePage, loadDashboard])

  useEffect(() => {
    if (shareToken) return

    void purgeExpiredTrash().catch(() => {
      // Trash cleanup will be attempted again the next time the app opens.
    })
  }, [shareToken])

  useEffect(() => {
    if (shareToken) return

    return startAutoShareSync()
  }, [shareToken])

  useEffect(() => {
    const root = document.documentElement

    root.classList.toggle('night-mode', nightMode)
    root.dataset.neonColor = neonColor

    try {
      localStorage.setItem('billmate_night_mode', String(nightMode))
      localStorage.setItem('billmate_neon_color', neonColor)
    } catch {
      // The selected appearance remains active for this session.
    }
  }, [nightMode, neonColor])

  const today = new Date().toLocaleDateString('en-PH', {
    year: 'numeric',
    month: 'long',
    day: 'numeric'
  })

  const navButtonClass = (page: Page) =>
  `flex shrink-0 items-center gap-2 rounded-xl px-3 py-2.5 text-sm font-medium transition-all ${
    activePage === page
      ? 'bg-slate-900 text-white shadow-sm night-mode:bg-white night-mode:text-slate-900'
      : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900 night-mode:text-slate-300 night-mode:hover:bg-slate-800 night-mode:hover:text-white'
  }`

  if (shareToken) {
    return (
      <SharedSummaryPage
        token={shareToken}
        nightMode={nightMode}
        onNightModeChange={setNightMode}
      />
    )
  }

  return (
    <div className="min-h-screen bg-slate-50">
    <header className="sticky top-0 z-40 border-b border-slate-200 text-slate-900 backdrop-blur night-mode:border-slate-700 night-mode:bg-slate-900/95 night-mode:text-white">
      <div className="mx-auto max-w-7xl px-4 py-3 sm:px-6 lg:px-8">

        {/* Top bar */}
        <div className="flex items-center justify-between gap-3">

          {/* Brand */}
          <div className="flex min-w-0 items-center gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-slate-900 text-white">
              <Wallet size={22} />
            </div>

            <div>
              <h1 className="text-xl font-bold tracking-tight text-slate-900 night-mode:text-white">
                Bayadesu
              </h1>
              <p className="hidden text-xs text-slate-500 night-mode:text-slate-400 sm:block">
                Personal Bill Tracker
              </p>
            </div>
          </div>

          {/* Desktop utility actions */}
          <div className="hidden items-center gap-2 sm:flex">

            {activePage === 'Dashboard' && (
              <button
                type="button"
                onClick={() => void loadDashboard()}
                disabled={loading}
                title="Refresh dashboard"
                aria-label="Refresh dashboard"
                className="flex h-10 items-center gap-2 rounded-xl bg-slate-900 px-4 text-sm font-medium text-white transition hover:bg-slate-700 disabled:opacity-50"
              >
                <RefreshCw
                  size={16}
                  className={loading ? 'animate-spin' : ''}
                />
                Refresh
              </button>
            )}

            <button
              type="button"
              onClick={() => setActivePage('Backup')}
              title="Backup"
              aria-label="Backup"
              className={`flex h-10 w-10 items-center justify-center rounded-xl transition ${
                activePage === 'Backup'
                  ? 'bg-slate-900 text-white'
                  : 'text-slate-600 hover:bg-slate-100'
              }`}
            >
              <Download size={19} />
            </button>

            <button
              type="button"
              onClick={() => setActivePage('Trash')}
              title="Trash"
              aria-label="Trash"
              className={`flex h-10 w-10 items-center justify-center rounded-xl transition ${
                activePage === 'Trash'
                  ? 'bg-slate-900 text-white'
                  : 'text-slate-600 hover:bg-slate-100'
              }`}
            >
              <Trash2 size={19} />
            </button>

            <button
              type="button"
              onClick={() => setActivePage('Settings')}
              title="Settings"
              aria-label="Settings"
              className={`flex h-10 w-10 items-center justify-center rounded-xl transition ${
                activePage === 'Settings'
                  ? 'bg-slate-900 text-white'
                  : 'text-slate-600 hover:bg-slate-100'
              }`}
            >
              <Settings size={19} />
            </button>
          </div>

          {/* Mobile menu button */}
          <button
            type="button"
            onClick={() => setMobileMenuOpen(previous => !previous)}
            aria-label={mobileMenuOpen ? 'Close navigation menu' : 'Open navigation menu'}
            aria-expanded={mobileMenuOpen}
            className="flex h-10 w-10 items-center justify-center rounded-xl text-slate-700 hover:bg-slate-100 sm:hidden"
          >
            {mobileMenuOpen ? <X size={21} /> : <Menu size={21} />}
          </button>
        </div>

        {/* Main navigation */}
        <nav className="mt-4 hidden items-center gap-2 overflow-x-auto pb-1 sm:flex">

          <button
            type="button"
            onClick={() => setActivePage('Dashboard')}
            className={navButtonClass('Dashboard')}
          >
            <LayoutDashboard size={17} />
            Dashboard
          </button>

          <button
            type="button"
            onClick={() => setActivePage('People')}
            className={navButtonClass('People')}
          >
            <Users size={17} />
            People
          </button>

          <button
            type="button"
            onClick={() => setActivePage('Payables')}
            className={navButtonClass('Payables')}
          >
            <HandCoins size={17} />
            Payables
          </button>

          <button
            type="button"
            onClick={() => setActivePage('PayableSummary')}
            className={navButtonClass('PayableSummary')}
          >
            <ClipboardList size={17} />
            Summary
          </button>

          <button
            type="button"
            onClick={() => setActivePage('Calendar')}
            className={navButtonClass('Calendar')}
          >
            <CalendarDays size={17} />
            Calendar
          </button>

          <button
            type="button"
            onClick={() => setActivePage('Payments')}
            className={navButtonClass('Payments')}
          >
            <Wallet size={17} />
            Payments
          </button>
        </nav>

        {/* Mobile navigation */}
        {mobileMenuOpen && (
          <div className="mt-4 border-t border-slate-200 pt-3 night-mode:border-slate-700 sm:hidden">
            <nav className="grid grid-cols-2 gap-2">

              {([
                ['Dashboard', LayoutDashboard],
                ['People', Users],
                ['Payables', HandCoins],
                ['PayableSummary', ClipboardList],
                ['Calendar', CalendarDays],
                ['Payments', Wallet],
                ['Backup', Download],
                ['Trash', Trash2],
                ['Settings', Settings]
              ] as const).map(([page, Icon]) => (
                <button
                  key={page}
                  type="button"
                  onClick={() => {
                    setActivePage(page)
                    setMobileMenuOpen(false)
                  }}
                  className={navButtonClass(page)}
                >
                  <Icon size={17} />
                  {page === 'PayableSummary' ? 'Summary' : page}
                </button>
              ))}

            </nav>

            {activePage === 'Dashboard' && (
              <button
                type="button"
                onClick={() => {
                  void loadDashboard()
                  setMobileMenuOpen(false)
                }}
                disabled={loading}
                className="mt-3 flex w-full items-center justify-center gap-2 rounded-xl bg-slate-900 px-4 py-3 text-sm font-medium text-white disabled:opacity-50"
              >
                <RefreshCw
                  size={16}
                  className={loading ? 'animate-spin' : ''}
                />
                Refresh Dashboard
              </button>
            )}
          </div>
        )}
      </div>
    </header>


      <main className="mx-auto max-w-6xl px-5 py-8">
        {activePage === 'Dashboard' && (
          <>
            <div className="mb-8">
              <p className="text-sm text-slate-500">{today}</p>

              <h2 className="mt-1 text-2xl font-bold text-slate-900">
                Dashboard
              </h2>

              <p className="mt-1 text-sm text-slate-500">
                Here's an overview of your receivables.
              </p>
            </div>

            {error && (
              <div className="mb-6 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">
                {error}
              </div>
            )}

            {loading && !summary ? (
              <p className="text-sm text-slate-500">
                Loading your financial summary...
              </p>
            ) : summary && (
              <>
                <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
                  <SummaryCard
                    title="Total Receivables"
                    amount={summary.totalReceivablesCents}
                    description="Total scheduled payments"
                    color="text-slate-900"
                  />

                  <SummaryCard
                    title="Collected"
                    amount={summary.collectedCents}
                    description="Payments received"
                    color="text-emerald-600"
                  />

                  <SummaryCard
                    title="Outstanding"
                    amount={summary.outstandingCents}
                    description="Remaining balances"
                    color="text-blue-600"
                  />

                  <SummaryCard
                    title="Overdue"
                    amount={summary.overdueCents}
                    description="Unpaid overdue balances"
                    color="text-red-600"
                  />
                </section>

                <section className="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <SummaryCard
                    title="Due Today"
                    amount={summary.dueTodayCents}
                    description="Payments due today"
                    color="text-amber-600"
                  />

                  <SummaryCard
                    title="Upcoming"
                    amount={summary.upcomingCents}
                    description="Future scheduled payments"
                    color="text-indigo-600"
                  />
                </section>

                {summary.totalReceivablesCents === 0 && (
                  <div className="mt-8 rounded-2xl border border-dashed border-slate-300 bg-white px-6 py-12 text-center">
                    <h3 className="text-lg font-semibold text-slate-800">
                      No payables yet
                    </h3>

                    <p className="mt-2 text-sm text-slate-500">
                      Once you add people and payment agreements,
                      your financial summary will appear here.
                    </p>
                  </div>
                )}
              </>
            )}
          </>
        )}

        {activePage === 'People' && <PeoplePage />}

        {activePage === 'Payables' && (
          <PayablesPage
            onNavigateToPeople={() => setActivePage('People')}
          />
        )}

        {activePage === 'PayableSummary' && <PayableSummaryPage />}

        {activePage === 'Calendar' && <CalendarPage />}

        {activePage === 'Payments' && <PaymentsPage />}

        {activePage === 'Backup' && <BackupPage />}

        {activePage === 'Trash' && <TrashPage />}

        {activePage === 'Settings' && (
          <SettingsPage
            nightMode={nightMode}
            onNightModeChange={setNightMode}
            neonColor={neonColor}
            onNeonColorChange={setNeonColor}
          />
        )}
      </main>

      <footer className="mx-auto max-w-6xl px-5 py-6 text-center text-xs text-slate-400">
        Bayadesu · Your personal finance tracker
      </footer>
    </div>
  )
}

export default App
