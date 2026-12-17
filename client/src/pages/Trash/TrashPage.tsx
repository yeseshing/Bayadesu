
import { useCallback, useEffect, useState } from 'react'

import { db } from '../../db/database'
import {
  getTrashExpiryDate,
  permanentlyDeletePayable,
  purgeExpiredTrash,
  restorePayable,
  TRASH_RETENTION_DAYS
} from '../../services/payableManagementService'

import type { Payable } from '../../types/payable'
import type { Person } from '../../types/person'

function formatDate(value: Date | string): string {
  return new Date(value).toLocaleDateString('en-PH', {
    year: 'numeric',
    month: 'short',
    day: 'numeric'
  })
}

function getDaysRemaining(expiryDate: Date): number {
  const difference = expiryDate.getTime() - Date.now()
  return Math.max(0, Math.ceil(difference / (1000 * 60 * 60 * 24)))
}

export default function TrashPage() {
  const [payables, setPayables] = useState<Payable[]>([])
  const [people, setPeople] = useState<Person[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')

  const loadTrash = useCallback(async () => {
    try {
      setLoading(true)
      setError('')

      // Remove agreements whose 30-day retention period has expired.
      await purgeExpiredTrash()

      const [allPayables, allPeople] = await Promise.all([
        db.payables.toArray(),
        db.people.toArray()
      ])

      setPayables(
        allPayables
          .filter(payable => Boolean(payable.archivedAt))
          .sort((a, b) =>
            (b.archivedAt ?? '').localeCompare(a.archivedAt ?? '')
          )
      )

      setPeople(allPeople)
    } catch {
      setError('Unable to load Trash.')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void loadTrash()
  }, [loadTrash])

  async function handleRestore(payable: Payable) {
    try {
      setError('')
      setMessage('')

      await restorePayable(payable.id)
      setMessage(`"${payable.name}" has been restored.`)

      await loadTrash()
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Unable to restore agreement.'
      )
    }
  }

  async function handlePermanentDelete(payable: Payable) {
    const confirmed = window.confirm(
      `Permanently delete "${payable.name}"?\n\n` +
      'This will also permanently delete its installments and all linked payment history. This action cannot be undone.'
    )

    if (!confirmed) return

    try {
      setError('')
      setMessage('')

      await permanentlyDeletePayable(payable.id)
      setMessage(`"${payable.name}" was permanently deleted.`)

      await loadTrash()
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Unable to permanently delete agreement.'
      )
    }
  }

  const peopleById = new Map(
    people.map(person => [person.id, person])
  )

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-2xl font-bold text-slate-900">
          Trash
        </h2>

        <p className="mt-1 text-sm text-slate-500">
          Archived agreements stay here for {TRASH_RETENTION_DAYS} days.
          Restore them before they expire.
        </p>
      </div>

      {error && (
        <div className="rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-700">
          {error}
        </div>
      )}

      {message && (
        <div className="rounded-lg border border-green-200 bg-green-50 p-4 text-sm text-green-700">
          {message}
        </div>
      )}

      {loading ? (
        <p className="text-sm text-slate-500">Loading Trash...</p>
      ) : payables.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white px-6 py-12 text-center">
          <h3 className="font-semibold text-slate-800">
            Trash is empty
          </h3>

          <p className="mt-2 text-sm text-slate-500">
            Archived agreements will appear here.
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {payables.map(payable => {
            const expiryDate = getTrashExpiryDate(payable.archivedAt!)
            const daysRemaining = getDaysRemaining(expiryDate)
            const person = peopleById.get(payable.personId)

            return (
              <article
                key={payable.id}
                className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"
              >
                <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
                  <div>
                    <h3 className="font-semibold text-slate-900">
                      {payable.name}
                    </h3>

                    <p className="mt-1 text-sm text-slate-500">
                      {person?.name ?? 'Unknown person'}
                    </p>

                    <div className="mt-3 space-y-1 text-sm text-slate-600">
                      <p>
                        Archived: {formatDate(payable.archivedAt!)}
                      </p>

                      <p>
                        Expires: {formatDate(expiryDate)}
                      </p>

                      <p
                        className={
                          daysRemaining <= 7
                            ? 'font-semibold text-red-600'
                            : 'text-amber-700'
                        }
                      >
                        {daysRemaining} day(s) remaining
                      </p>
                    </div>
                  </div>

                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => void handleRestore(payable)}
                      className="rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-700"
                    >
                      Restore
                    </button>

                    <button
                      type="button"
                      onClick={() => void handlePermanentDelete(payable)}
                      className="rounded-lg border border-red-200 px-4 py-2 text-sm font-medium text-red-600 hover:bg-red-50"
                    >
                      Delete permanently
                    </button>
                  </div>
                </div>
              </article>
            )
          })}
        </div>
      )}
    </div>
  )
}
