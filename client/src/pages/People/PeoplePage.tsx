
import { useCallback, useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import { UserPlus } from 'lucide-react'
import type { Person } from '../../types/person'
import {
  archivePerson,
  createPerson,
  getAllPeople,
  updatePerson
} from '../../services/peopleService'

export default function PeoplePage() {
  const [people, setPeople] = useState<Person[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [showForm, setShowForm] = useState(false)
  const [editingId, setEditingId] = useState<string | null>(null)

  const [name, setName] = useState('')
  const [contactNumber, setContactNumber] = useState('')
  const [notes, setNotes] = useState('')

  const loadPeople = useCallback(async () => {
    try {
      setError('')
      setPeople(await getAllPeople())
    } catch {
      setError('Unable to load people.')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void loadPeople()
  }, [loadPeople])

  function resetForm() {
    setName('')
    setContactNumber('')
    setNotes('')
    setEditingId(null)
    setShowForm(false)
  }

  function startEdit(person: Person) {
    setName(person.name)
    setContactNumber(person.contactNumber ?? '')
    setNotes(person.notes ?? '')
    setEditingId(person.id)
    setShowForm(true)
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()

    try {
      setError('')

      if (editingId) {
        await updatePerson(editingId, name, contactNumber, notes)
      } else {
        await createPerson(name, contactNumber, notes)
      }

      resetForm()
      await loadPeople()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save person.')
    }
  }

  async function handleArchive(person: Person) {
    const confirmed = window.confirm(
      `Archive ${person.name}? Their payment history will be preserved.`
    )

    if (!confirmed) return

    try {
      await archivePerson(person.id)
      await loadPeople()
    } catch {
      setError('Unable to archive person.')
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between gap-4">
        <div>
          <h2 className="text-2xl font-bold text-slate-900">People</h2>
          <p className="mt-1 text-sm text-slate-500">
            Manage the people who owe you money.
          </p>
        </div>

        <button
        type="button"
        onClick={() => {
            resetForm()
            setShowForm(true)
        }}
        title="Add Person"
        aria-label="Add Person"
        className="bm-icon-button bm-icon-button-primary"
        >
        <UserPlus size={18} />
        </button>

      </div>

      {error && (
        <p className="rounded-xl bg-red-50 p-3 text-sm text-red-700">
          {error}
        </p>
      )}

      {showForm && (
        <form
          onSubmit={event => void handleSubmit(event)}
          className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5"
        >
          <h3 className="font-semibold text-slate-900">
            {editingId ? 'Edit Person' : 'New Person'}
          </h3>

          <div>
            <label className="mb-1 block text-sm font-medium">Name *</label>
            <input
              required
              value={name}
              onChange={event => setName(event.target.value)}
              className="w-full rounded-xl border border-slate-300 px-3 py-2"
              placeholder="Enter person's name"
            />
          </div>

          <div>
            <label className="mb-1 block text-sm font-medium">
              Contact Number
            </label>
            <input
              value={contactNumber}
              onChange={event => setContactNumber(event.target.value)}
              className="w-full rounded-xl border border-slate-300 px-3 py-2"
              placeholder="09XXXXXXXXX"
            />
          </div>

          <div>
            <label className="mb-1 block text-sm font-medium">Notes</label>
            <textarea
              value={notes}
              onChange={event => setNotes(event.target.value)}
              className="w-full rounded-xl border border-slate-300 px-3 py-2"
              rows={3}
              placeholder="Optional notes"
            />
          </div>

          <div className="flex gap-2">
            <button
              type="submit"
              className="rounded-xl bg-slate-900 px-5 py-2 text-sm font-medium text-white"
            >
              Save
            </button>

            <button
              type="button"
              onClick={resetForm}
              className="rounded-xl border border-slate-300 px-5 py-2 text-sm"
            >
              Cancel
            </button>
          </div>
        </form>
      )}

      {loading ? (
        <p className="text-sm text-slate-500">Loading people...</p>
      ) : people.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center">
          <h3 className="font-semibold text-slate-800">No people yet</h3>
          <p className="mt-2 text-sm text-slate-500">
            Add your first person to start tracking payables.
          </p>
        </div>
      ) : (
        <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
          {people.map(person => (
            <div
              key={person.id}
              className="flex items-center justify-between gap-3 border-b border-slate-100 p-4 last:border-0"
            >
              <div className="min-w-0">
                <p className="truncate font-semibold text-slate-900">
                  {person.name}
                </p>
                <p className="mt-1 text-sm text-slate-500">
                  {person.contactNumber || 'No contact number'}
                </p>
              </div>

              <div className="flex shrink-0 gap-2">
                <button
                  onClick={() => startEdit(person)}
                  className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
                >
                  Edit
                </button>

                <button
                  onClick={() => void handleArchive(person)}
                  className="rounded-lg border border-red-200 px-3 py-2 text-sm text-red-600"
                >
                  Archive
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
