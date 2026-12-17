
import { useRef, useState } from 'react'
import {
  exportBackup,
  importBackup,
  getLastBackupDate
} from '../../services/backupService'

function formatDate(value: string | null): string {
  if (!value) return 'No backup yet'

  return new Date(value).toLocaleString('en-PH', {
    dateStyle: 'medium',
    timeStyle: 'short'
  })
}

export default function BackupPage() {
  const fileInputRef = useRef<HTMLInputElement>(null)

  const [lastBackup, setLastBackup] = useState(getLastBackupDate())
  const [loading, setLoading] = useState(false)
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')

  async function handleExport() {
    try {
      setLoading(true)
      setMessage('')
      setError('')

      await exportBackup()

      const backupDate = getLastBackupDate()
      setLastBackup(backupDate)
      setMessage('Backup exported successfully.')
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Failed to export backup.'
      )
    } finally {
      setLoading(false)
    }
  }

  async function handleImport(file?: File) {
    if (!file) return

    const confirmed = window.confirm(
      'Importing this backup will replace ALL existing BillMate records. ' +
      'Export your current data first if you want to keep it. Continue?'
    )

    if (!confirmed) {
      if (fileInputRef.current) {
        fileInputRef.current.value = ''
      }
      return
    }

    try {
      setLoading(true)
      setMessage('')
      setError('')

      await importBackup(file)

      setMessage('Backup restored successfully. Reloading BillMate...')

      // Reload the app so every page displays the restored records.
      window.location.reload()
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Failed to import backup.'
      )
    } finally {
      setLoading(false)

      if (fileInputRef.current) {
        fileInputRef.current.value = ''
      }
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-2xl font-bold text-slate-900">
          Backup & Restore
        </h2>
        <p className="mt-1 text-sm text-slate-500">
          Protect your BillMate records by keeping a backup copy.
        </p>
      </div>

      <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
        <h3 className="text-lg font-semibold text-slate-900">
          Data Backup
        </h3>

        <p className="mt-2 text-sm text-slate-600">
          Export all your people, payable agreements, installments,
          and payment transactions into a JSON file.
        </p>

        <div className="mt-4 rounded-lg bg-slate-50 p-4">
          <p className="text-sm text-slate-500">Last backup</p>
          <p className="mt-1 font-medium text-slate-900">
            {formatDate(lastBackup)}
          </p>
        </div>

        <button
          type="button"
          onClick={handleExport}
          disabled={loading}
          className="mt-4 w-full rounded-lg bg-slate-900 px-4 py-3 text-sm font-semibold text-white hover:bg-slate-700 disabled:cursor-not-allowed disabled:opacity-50"
        >
          {loading ? 'Please wait...' : 'Export Backup'}
        </button>
      </div>

      <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
        <h3 className="text-lg font-semibold text-slate-900">
          Restore Data
        </h3>

        <p className="mt-2 text-sm text-slate-600">
          Select a previously exported BillMate JSON backup file
          to restore your records.
        </p>

        <input
          ref={fileInputRef}
          type="file"
          accept=".json,application/json"
          className="hidden"
          onChange={event => handleImport(event.target.files?.[0])}
        />

        <button
          type="button"
          onClick={() => fileInputRef.current?.click()}
          disabled={loading}
          className="mt-4 w-full rounded-lg border border-slate-300 bg-white px-4 py-3 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50"
        >
          {loading ? 'Please wait...' : 'Import Backup'}
        </button>
      </div>

      {message && (
        <div className="rounded-lg bg-green-50 p-4 text-sm text-green-700">
          {message}
        </div>
      )}

      {error && (
        <div className="rounded-lg bg-red-50 p-4 text-sm text-red-700">
          {error}
        </div>
      )}

      <div className="rounded-lg border border-amber-200 bg-amber-50 p-4">
        <h3 className="font-semibold text-amber-900">
          Important reminders
        </h3>

        <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-amber-800">
          <li>Export backups regularly and keep them somewhere safe.</li>
          <li>Importing replaces your current local records.</li>
          <li>Keep backup files private because they contain financial information.</li>
          <li>BillMate does not automatically upload or synchronize your records.</li>
        </ul>
      </div>
    </div>
  )
}
