
import { useState } from 'react'
import { resetAllBillMateData } from '../../services/resetService'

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

interface SettingsPageProps {
  nightMode: boolean
  onNightModeChange: (enabled: boolean) => void
  neonColor: NeonColor
  onNeonColorChange: (color: NeonColor) => void
}


const neonOptions: {
  value: NeonColor
  label: string
  hex: string
  description: string
}[] = [
  {
    value: 'green',
    label: 'Neon Green',
    hex: '#b7ff35',
    description: 'Cyber green'
  },
  {
    value: 'cyan',
    label: 'Electric Cyan',
    hex: '#22d3ee',
    description: 'Futuristic blue'
  },
  {
    value: 'purple',
    label: 'Neon Purple',
    hex: '#c084fc',
    description: 'Ultra violet'
  },
  {
    value: 'pink',
    label: 'Hot Pink',
    hex: '#f472b6',
    description: 'Neon pink'
  },
  {
    value: 'orange',
    label: 'Cyber Orange',
    hex: '#fb923c',
    description: 'Electric orange'
  },
  {
    value: 'blue',
    label: 'Electric Blue',
    hex: '#3b82f6',
    description: 'Bright electric blue'
  },
  {
    value: 'red',
    label: 'Neon Red',
    hex: '#ef4444',
    description: 'Bold crimson'
  },
  {
    value: 'yellow',
    label: 'Laser Yellow',
    hex: '#facc15',
    description: 'Bright golden yellow'
  },
  {
    value: 'lime',
    label: 'Acid Lime',
    hex: '#84cc16',
    description: 'Vivid lime'
  },
  {
    value: 'teal',
    label: 'Neon Teal',
    hex: '#14b8a6',
    description: 'Tropical teal'
  },
  {
    value: 'indigo',
    label: 'Electric Indigo',
    hex: '#6366f1',
    description: 'Deep electric violet-blue'
  },
  {
    value: 'magenta',
    label: 'Neon Magenta',
    hex: '#e879f9',
    description: 'Vivid magenta'
  }
]


