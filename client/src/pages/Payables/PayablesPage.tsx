import { useCallback, useEffect, useState } from 'react'
import type { FormEvent } from 'react'

import { db } from '../../db/database'
import { createPayableWithInstallments } from '../../services/installmentService'
import { getAllPeople } from '../../services/peopleService'
import { formatPeso, pesoToCents } from '../../utils/currency'

import type { Person } from '../../types/person'
import type {
  Payable,
  PaymentType,
  CalculationType
} from '../../types/payable'
import type { Installment } from '../../types/installment'
import type { PaymentTransaction } from '../../types/payment'

import {
  archivePayable,
  updatePayableAndInstallments
} from '../../services/payableManagementService'

interface PayablesPageProps {
  onNavigateToPeople: () => void
}

function getTodayDate(): string {
  const today = new Date()
  const year = today.getFullYear()
  const month = String(today.getMonth() + 1).padStart(2, '0')
  const day = String(today.getDate()).padStart(2, '0')

  return `${year}-${month}-${day}`
}

function formatDate(value: string): string {
  return new Date(`${value}T00:00:00`).toLocaleDateString('en-PH', {
    year: 'numeric',
    month: 'short',
    day: 'numeric'
  })
}

function formatPaymentDate(value: string): string {
  const date = new Date(
    value.length === 10 ? `${value}T00:00:00` : value
  )

  return date.toLocaleDateString('en-PH', {
    year: 'numeric',
    month: 'short',
    day: 'numeric'
  })
}

function formatPaymentMethod(method: string): string {
  return method.replace(/([A-Z])/g, ' $1').trim()
}

export default function PayablesPage({
  onNavigateToPeople
}: PayablesPageProps) {
  const [people, setPeople] = useState<Person[]>([])
  const [payables, setPayables] = useState<Payable[]>([])
  const [installmentsByPayable, setInstallmentsByPayable] =
    useState<Record<string, Installment[]>>({})
  const [paymentTransactions, setPaymentTransactions] = useState<PaymentTransaction[]>([])

  const [currentPage, setCurrentPage] = useState(1)
  const [pageSize, setPageSize] = useState(5)

  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [success, setSuccess] = useState('')

  // Agreement form fields
  const [personId, setPersonId] = useState('')
  const [name, setName] = useState('')
  const [paymentType, setPaymentType] = useState<PaymentType>('OneTime')
  const [calculationType, setCalculationType] =
    useState<CalculationType>('FixedMonthly')
  const [amount, setAmount] = useState('')
  const [installmentCount, setInstallmentCount] = useState('12')
  const [startDate, setStartDate] = useState(getTodayDate())
  const [editingPayableId, setEditingPayableId] = useState<string | null>(null)

  // Pagination is calculated from the current active agreement list.
  const totalPages = Math.max(1, Math.ceil(payables.length / pageSize))
  const safeCurrentPage = Math.min(currentPage, totalPages)
  const startIndex = (safeCurrentPage - 1) * pageSize
  const paginatedPayables = payables.slice(startIndex, startIndex + pageSize)
  const firstDisplayedItem = payables.length === 0 ? 0 : startIndex + 1
  const lastDisplayedItem = Math.min(startIndex + pageSize, payables.length)

  const loadData = useCallback(async () => {
    try {
      setLoading(true)
      setError('')

      const [peopleData, payableData, installmentData, transactionData] =
        await Promise.all([
          getAllPeople(),
          db.payables.toArray(),
          db.installments.toArray(),
          db.paymentTransactions.toArray()
        ])

      const activePayables = payableData
        .filter(payable => !payable.archivedAt)
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt))

      const activePayableIds = new Set(
        activePayables.map(payable => payable.id)
      )

      const schedules: Record<string, Installment[]> = {}

      for (const installment of installmentData) {
        if (!activePayableIds.has(installment.payableId)) {
          continue
        }

        if (!schedules[installment.payableId]) {
          schedules[installment.payableId] = []
        }

        schedules[installment.payableId].push(installment)
      }

      Object.values(schedules).forEach(schedule => {
        schedule.sort((a, b) => a.dueDate.localeCompare(b.dueDate))
      })

      setPeople(peopleData)
      setPayables(activePayables)
      setInstallmentsByPayable(schedules)
      setPaymentTransactions(transactionData)

      // Keep the currently selected person when possible.
      setPersonId(currentId =>
        peopleData.some(person => person.id === currentId)
          ? currentId
          : peopleData[0]?.id ?? ''
      )
    } catch {
      setError('Unable to load payable agreements.')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void loadData()
  }, [loadData])

  // If agreements are archived or removed, keep the page within range.
  useEffect(() => {
    if (currentPage !== safeCurrentPage) {
      setCurrentPage(safeCurrentPage)
    }
  }, [currentPage, safeCurrentPage])

  function resetForm() {
    setName('')
    setAmount('')
    setPaymentType('OneTime')
    setCalculationType('FixedMonthly')
    setInstallmentCount('12')
    setStartDate(getTodayDate())
    setEditingPayableId(null)
  }

  function handleEdit(payable: Payable) {
    setError('')
    setSuccess('')

    setEditingPayableId(payable.id)
    setPersonId(payable.personId)
    setName(payable.name)
    setPaymentType(payable.paymentType)
    setCalculationType(payable.calculationType ?? 'FixedMonthly')

    const amountCents =
      payable.paymentType === 'OneTime' ||
      payable.calculationType === 'DivideTotal'
        ? payable.totalAmountCents ?? 0
        : payable.monthlyAmountCents ?? 0

    setAmount((amountCents / 100).toFixed(2))
    setInstallmentCount(String(payable.installmentCount ?? 1))
    setStartDate(payable.startDate)

    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setError('')
    setSuccess('')

    if (!personId) {
      setError('Please select a person.')
      return
    }

    if (!name.trim()) {
      setError('Please enter an agreement name.')
      return
    }

    if (!startDate) {
      setError('Please select a due date.')
      return
    }

    const selectedPerson = people.find(person => person.id === personId)

    if (!selectedPerson) {
      setError('The selected person is no longer available.')
      return
    }

    const enteredAmount = Number(amount)

    if (!Number.isFinite(enteredAmount) || enteredAmount <= 0) {
      setError('Please enter a valid amount greater than zero.')
      return
    }

    let amountCents: number

    try {
      amountCents = pesoToCents(enteredAmount)
    } catch {
      setError('Please enter a valid peso amount.')
      return
    }

    if (!Number.isSafeInteger(amountCents) || amountCents <= 0) {
      setError('The amount is too large or invalid.')
      return
    }

    const now = new Date().toISOString()
    const existingPayable = editingPayableId
      ? payables.find(item => item.id === editingPayableId)
      : undefined

    let payable: Payable

    if (paymentType === 'OneTime') {
      payable = {
        id: existingPayable?.id ?? crypto.randomUUID(),
        personId,
        name: name.trim(),
        paymentType: 'OneTime',
        totalAmountCents: amountCents,
        startDate,
        createdAt: existingPayable?.createdAt ?? now,
        updatedAt: now
      }
    } else {
      const count = Number(installmentCount)

      if (!Number.isInteger(count) || count < 1 || count > 600) {
        setError('Installment count must be between 1 and 600.')
        return
      }

      // The first installment date determines the monthly due day.
      const dueDay = Number(startDate.split('-')[2])

      if (calculationType === 'FixedMonthly') {
        const totalAmountCents = amountCents * count

        if (!Number.isSafeInteger(totalAmountCents)) {
          setError('The calculated total amount is too large.')
          return
        }

        payable = {
          id: existingPayable?.id ?? crypto.randomUUID(),
          personId,
          name: name.trim(),
          paymentType: 'Monthly',
          calculationType: 'FixedMonthly',
          monthlyAmountCents: amountCents,
          totalAmountCents,
          installmentCount: count,
          startDate,
          dueDay,
          createdAt: existingPayable?.createdAt ?? now,
          updatedAt: now
        }
      } else {
        payable = {
          id: existingPayable?.id ?? crypto.randomUUID(),
          personId,
          name: name.trim(),
          paymentType: 'Monthly',
          calculationType: 'DivideTotal',
          totalAmountCents: amountCents,
          installmentCount: count,
          startDate,
          dueDay,
          createdAt: existingPayable?.createdAt ?? now,
          updatedAt: now
        }
      }
    }

    try {
      setSaving(true)

      if (editingPayableId) {
        await updatePayableAndInstallments(payable)
        setSuccess('Payable agreement updated successfully.')
      } else {
        await createPayableWithInstallments(payable)
        setSuccess('Payable agreement created successfully.')
        // New agreements are sorted first, so show the first page.
        setCurrentPage(1)
      }

      resetForm()
      await loadData()
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Unable to save payable agreement.'
      )
    } finally {
      setSaving(false)
    }
  }

  async function handleArchive(payable: Payable) {
    const confirmed = window.confirm(
      `Move "${payable.name}" to Trash? You can restore it within 30 days.`
    )

    if (!confirmed) return

    try {
      setError('')
      setSuccess('')

      await archivePayable(payable.id)
      await loadData()

      setSuccess('Payable agreement moved to Trash.')
    } catch {
      setError('Unable to archive this payable agreement.')
    }
  }

  const peopleById = new Map(
    people.map(person => [person.id, person])
  )

  const transactionsByInstallment = new Map<string, PaymentTransaction[]>()

  for (const transaction of paymentTransactions) {
    const existing =
      transactionsByInstallment.get(transaction.installmentId) ?? []

    existing.push(transaction)
    transactionsByInstallment.set(transaction.installmentId, existing)
  }

  const amountLabel =
    paymentType === 'OneTime'
      ? 'Total Amount'
      : calculationType === 'FixedMonthly'
        ? 'Monthly Installment Amount'
        : 'Total Contract Amount'

  const installmentTotal =
    paymentType === 'Monthly' &&
    calculationType === 'FixedMonthly' &&
    Number.isInteger(Number(installmentCount))
      ? amount.trim() !== ''
        ? Number(amount) * Number(installmentCount)
        : 0
      : paymentType === 'Monthly' &&
          calculationType === 'DivideTotal'
        ? Number(amount) || 0
        : 0

  return (
    <div className="space-y-8">
      <div>
        <h2 className="text-2xl font-bold text-slate-900">
          Payables
        </h2>

        <p className="mt-1 text-sm text-slate-500">
          Manage payment agreements and their installment schedules.
        </p>
      </div>

      {/* Create or edit payable form */}
      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <div className="mb-5">
          <h3 className="text-lg font-semibold text-slate-900">
            {editingPayableId ? 'Edit Payable Agreement' : 'Add Payable Agreement'}
          </h3>

          <p className="mt-1 text-sm text-slate-500">
            {editingPayableId
              ? 'Update the agreement details and eligible future installments.'
              : 'Create a one-time or monthly payment agreement for a person.'}
          </p>
        </div>

        {people.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-300 p-6 text-center">
            <p className="font-medium text-slate-800">
              No people available
            </p>

            <p className="mt-2 text-sm text-slate-500">
              Add a person before creating a payable agreement.
            </p>

            <button
              type="button"
              onClick={onNavigateToPeople}
              className="mt-4 rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-700"
            >
              Go to People
            </button>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-5">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label className="mb-2 block text-sm font-medium text-slate-700">
                  Person
                </label>

                <select
                  value={personId}
                  onChange={event => setPersonId(event.target.value)}
                  required
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-3 text-sm outline-none focus:border-slate-500"
                >
                  {people.map(person => (
                    <option key={person.id} value={person.id}>
                      {person.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="mb-2 block text-sm font-medium text-slate-700">
                  Agreement Name
                </label>

                <input
                  type="text"
                  value={name}
                  onChange={event => setName(event.target.value)}
                  placeholder="e.g. Laptop installment"
                  required
                  maxLength={100}
                  className="w-full rounded-lg border border-slate-300 px-3 py-3 text-sm outline-none focus:border-slate-500"
                />
              </div>
            </div>

            <div>
              <label className="mb-2 block text-sm font-medium text-slate-700">
                Payment Type
              </label>

              <div className="grid grid-cols-2 gap-3">
                <button
                  type="button"
                  onClick={() => setPaymentType('OneTime')}
                  className={`rounded-lg border px-4 py-3 text-sm font-medium ${
                    paymentType === 'OneTime'
                      ? 'border-slate-900 bg-slate-900 text-white'
                      : 'border-slate-300 text-slate-600 hover:bg-slate-50'
                  }`}
                >
                  One-time
                </button>

                <button
                  type="button"
                  onClick={() => setPaymentType('Monthly')}
                  className={`rounded-lg border px-4 py-3 text-sm font-medium ${
                    paymentType === 'Monthly'
                      ? 'border-slate-900 bg-slate-900 text-white'
                      : 'border-slate-300 text-slate-600 hover:bg-slate-50'
                  }`}
                >
                  Monthly
                </button>
              </div>
            </div>

            {paymentType === 'Monthly' && (
              <div>
                <label className="mb-2 block text-sm font-medium text-slate-700">
                  Monthly Calculation
                </label>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <button
                    type="button"
                    onClick={() => setCalculationType('FixedMonthly')}
                    className={`rounded-lg border p-4 text-left ${
                      calculationType === 'FixedMonthly'
                        ? 'border-slate-900 bg-slate-50 ring-1 ring-slate-900'
                        : 'border-slate-300 hover:bg-slate-50'
                    }`}
                  >
                    <span className="block text-sm font-semibold text-slate-900">
                      Fixed Monthly
                    </span>

                    <span className="mt-1 block text-xs text-slate-500">
                      Same amount every month.
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setCalculationType('DivideTotal')}
                    className={`rounded-lg border p-4 text-left ${
                      calculationType === 'DivideTotal'
                        ? 'border-slate-900 bg-slate-50 ring-1 ring-slate-900'
                        : 'border-slate-300 hover:bg-slate-50'
                    }`}
                  >
                    <span className="block text-sm font-semibold text-slate-900">
                      Divide Total
                    </span>

                    <span className="mt-1 block text-xs text-slate-500">
                      Divide the total contract amount across the months.
                    </span>
                  </button>
                </div>
              </div>
            )}

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label className="mb-2 block text-sm font-medium text-slate-700">
                  {amountLabel} (₱)
                </label>

                <input
                  type="number"
                  min="0.01"
                  step="0.01"
                  value={amount}
                  onChange={event => setAmount(event.target.value)}
                  placeholder="0.00"
                  required
                  className="w-full rounded-lg border border-slate-300 px-3 py-3 text-sm outline-none focus:border-slate-500"
                />
              </div>

              <div>
                <label className="mb-2 block text-sm font-medium text-slate-700">
                  {paymentType === 'OneTime'
                    ? 'Due Date'
                    : 'First Installment Date'}
                </label>

                <input
                  type="date"
                  value={startDate}
                  onChange={event => setStartDate(event.target.value)}
                  required
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-3 text-sm outline-none focus:border-slate-500"
                />
              </div>
            </div>

            {paymentType === 'Monthly' && (
              <div>
                <label className="mb-2 block text-sm font-medium text-slate-700">
                  Number of Installments
                </label>

                <input
                  type="number"
                  min="1"
                  max="600"
                  step="1"
                  value={installmentCount}
                  onChange={event => setInstallmentCount(event.target.value)}
                  required
                  className="w-full rounded-lg border border-slate-300 px-3 py-3 text-sm outline-none focus:border-slate-500 sm:max-w-xs"
                />

                <p className="mt-2 text-xs text-slate-500">
                  The day of the first installment will be used for subsequent
                  months. Shorter months will use their last available day.
                </p>

                {installmentTotal > 0 && (
                  <div className="mt-4 rounded-lg bg-slate-50 p-4">
                    <p className="text-xs text-slate-500">
                      {calculationType === 'FixedMonthly'
                        ? 'Calculated contract total'
                        : 'Total contract amount'}
                    </p>

                    <p className="mt-1 text-lg font-semibold text-slate-900">
                      {formatPeso(pesoToCents(installmentTotal))}
                    </p>
                  </div>
                )}
              </div>
            )}

            <div className="flex flex-col-reverse justify-end gap-2 sm:flex-row">
              {editingPayableId && (
                <button
                  type="button"
                  onClick={resetForm}
                  disabled={saving}
                  className="rounded-lg border border-slate-300 px-5 py-3 text-sm font-semibold text-slate-600 hover:bg-slate-50 disabled:opacity-50"
                >
                  Cancel Editing
                </button>
              )}

              <button
                type="submit"
                disabled={saving || loading || people.length === 0}
                className="rounded-lg bg-slate-900 px-5 py-3 text-sm font-semibold text-white hover:bg-slate-700 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {saving
                  ? 'Saving...'
                  : editingPayableId
                    ? 'Save Changes'
                    : 'Create Agreement'}
              </button>
            </div>
          </form>
        )}
      </section>

      {/* Feedback */}
      {error && (
        <div className="rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-700">
          {error}
        </div>
      )}

      {success && (
        <div className="rounded-lg border border-green-200 bg-green-50 p-4 text-sm text-green-700">
          {success}
        </div>
      )}

      {/* Existing agreements and pagination */}
      <section>
        <div className="mb-4 flex items-center justify-between gap-3">
          <div>
            <h3 className="text-lg font-semibold text-slate-900">
              Existing Agreements
            </h3>

            <p className="mt-1 text-sm text-slate-500">
              {payables.length} active agreement(s)
            </p>
          </div>

          <button
            type="button"
            onClick={() => void loadData()}
            disabled={loading}
            className="rounded-lg border border-slate-300 px-3 py-2 text-sm font-medium text-slate-600 hover:bg-white disabled:opacity-50"
          >
            Refresh
          </button>
        </div>

        {/* Pagination controls */}
        <div className="mb-4 flex flex-col gap-3 rounded-xl border border-slate-200 bg-white p-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <p className="text-sm font-semibold text-slate-800">
              Showing {firstDisplayedItem}–{lastDisplayedItem} of {payables.length} agreements
            </p>

            <p className="mt-1 text-xs text-slate-500">
              Page {safeCurrentPage} of {totalPages}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <label
              htmlFor="payables-page-size"
              className="text-xs font-medium text-slate-500"
            >
              Show
            </label>

            <select
              id="payables-page-size"
              value={pageSize}
              onChange={event => {
                setPageSize(Number(event.target.value))
                setCurrentPage(1)
              }}
              className="rounded-lg border border-slate-300 bg-white px-2 py-2 text-sm"
            >
              <option value={5}>5</option>
              <option value={10}>10</option>
              <option value={20}>20</option>
            </select>

            <button
              type="button"
              onClick={() => setCurrentPage(page => Math.max(1, page - 1))}
              disabled={safeCurrentPage === 1 || loading}
              className="rounded-lg border border-slate-300 px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40"
            >
              Previous
            </button>

            <button
              type="button"
              onClick={() => setCurrentPage(page => Math.min(totalPages, page + 1))}
              disabled={safeCurrentPage >= totalPages || loading}
              className="rounded-lg border border-slate-300 px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40"
            >
              Next
            </button>
          </div>
        </div>

        {loading ? (
          <p className="text-sm text-slate-500">
            Loading payable agreements...
          </p>
        ) : payables.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-slate-300 bg-white px-6 py-12 text-center">
            <h4 className="font-semibold text-slate-800">
              No agreements yet
            </h4>

            <p className="mt-2 text-sm text-slate-500">
              Create your first agreement using the form above.
            </p>
          </div>
        ) : (
          <div className="space-y-4">
            {paginatedPayables.map(payable => {
              const person = peopleById.get(payable.personId)
              const schedule = installmentsByPayable[payable.id] ?? []

              const agreementAmount =
                payable.paymentType === 'Monthly' &&
                payable.calculationType === 'FixedMonthly'
                  ? payable.monthlyAmountCents ?? 0
                  : payable.totalAmountCents ?? 0

              return (
                <article
                  key={payable.id}
                  className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"
                >
                  <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <h4 className="text-base font-semibold text-slate-900">
                          {payable.name}
                        </h4>

                        <span className="rounded-full bg-slate-100 px-2.5 py-1 text-xs font-medium text-slate-600">
                          {payable.paymentType === 'OneTime' ? 'One-time' : 'Monthly'}
                        </span>
                      </div>

                      <p className="mt-1 text-sm text-slate-500">
                        {person?.name ?? 'Unknown person'}
                      </p>

                      <p className="mt-3 text-xl font-bold text-slate-900">
                        {formatPeso(agreementAmount)}
                        {payable.paymentType === 'Monthly' &&
                          payable.calculationType === 'FixedMonthly' && (
                            <span className="ml-1 text-sm font-normal text-slate-500">
                              / month
                            </span>
                          )}
                      </p>

                      {payable.paymentType === 'Monthly' && (
                        <p className="mt-1 text-xs text-slate-500">
                          {payable.installmentCount} installment(s)
                          {payable.calculationType === 'DivideTotal'
                            ? ' · Divided total'
                            : ' · Fixed monthly amount'}
                        </p>
                      )}
                    </div>

                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={() => handleEdit(payable)}
                        className="rounded-lg border border-slate-300 px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
                      >
                        Edit
                      </button>

                      <button
                        type="button"
                        onClick={() => void handleArchive(payable)}
                        className="rounded-lg border border-red-200 px-3 py-2 text-xs font-medium text-red-600 hover:bg-red-50"
                      >
                        Archive
                      </button>
                    </div>
                  </div>

                  <div className="mt-5 border-t border-slate-100 pt-4">
                    <details>
                      <summary className="cursor-pointer text-sm font-semibold text-slate-700">
                        View installment schedule ({schedule.length})
                      </summary>

                      <div className="mt-3 space-y-2">
                        {schedule.length === 0 ? (
                          <p className="text-sm text-slate-500">
                            No installments found.
                          </p>
                        ) : (
                          schedule.map(installment => {
                            const installmentTransactions =
                              transactionsByInstallment.get(installment.id) ?? []

                            // Reversal entries are negative, so this is the net amount paid.
                            const paidAmount = installmentTransactions.reduce(
                              (total, transaction) =>
                                total + transaction.amountPaidCents,
                              0
                            )

                            const remainingAmount = Math.max(
                              0,
                              installment.amountDueCents - paidAmount
                            )

                            const sortedTransactions = [...installmentTransactions].sort(
                              (a, b) => b.paymentDate.localeCompare(a.paymentDate)
                            )

                            return (
                              <div
                                key={installment.id}
                                className="rounded-lg bg-slate-50 p-3"
                              >
                                <div className="flex items-center justify-between gap-3">
                                  <div>
                                    <p className="text-sm font-medium text-slate-800">
                                      {payable.paymentType === 'OneTime'
                                        ? 'One-time payment'
                                        : `Installment ${installment.installmentNumber}`}
                                    </p>

                                    <p className="mt-1 text-xs text-slate-500">
                                      Due {formatDate(installment.dueDate)}
                                    </p>
                                  </div>

                                  <p className="text-sm font-semibold text-slate-900">
                                    {formatPeso(installment.amountDueCents)}
                                  </p>
                                </div>

                                <div className="mt-3 grid grid-cols-2 gap-2 border-t border-slate-200 pt-3 text-xs">
                                  <div>
                                    <p className="text-slate-500">Paid</p>
                                    <p className="mt-1 font-semibold text-emerald-700">
                                      {formatPeso(paidAmount)}
                                    </p>
                                  </div>

                                  <div>
                                    <p className="text-slate-500">Remaining</p>
                                    <p className="mt-1 font-semibold text-slate-900">
                                      {formatPeso(remainingAmount)}
                                    </p>
                                  </div>
                                </div>

                                <details className="mt-3 border-t border-slate-200 pt-3">
                                  <summary className="cursor-pointer text-xs font-semibold text-slate-700">
                                    Payment History ({installmentTransactions.length})
                                  </summary>

                                  {sortedTransactions.length === 0 ? (
                                    <p className="mt-3 text-xs text-slate-500">
                                      No payments recorded yet.
                                    </p>
                                  ) : (
                                    <div className="mt-3 space-y-3">
                                      {sortedTransactions.map(transaction => {
                                        const isReversal =
                                          transaction.transactionType === 'Reversal' ||
                                          transaction.amountPaidCents < 0

                                        return (
                                          <div
                                            key={transaction.id}
                                            className="rounded-lg border border-slate-200 bg-white p-3"
                                          >
                                            <div className="flex items-center justify-between gap-3">
                                              <div>
                                                <p className="text-xs text-slate-500">
                                                  {formatPaymentDate(transaction.paymentDate)}
                                                </p>
                                                <p className="mt-1 text-xs text-slate-600">
                                                  Method: {formatPaymentMethod(transaction.paymentMethod)}
                                                </p>
                                              </div>

                                              <p className={`text-sm font-semibold ${
                                                isReversal
                                                  ? 'text-red-600'
                                                  : 'text-emerald-700'
                                              }`}>
                                                {transaction.amountPaidCents < 0 ? '-' : '+'}
                                                {formatPeso(Math.abs(transaction.amountPaidCents))}
                                              </p>
                                            </div>

                                            {transaction.paymentGroupId && (
                                              <p className="mt-1 text-xs font-medium text-blue-700">
                                                Bulk payment allocation · Original receipt:{' '}
                                                {formatPeso(
                                                  transaction.paymentGroupTotalCents ??
                                                  Math.abs(transaction.amountPaidCents)
                                                )}
                                              </p>
                                            )}

                                            {transaction.referenceNumber && (
                                              <p className="mt-1 text-xs text-slate-500">
                                                Reference: {transaction.referenceNumber}
                                              </p>
                                            )}

                                            {transaction.notes && (
                                              <p className="mt-1 text-xs text-slate-500">
                                                Notes: {transaction.notes}
                                              </p>
                                            )}

                                            {transaction.reversalReason && (
                                              <p className="mt-1 text-xs font-medium text-red-600">
                                                Reversal reason: {transaction.reversalReason}
                                              </p>
                                            )}
                                          </div>
                                        )
                                      })}
                                    </div>
                                  )}
                                </details>
                              </div>
                            )
                          })
                        )}
                      </div>
                    </details>
                  </div>
                </article>
              )
            })}
          </div>
        )}
      </section>
    </div>
  )
}