export default function SettingsPage({
  nightMode,
  onNightModeChange,
  neonColor,
  onNeonColorChange
}: SettingsPageProps) {
  const [showResetConfirmation, setShowResetConfirmation] = useState(false)
  const [confirmationText, setConfirmationText] = useState('')
  const [resetting, setResetting] = useState(false)
  const [resetError, setResetError] = useState('')

  const selectedOption =
    neonOptions.find(option => option.value === neonColor) ??
    neonOptions[0]

  const canReset = confirmationText.trim() === 'RESET'

  function closeResetConfirmation() {
    if (resetting) return

    setShowResetConfirmation(false)
    setConfirmationText('')
    setResetError('')
  }

  async function handleReset() {
    if (!canReset || resetting) return

    try {
      setResetting(true)
      setResetError('')

      await resetAllBillMateData()

      // Reload the application so all pages show the empty database.
      // Appearance settings are preserved.
      window.location.reload()
    } catch (error) {
      setResetError(
        error instanceof Error
          ? error.message
          : 'Unable to reset BillMate data.'
      )
      setResetting(false)
    }
  }

  return (
    <div className="max-w-3xl space-y-6">
      <div>
        <h2 className="text-2xl font-bold text-slate-900">
          Settings
        </h2>

        <p className="mt-1 text-sm text-slate-500">
          Customize and manage your BillMate application.
        </p>
      </div>

      {/* Appearance settings */}
      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <div className="flex items-center justify-between gap-4">
          <div>
            <h3 className="font-semibold text-slate-900">
              Night Mode
            </h3>

            <p className="mt-1 text-sm text-slate-500">
              Switch between light and dark appearance.
            </p>
          </div>

          <button
            type="button"
            role="switch"
            aria-label="Night Mode"
            aria-checked={nightMode}
            onClick={() => onNightModeChange(!nightMode)}
            className="relative h-7 w-12 shrink-0 rounded-full transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2"
            style={{
              backgroundColor: nightMode
                ? selectedOption.hex
                : '#cbd5e1'
            }}
          >
            <span
              className={`absolute top-1 h-5 w-5 rounded-full bg-white shadow-md transition-all duration-200 ${
                nightMode ? 'left-6' : 'left-1'
              }`}
            />
          </button>
        </div>

        {/* Neon color selection */}
        <div className="mt-6 border-t border-slate-200 pt-5">
          <h3 className="font-semibold text-slate-900">
            Neon Accent Color
          </h3>

          <p className="mt-1 text-sm text-slate-500">
            Choose the accent color used throughout Night Mode.
          </p>

          <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
            {neonOptions.map(option => {
              const isSelected = neonColor === option.value

              return (
                <button
                  key={option.value}
                  type="button"
                  aria-pressed={isSelected}
                  onClick={() => onNeonColorChange(option.value)}
                  className={`flex items-center gap-3 rounded-xl border p-3 text-left transition-colors ${
                    isSelected
                      ? 'border-slate-900 bg-slate-50 ring-1 ring-slate-900'
                      : 'border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  <span
                    className="h-8 w-8 shrink-0 rounded-full shadow-sm"
                    style={{ backgroundColor: option.hex }}
                  />

                  <span className="min-w-0 flex-1">
                    <span className="block text-sm font-semibold text-slate-900">
                      {option.label}
                    </span>

                    <span className="block text-xs text-slate-500">
                      {option.description}
                    </span>
                  </span>

                  {isSelected && (
                    <svg
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2.5"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      className="h-5 w-5 shrink-0 text-emerald-600"
                      aria-label="Selected"
                    >
                      <path d="m5 12 4 4L19 6" />
                    </svg>
                  )}
                </button>
              )
            })}
          </div>
        </div>
      </section>

      {/* Theme preview */}
      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <h3 className="font-semibold text-slate-900">
          Theme Preview
        </h3>

        <div
          className="mt-4 overflow-hidden rounded-xl border p-4"
          style={{
            backgroundColor: nightMode ? '#050805' : '#f8fafc',
            borderColor: nightMode ? '#263a29' : '#e2e8f0'
          }}
        >
          <div className="flex items-center justify-between gap-3">
            <div>
              <p
                className="text-lg font-bold"
                style={{
                  color: nightMode ? '#edffe9' : '#0f172a'
                }}
              >
                BillMate
              </p>

              <p
                className="mt-1 text-xs"
                style={{
                  color: nightMode ? '#91a88d' : '#64748b'
                }}
              >
                Personal Bill Tracker
              </p>
            </div>

            <span
              className="rounded-lg px-3 py-2 text-xs font-bold"
              style={{
                backgroundColor: nightMode
                  ? selectedOption.hex
                  : '#0f172a',
                color: nightMode ? '#061006' : '#ffffff'
              }}
            >
              {nightMode ? selectedOption.label.toUpperCase() : 'LIGHT MODE'}
            </span>
          </div>

          <div
            className="mt-4 rounded-lg border p-4"
            style={{
              backgroundColor: nightMode ? '#0d140e' : '#ffffff',
              borderColor: nightMode ? '#263a29' : '#e2e8f0'
            }}
          >
            <p
              className="text-xs"
              style={{
                color: nightMode ? '#91a88d' : '#64748b'
              }}
            >
              Outstanding Balance
            </p>

            <p
              className="mt-2 text-2xl font-bold"
              style={{
                color: nightMode ? selectedOption.hex : '#0f172a'
              }}
            >
              ₱25,000.00
            </p>

            <button
              type="button"
              className="mt-4 rounded-lg px-4 py-2 text-xs font-bold"
              style={{
                backgroundColor: nightMode
                  ? selectedOption.hex
                  : '#0f172a',
                color: nightMode ? '#061006' : '#ffffff'
              }}
            >
              SAMPLE ACTION
            </button>
          </div>
        </div>

        <p className="mt-3 text-xs text-slate-500">
          Your selected appearance and neon color are saved on this device.
        </p>
      </section>

      {/* Data management */}
      <section className="rounded-2xl border border-red-200 bg-white p-5 shadow-sm">
        <div className="flex items-start gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-red-50 text-red-600">
            <svg
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.8"
              strokeLinecap="round"
              strokeLinejoin="round"
              className="h-5 w-5"
              aria-hidden="true"
            >
              <path d="M3 6h18" />
              <path d="M8 6V4h8v2" />
              <path d="m19 6-1 14H6L5 6" />
              <path d="M10 11v5M14 11v5" />
            </svg>
          </div>

          <div className="min-w-0 flex-1">
            <h3 className="font-semibold text-slate-900">
              Reset All Data
            </h3>

            <p className="mt-1 text-sm text-slate-500">
              Permanently remove all people, payable agreements,
              installments, and payment history from this device.
            </p>

            <ul className="mt-3 list-disc space-y-1 pl-5 text-xs text-slate-500">
              <li>Archived agreements in Trash will also be removed.</li>
              <li>Payment records and reversal history will be deleted.</li>
              <li>Night Mode and neon color preferences will be preserved.</li>
              <li>Exported JSON backup files outside BillMate are not affected.</li>
            </ul>

            <button
              type="button"
              onClick={() => {
                setConfirmationText('')
                setResetError('')
                setShowResetConfirmation(true)
              }}
              className="mt-4 rounded-lg border border-red-300 bg-red-50 px-4 py-2.5 text-sm font-semibold text-red-700 hover:bg-red-100"
            >
              Reset All Data
            </button>
          </div>
        </div>
      </section>

      {/* About */}
      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <h3 className="font-semibold text-slate-900">
          About BillMate
        </h3>

        <p className="mt-2 text-sm text-slate-500">
          Personal bill and receivables tracker.
        </p>

        <p className="mt-2 text-xs text-slate-400">
          Local storage · Offline capable · PHP currency
        </p>
      </section>

      {/* Reset confirmation dialog */}
      {showResetConfirmation && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center overflow-y-auto bg-black/70 p-4">
          <section
            role="dialog"
            aria-modal="true"
            aria-labelledby="reset-dialog-title"
            className="my-auto w-full max-w-md rounded-2xl border border-red-200 bg-white p-5 shadow-2xl"
          >
            <div className="flex items-center gap-3">
              <div className="flex h-11 w-11 items-center justify-center rounded-full bg-red-50 text-red-600">
                <svg
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.8"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  className="h-6 w-6"
                  aria-hidden="true"
                >
                  <path d="M12 9v4" />
                  <path d="M12 17h.01" />
                  <path d="M10.3 3.9 2.7 17a2 2 0 0 0 1.7 3h15.2a2 2 0 0 0 1.7-3l-7.6-13.1a2 2 0 0 0-3.4 0Z" />
                </svg>
              </div>

              <div>
                <h3
                  id="reset-dialog-title"
                  className="text-lg font-bold text-slate-900"
                >
                  Reset all BillMate data?
                </h3>

                <p className="text-xs text-red-600">
                  This action cannot be undone.
                </p>
              </div>
            </div>

            <div className="mt-4 rounded-lg bg-red-50 p-3">
              <p className="text-sm font-semibold text-red-800">
                The following data will be permanently deleted:
              </p>

              <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-red-700">
                <li>All people</li>
                <li>All active and archived payable agreements</li>
                <li>All installments</li>
                <li>All payments, reversals, and transaction history</li>
              </ul>
            </div>

            <p className="mt-4 text-sm text-slate-600">
              Please make sure you have exported a backup before continuing.
            </p>

            <div className="mt-4">
              <label
                htmlFor="reset-confirmation"
                className="mb-2 block text-sm font-semibold text-slate-700"
              >
                Type RESET to confirm
              </label>

              <input
                id="reset-confirmation"
                type="text"
                autoComplete="off"
                spellCheck={false}
                value={confirmationText}
                onChange={event => {
                  setConfirmationText(event.target.value)
                  setResetError('')
                }}
                placeholder="Type RESET"
                disabled={resetting}
                className="w-full rounded-lg border border-slate-300 px-3 py-3 text-sm"
              />
            </div>

            {resetError && (
              <p className="mt-3 rounded-lg bg-red-50 p-3 text-sm text-red-700">
                {resetError}
              </p>
            )}

            <div className="mt-5 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              <button
                type="button"
                onClick={closeResetConfirmation}
                disabled={resetting}
                className="rounded-lg border border-slate-300 px-4 py-2.5 text-sm font-semibold text-slate-600 hover:bg-slate-50 disabled:opacity-50"
              >
                Cancel
              </button>

              <button
                type="button"
                onClick={() => void handleReset()}
                disabled={!canReset || resetting}
                className="rounded-lg bg-red-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-red-700 disabled:cursor-not-allowed disabled:opacity-40"
              >
                {resetting ? 'Resetting...' : 'Permanently Reset Data'}
              </button>
            </div>
          </section>
        </div>
      )}
    </div>
  )
}
