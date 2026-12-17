
import { useCallback, useEffect, useMemo, useState } from 'react'
import type { FormEvent } from 'react'
import { Wallet, X } from 'lucide-react'

import { db } from '../../db/database'
import {
  recordPayment,
  recordBulkPayment,
  reversePaymentTransaction,
  reverseBulkPayment
} from '../../services/paymentService'
import { formatPeso, pesoToCents } from '../../utils/currency'
import {
  formatRecordedAt,
  sortPaymentHistory,
  type PaymentHistorySort as SortOption
} from '../../utils/paymentHistory'
import PaymentHistorySort from '../../components/PaymentHistorySort'

import type { Installment } from '../../types/installment'
import type { Payable } from '../../types/payable'
import type {
  PaymentMethod,
  PaymentTransaction
} from '../../types/payment'

type InstallmentStatus =
  | 'Upcoming'
  | 'DueToday'
  | 'Overdue'
  | 'PartiallyPaid'
  | 'PartiallyPaidOverdue'
  | 'Paid'

type PaymentFilter = 'All' | 'Outstanding' | 'Overdue' | 'Paid'

interface PaymentRow {
  installment: Installment
  payable: Payable
  personName: string
  transactions: PaymentTransaction[]
  paidCents: number
  remainingCents: number
  status: InstallmentStatus
}

interface BulkPayableSummary {
  payable: Payable
  personName: string
  remainingCents: number
  unpaidInstallmentCount: number
}

const paymentMethods: PaymentMethod[] = [
  'Cash',
  'BankTransfer',
  'GCash',
  'Maya',
  'Other'
]

const pageSizeOptions = [5, 10, 20]

function getTodayDate(): string {
  const today = new Date()
  const year = today.getFullYear()
  const month = String(today.getMonth() + 1).padStart(2, '0')
  const day = String(today.getDate()).padStart(2, '0')

  return `${year}-${month}-${day}`
}

function formatDate(value: string): string {
  const date = new Date(
    value.length === 10 ? `${value}T00:00:00` : value
  )

  return date.toLocaleDateString('en-PH', {
    year: 'numeric',
    month: 'short',
    day: 'numeric'
  })
}

function getInstallmentStatus(
  dueDate: string,
  paidCents: number,
  remainingCents: number,
  today: string
): InstallmentStatus {
  if (remainingCents <= 0) {
    return 'Paid'
  }

  const isOverdue = dueDate < today

  if (paidCents > 0) {
    return isOverdue ? 'PartiallyPaidOverdue' : 'PartiallyPaid'
  }

  if (dueDate < today) return 'Overdue'
  if (dueDate === today) return 'DueToday'

  return 'Upcoming'
}

function getStatusLabel(status: InstallmentStatus): string {
  const labels: Record<InstallmentStatus, string> = {
    Upcoming: 'Upcoming',
    DueToday: 'Due Today',
    Overdue: 'Overdue',
    PartiallyPaid: 'Partially Paid',
    PartiallyPaidOverdue: 'Partially Paid · Overdue',
    Paid: 'Paid'
  }

  return labels[status]
}

function getStatusClass(status: InstallmentStatus): string {
  const classes: Record<InstallmentStatus, string> = {
    Upcoming: 'bg-indigo-50 text-indigo-700',
    DueToday: 'bg-amber-50 text-amber-700',
    Overdue: 'bg-red-50 text-red-700',
    PartiallyPaid: 'bg-blue-50 text-blue-700',
    PartiallyPaidOverdue: 'bg-orange-50 text-orange-700',
    Paid: 'bg-emerald-50 text-emerald-700'
  }

  return classes[status]
}

function formatPaymentMethod(method: PaymentMethod): string {
  return method.replace(/([A-Z])/g, ' $1').trim()
}

export default function PaymentsPage() {
  const [rows, setRows] = useState<PaymentRow[]>([])
  const [loading, setLoading] = useState(true)

  const [activeFilter, setActiveFilter] =
    useState<PaymentFilter>('All')
  const [activePersonFilter, setActivePersonFilter] =
    useState('All')
  const [historySort, setHistorySort] =
    useState<SortOption>('recorded-newest')

  // Pagination
  const [currentPage, setCurrentPage] = useState(1)
  const [pageSize, setPageSize] = useState(5)

  // Individual payment form
  const [activeInstallmentId, setActiveInstallmentId] =
    useState<string | null>(null)

  const [paymentAmount, setPaymentAmount] = useState('')
  const [paymentDate, setPaymentDate] = useState(getTodayDate())
  const [paymentMethod, setPaymentMethod] =
    useState<PaymentMethod>('Cash')
  const [referenceNumber, setReferenceNumber] = useState('')
  const [notes, setNotes] = useState('')

  // Bulk payment form
  const [activeBulkPayableId, setActiveBulkPayableId] =
    useState<string | null>(null)

  const [bulkPaymentAmount, setBulkPaymentAmount] = useState('')
  const [bulkPaymentDate, setBulkPaymentDate] =
    useState(getTodayDate())
  const [bulkPaymentMethod, setBulkPaymentMethod] =
    useState<PaymentMethod>('Cash')
  const [bulkReferenceNumber, setBulkReferenceNumber] = useState('')
  const [bulkNotes, setBulkNotes] = useState('')

  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [success, setSuccess] = useState('')

  // Load installments, agreements, people, and payment transactions.
  const loadPayments = useCallback(async () => {
    try {
      setLoading(true)
      setError('')

      const [
        peopleData,
        payablesData,
        installmentsData,
        transactionsData
      ] = await Promise.all([
        db.people.toArray(),
        db.payables.toArray(),
        db.installments.toArray(),
        db.paymentTransactions.toArray()
      ])

      const activePayables = new Map(
        payablesData
          .filter(payable => !payable.archivedAt)
          .map(payable => [payable.id, payable])
      )

      const peopleById = new Map(
        peopleData.map(person => [person.id, person])
      )

      const transactionsByInstallment = new Map<
        string,
        PaymentTransaction[]
      >()

      for (const transaction of transactionsData) {
        const existing =
          transactionsByInstallment.get(transaction.installmentId) ?? []

        existing.push(transaction)

        transactionsByInstallment.set(
          transaction.installmentId,
          existing
        )
      }

      const today = getTodayDate()

      const nextRows: PaymentRow[] = installmentsData.flatMap(
        installment => {
          const payable = activePayables.get(installment.payableId)

          if (!payable) return []

          const person = peopleById.get(payable.personId)

          const transactions =
            transactionsByInstallment.get(installment.id) ?? []

          const paidCents = transactions.reduce(
            (total, transaction) =>
              total + transaction.amountPaidCents,
            0
          )

          const remainingCents = Math.max(
            0,
            installment.amountDueCents - paidCents
          )

          return [{
            installment,
            payable,
            personName: person?.name ?? 'Unknown person',
            transactions,
            paidCents,
            remainingCents,
            status: getInstallmentStatus(
              installment.dueDate,
              paidCents,
              remainingCents,
              today
            )
          }]
        }
      )

      nextRows.sort((a, b) =>
        a.installment.dueDate.localeCompare(b.installment.dueDate)
      )

      setRows(nextRows)
    } catch {
      setError('Unable to load payment records.')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void loadPayments()
  }, [loadPayments])

  // Individual payment form handlers.
  function openPaymentForm(row: PaymentRow) {
    setError('')
    setSuccess('')

    setActiveBulkPayableId(null)
    setActiveInstallmentId(row.installment.id)

    setPaymentAmount((row.remainingCents / 100).toFixed(2))
    setPaymentDate(getTodayDate())
    setPaymentMethod('Cash')
    setReferenceNumber('')
    setNotes('')
  }

  function closePaymentForm() {
    setActiveInstallmentId(null)
    setPaymentAmount('')
    setReferenceNumber('')
    setNotes('')
  }

  async function handlePaymentSubmit(
    event: FormEvent<HTMLFormElement>,
    row: PaymentRow
  ) {
    event.preventDefault()

    setError('')
    setSuccess('')

    try {
      const amountCents = pesoToCents(Number(paymentAmount))

      if (!Number.isSafeInteger(amountCents) || amountCents <= 0) {
        throw new Error('Enter a valid payment amount.')
      }

      if (!paymentDate) {
        throw new Error('Select a payment date.')
      }

      setSaving(true)

      await recordPayment(
        row.installment.id,
        amountCents,
        paymentDate,
        paymentMethod,
        notes,
        referenceNumber
      )

      closePaymentForm()
      await loadPayments()

      setSuccess(
        `Payment of ${formatPeso(amountCents)} recorded for "${row.payable.name}".`
      )
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Unable to record payment.'
      )
    } finally {
      setSaving(false)
    }
  }

  // Installment filters.
  const filteredRows = useMemo(() => {
    return rows.filter(row => {
        // Filter by status
        if (activeFilter === 'Outstanding' && row.remainingCents <= 0) {
        return false
        }

        if (
        activeFilter === 'Overdue' &&
        row.status !== 'Overdue' &&
        row.status !== 'PartiallyPaidOverdue'
        ) {
        return false
        }

        if (activeFilter === 'Paid' && row.status !== 'Paid') {
        return false
        }

        // Filter by person
        if (
        activePersonFilter !== 'All' &&
        row.payable.personId !== activePersonFilter
        ) {
        return false
        }

        return true
    })
    }, [rows, activeFilter, activePersonFilter])

  const availablePeople = useMemo(() => {
    return Array.from(
        new Map(
        rows.map(row => [
            row.payable.personId,
            row.personName
        ])
        ).entries()
    )
        .map(([id, name]) => ({ id, name }))
        .sort((a, b) => a.name.localeCompare(b.name))
    }, [rows])

  // Pagination calculations.
  const totalPages = Math.max(
    1,
    Math.ceil(filteredRows.length / pageSize)
  )

  const safeCurrentPage = Math.min(currentPage, totalPages)

  const startIndex = (safeCurrentPage - 1) * pageSize

  const paginatedRows = useMemo(() => {
    return filteredRows.slice(startIndex, startIndex + pageSize)
  }, [filteredRows, startIndex, pageSize])

  const firstDisplayedItem =
    filteredRows.length === 0 ? 0 : startIndex + 1

  const lastDisplayedItem = Math.min(
    startIndex + pageSize,
    filteredRows.length
  )

  // Keep current page within the available page range.
  useEffect(() => {
    if (currentPage !== safeCurrentPage) {
      setCurrentPage(safeCurrentPage)
    }
  }, [currentPage, safeCurrentPage])

  // Payment summary cards.
  const totalCollected = rows.reduce(
    (total, row) => total + row.paidCents,
    0
  )

  const totalOutstanding = rows.reduce(
    (total, row) => total + row.remainingCents,
    0
  )

  const totalOverdue = rows.reduce(
    (total, row) =>
      row.status === 'Overdue' ||
      row.status === 'PartiallyPaidOverdue'
        ? total + row.remainingCents
        : total,
    0
  )

  // Group installments by payable agreement for bulk payment.
  const bulkPayableSummaries = useMemo(() => {
    const summaries = new Map<string, BulkPayableSummary>()

    for (const row of rows) {
      let summary = summaries.get(row.payable.id)

      if (!summary) {
        summary = {
          payable: row.payable,
          personName: row.personName,
          remainingCents: 0,
          unpaidInstallmentCount: 0
        }

        summaries.set(row.payable.id, summary)
      }

      summary.remainingCents += row.remainingCents

      if (row.remainingCents > 0) {
        summary.unpaidInstallmentCount += 1
      }
    }

    return Array.from(summaries.values())
      .filter(summary => summary.remainingCents > 0)
      .sort((a, b) => a.payable.name.localeCompare(b.payable.name))
  }, [rows])

  // Bulk payment form handlers.
  function openBulkPaymentForm(summary: BulkPayableSummary) {
    setError('')
    setSuccess('')

    setActiveInstallmentId(null)

    setActiveBulkPayableId(summary.payable.id)
    setBulkPaymentAmount((summary.remainingCents / 100).toFixed(2))
    setBulkPaymentDate(getTodayDate())
    setBulkPaymentMethod('Cash')
    setBulkReferenceNumber('')
    setBulkNotes('')
  }

  function closeBulkPaymentForm() {
    setActiveBulkPayableId(null)
    setBulkPaymentAmount('')
    setBulkReferenceNumber('')
    setBulkNotes('')
  }

  async function handleBulkPaymentSubmit(
    event: FormEvent<HTMLFormElement>,
    summary: BulkPayableSummary
  ) {
    event.preventDefault()

    setError('')
    setSuccess('')

    try {
      const amountCents = pesoToCents(Number(bulkPaymentAmount))

      if (!Number.isSafeInteger(amountCents) || amountCents <= 0) {
        throw new Error('Enter a valid bulk payment amount.')
      }

      if (amountCents > summary.remainingCents) {
        throw new Error(
          `Maximum payable balance is ${formatPeso(summary.remainingCents)}.`
        )
      }

      if (!bulkPaymentDate) {
        throw new Error('Please select a payment date.')
      }

      setSaving(true)

      const allocations = await recordBulkPayment(
        summary.payable.id,
        amountCents,
        bulkPaymentDate,
        bulkPaymentMethod,
        bulkNotes,
        bulkReferenceNumber
      )

      closeBulkPaymentForm()
      await loadPayments()

      setSuccess(
        `Bulk payment of ${formatPeso(amountCents)} recorded and allocated across ${allocations.length} installment(s).`
      )
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Unable to record bulk payment.'
      )
    } finally {
      setSaving(false)
    }
  }

  // Reverse an individual payment or an entire bulk receipt.
  async function handleReverseTransaction(
    transaction: PaymentTransaction
  ) {
    if (
      transaction.transactionType === 'Reversal' ||
      transaction.amountPaidCents <= 0
    ) {
      return
    }

    const reason = window.prompt(
      'Why are you reversing this payment?\n\nExample: Incorrect amount, duplicate payment, or incorrect payment date.'
    )

    if (!reason?.trim()) return

    const confirmed = window.confirm(
      transaction.paymentGroupId
        ? 'This will reverse the entire bulk receipt and all its installment allocations. Continue?'
        : 'This will reverse the payment and restore the installment balance. Continue?'
    )

    if (!confirmed) return

    try {
      setSaving(true)
      setError('')
      setSuccess('')

      if (transaction.paymentGroupId) {
        const reversals = await reverseBulkPayment(
          transaction.paymentGroupId,
          reason,
          getTodayDate()
        )

        setSuccess(
          `Bulk receipt reversed. ${reversals.length} installment allocation(s) were reversed. You can now record the corrected payment.`
        )
      } else {
        await reversePaymentTransaction(
          transaction.id,
          reason,
          getTodayDate()
        )

        setSuccess(
          'Payment reversed successfully. You can now record the corrected payment.'
        )
      }

      await loadPayments()
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Unable to reverse payment.'
      )
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="space-y-6">
      {/* Page heading */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-2xl font-bold text-slate-900">
            Payments
          </h2>

          <p className="mt-1 text-sm text-slate-500">
            Record collections and track installment balances.
          </p>
        </div>

        <button
          type="button"
          onClick={() => void loadPayments()}
          disabled={loading}
          className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-600 hover:bg-slate-50 disabled:opacity-50"
        >
          Refresh
        </button>
      </div>

      {/* Feedback messages */}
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

      {/* Payment summary */}
      <section className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-sm text-slate-500">Collected</p>
          <p className="mt-2 text-xl font-bold text-emerald-600">
            {formatPeso(totalCollected)}
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-sm text-slate-500">Outstanding</p>
          <p className="mt-2 text-xl font-bold text-slate-900">
            {formatPeso(totalOutstanding)}
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-sm text-slate-500">Overdue</p>
          <p className="mt-2 text-xl font-bold text-red-600">
            {formatPeso(totalOverdue)}
          </p>
        </div>
      </section>

      {/* Bulk payment by agreement */}
      <section className="space-y-4">
        <div>
          <h3 className="text-lg font-semibold text-slate-900">
            Bulk Payment by Agreement
          </h3>

          <p className="mt-1 text-sm text-slate-500">
            Record one lump-sum collection and automatically apply it
            to previous and future installments of the selected agreement.
          </p>
        </div>

        {bulkPayableSummaries.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-300 bg-white p-5 text-center">
            <p className="text-sm text-slate-500">
              There are no outstanding agreements for bulk payment.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
            {bulkPayableSummaries.map(summary => {
              const isOpen =
                activeBulkPayableId === summary.payable.id

              return (
                <article
                  key={summary.payable.id}
                  className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <h4 className="font-semibold text-slate-900">
                        {summary.payable.name}
                      </h4>

                      <p className="mt-1 text-sm text-slate-500">
                        {summary.personName}
                      </p>

                      <p className="mt-3 text-xs text-slate-500">
                        {summary.unpaidInstallmentCount} unpaid installment(s)
                      </p>

                      <p className="mt-1 text-xl font-bold text-red-600">
                        {formatPeso(summary.remainingCents)}
                      </p>

                      <p className="text-xs text-slate-500">
                        Total outstanding balance
                      </p>
                    </div>

                    <button
                      type="button"
                      onClick={() =>
                        isOpen
                          ? closeBulkPaymentForm()
                          : openBulkPaymentForm(summary)
                      }
                      className="shrink-0 rounded-lg bg-slate-900 px-3 py-2 text-xs font-semibold text-white hover:bg-slate-700"
                    >
                      {isOpen ? 'Close' : 'Bulk Payment'}
                    </button>
                  </div>

                  {isOpen && (
                    <form
                      onSubmit={event =>
                        void handleBulkPaymentSubmit(event, summary)
                      }
                      className="mt-4 space-y-4 border-t border-slate-200 pt-4"
                    >
                      <div className="rounded-lg bg-blue-50 p-3 text-xs leading-relaxed text-blue-800">
                        Your payment will first cover the oldest unpaid
                        installment, then continue into subsequent and
                        future installments. The last installment may
                        receive a partial payment.
                      </div>

                      <div>
                        <label className="mb-1 block text-sm font-medium text-slate-700">
                          Total Payment Amount (₱)
                        </label>

                        <input
                          type="number"
                          min="0.01"
                          max={(summary.remainingCents / 100).toFixed(2)}
                          step="0.01"
                          required
                          value={bulkPaymentAmount}
                          onChange={event =>
                            setBulkPaymentAmount(event.target.value)
                          }
                          className="w-full rounded-lg border border-slate-300 px-3 py-3 text-sm"
                        />

                        <p className="mt-1 text-xs text-slate-500">
                          Maximum: {formatPeso(summary.remainingCents)}
                        </p>
                      </div>

                      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                        <div>
                          <label className="mb-1 block text-sm font-medium text-slate-700">
                            Payment Date
                          </label>

                          <input
                            type="date"
                            required
                            value={bulkPaymentDate}
                            onChange={event =>
                              setBulkPaymentDate(event.target.value)
                            }
                            className="w-full rounded-lg border border-slate-300 bg-white px-3 py-3 text-sm"
                          />
                        </div>

                        <div>
                          <label className="mb-1 block text-sm font-medium text-slate-700">
                            Payment Method
                          </label>

                          <select
                            value={bulkPaymentMethod}
                            onChange={event =>
                              setBulkPaymentMethod(
                                event.target.value as PaymentMethod
                              )
                            }
                            className="w-full rounded-lg border border-slate-300 bg-white px-3 py-3 text-sm"
                          >
                            {paymentMethods.map(method => (
                              <option key={method} value={method}>
                                {formatPaymentMethod(method)}
                              </option>
                            ))}
                          </select>
                        </div>
                      </div>

                      <div>
                        <label className="mb-1 block text-sm font-medium text-slate-700">
                          Reference Number
                        </label>

                        <input
                          type="text"
                          value={bulkReferenceNumber}
                          onChange={event =>
                            setBulkReferenceNumber(event.target.value)
                          }
                          maxLength={100}
                          placeholder="Optional"
                          className="w-full rounded-lg border border-slate-300 bg-white px-3 py-3 text-sm"
                        />
                      </div>

                      <div>
                        <label className="mb-1 block text-sm font-medium text-slate-700">
                          Notes
                        </label>

                        <textarea
                          rows={2}
                          maxLength={500}
                          value={bulkNotes}
                          onChange={event =>
                            setBulkNotes(event.target.value)
                          }
                          placeholder="Optional payment notes"
                          className="w-full rounded-lg border border-slate-300 bg-white px-3 py-3 text-sm"
                        />
                      </div>

                      <div className="flex flex-col-reverse justify-end gap-2 sm:flex-row">
                        <button
                          type="button"
                          onClick={closeBulkPaymentForm}
                          disabled={saving}
                          className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium text-slate-600 hover:bg-slate-50"
                        >
                          Cancel
                        </button>

                        <button
                          type="submit"
                          disabled={saving}
                          className="rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
                        >
                          {saving ? 'Processing...' : 'Confirm Bulk Payment'}
                        </button>
                      </div>
                    </form>
                  )}
                </article>
              )
            })}
          </div>
        )}
      </section>

      {/* Individual installment records */}
      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        {/* Heading and filters */}
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
        <div>
            <h3 className="font-semibold text-slate-900">
            Installment Records
            </h3>

            <p className="mt-1 text-xs text-slate-500">
            {filteredRows.length} installment(s) found
            </p>
        </div>

        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            {/* Status filter */}
            <select
            value={activeFilter}
            onChange={event => {
                setActiveFilter(event.target.value as PaymentFilter)
                setCurrentPage(1)
            }}
            className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-700"
            >
            <option value="All">All statuses</option>
            <option value="Outstanding">Outstanding</option>
            <option value="Overdue">Overdue</option>
            <option value="Paid">Paid</option>
            </select>

            {/* Person filter */}
            <select
            value={activePersonFilter}
            onChange={event => {
                setActivePersonFilter(event.target.value)
                setCurrentPage(1)
            }}
            className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-700"
            >
            <option value="All">All people</option>

            {availablePeople.map(person => (
                <option key={person.id} value={person.id}>
                {person.name}
                </option>
            ))}
            </select>
        </div>
        </div>

        <div className="mt-4">
          <PaymentHistorySort value={historySort} onChange={setHistorySort} />
        </div>

        {/* Pagination controls */}
        <div className="mt-4 flex flex-col gap-3 rounded-xl border border-slate-200 bg-slate-50 p-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <p className="text-sm font-semibold text-slate-800">
              Showing {firstDisplayedItem}–{lastDisplayedItem} of {filteredRows.length} installments
            </p>

            <p className="mt-1 text-xs text-slate-500">
              Page {safeCurrentPage} of {totalPages}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <label
              htmlFor="payments-page-size"
              className="text-xs font-medium text-slate-500"
            >
              Show
            </label>

            <select
              id="payments-page-size"
              value={pageSize}
              onChange={event => {
                setPageSize(Number(event.target.value))
                setCurrentPage(1)
              }}
              className="rounded-lg border border-slate-300 bg-white px-2 py-2 text-sm"
            >
              {pageSizeOptions.map(size => (
                <option key={size} value={size}>
                  {size}
                </option>
              ))}
            </select>

            <button
              type="button"
              onClick={() =>
                setCurrentPage(page => Math.max(1, page - 1))
              }
              disabled={safeCurrentPage === 1 || loading}
              className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-40"
            >
              Previous
            </button>

            <button
              type="button"
              onClick={() =>
                setCurrentPage(page => Math.min(totalPages, page + 1))
              }
              disabled={safeCurrentPage >= totalPages || loading}
              className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-40"
            >
              Next
            </button>
          </div>
        </div>

        {/* Installment list */}
        {loading ? (
          <p className="mt-6 text-sm text-slate-500">
            Loading payment records...
          </p>
        ) : filteredRows.length === 0 ? (
          <div className="mt-6 rounded-xl border border-dashed border-slate-300 p-8 text-center">
            <p className="font-medium text-slate-800">
              No installments found
            </p>

            <p className="mt-2 text-sm text-slate-500">
              Create a payable agreement first, or choose another filter.
            </p>
          </div>
        ) : (
          <div className="mt-5 space-y-4">
            {paginatedRows.map(row => {
              const isFormOpen =
                activeInstallmentId === row.installment.id

              const sortedTransactions = sortPaymentHistory(
                row.transactions,
                historySort
              )

              return (
                <article
                  key={row.installment.id}
                  className="rounded-xl border border-slate-200 p-4"
                >
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <h4 className="font-semibold text-slate-900">
                          {row.payable.name}
                        </h4>

                        <span
                          className={`rounded-full px-2.5 py-1 text-xs font-medium ${getStatusClass(row.status)}`}
                        >
                          {getStatusLabel(row.status)}
                        </span>
                      </div>

                      <p className="mt-1 text-sm text-slate-500">
                        {row.personName}
                      </p>

                      <p className="mt-2 text-xs text-slate-500">
                        {row.payable.paymentType === 'OneTime'
                          ? 'One-time payment'
                          : `Installment ${row.installment.installmentNumber}`}
                        {' · '}Due {formatDate(row.installment.dueDate)}
                      </p>
                    </div>

                    {row.remainingCents > 0 && (
                    <button
                    type="button"
                    onClick={() =>
                        isFormOpen
                        ? closePaymentForm()
                        : openPaymentForm(row)
                    }
                    title={isFormOpen ? 'Close' : 'Record Payment'}
                    aria-label={isFormOpen ? 'Close' : 'Record Payment'}
                    className={`bm-icon-button ${
                        isFormOpen
                        ? 'bm-icon-button-danger'
                        : 'bm-icon-button-primary'
                    }`}
                    >
                    {isFormOpen ? <X size={18} /> : <Wallet size={18} />}
                    </button>

                    )}
                  </div>

                  {/* Installment amounts */}
                  <div className="mt-4 grid grid-cols-3 gap-2 rounded-lg bg-slate-50 p-3">
                    <div>
                      <p className="text-xs text-slate-500">Due</p>
                      <p className="mt-1 text-sm font-semibold text-slate-900">
                        {formatPeso(row.installment.amountDueCents)}
                      </p>
                    </div>

                    <div>
                      <p className="text-xs text-slate-500">Paid</p>
                      <p className="mt-1 text-sm font-semibold text-emerald-700">
                        {formatPeso(row.paidCents)}
                      </p>
                    </div>

                    <div>
                      <p className="text-xs text-slate-500">Remaining</p>
                      <p className="mt-1 text-sm font-semibold text-slate-900">
                        {formatPeso(row.remainingCents)}
                      </p>
                    </div>
                  </div>

                  {/* Individual payment form */}
                  {isFormOpen && (
                    <form
                      onSubmit={event =>
                        void handlePaymentSubmit(event, row)
                      }
                      className="mt-4 space-y-4 rounded-xl border border-slate-200 bg-slate-50 p-4"
                    >
                      <h5 className="font-semibold text-slate-900">
                        Record a Payment
                      </h5>

                      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                        <div>
                          <label className="mb-1 block text-sm font-medium text-slate-700">
                            Amount (₱)
                          </label>

                          <input
                            type="number"
                            min="0.01"
                            max={(row.remainingCents / 100).toFixed(2)}
                            step="0.01"
                            required
                            value={paymentAmount}
                            onChange={event =>
                              setPaymentAmount(event.target.value)
                            }
                            className="w-full rounded-lg border border-slate-300 bg-white px-3 py-3 text-sm"
                          />

                          <p className="mt-1 text-xs text-slate-500">
                            Maximum: {formatPeso(row.remainingCents)}
                          </p>
                        </div>

                        <div>
                          <label className="mb-1 block text-sm font-medium text-slate-700">
                            Payment Date
                          </label>

                          <input
                            type="date"
                            required
                            value={paymentDate}
                            onChange={event =>
                              setPaymentDate(event.target.value)
                            }
                            className="w-full rounded-lg border border-slate-300 bg-white px-3 py-3 text-sm"
                          />
                        </div>

                        <div>
                          <label className="mb-1 block text-sm font-medium text-slate-700">
                            Payment Method
                          </label>

                          <select
                            value={paymentMethod}
                            onChange={event =>
                              setPaymentMethod(
                                event.target.value as PaymentMethod
                              )
                            }
                            className="w-full rounded-lg border border-slate-300 bg-white px-3 py-3 text-sm"
                          >
                            {paymentMethods.map(method => (
                              <option key={method} value={method}>
                                {formatPaymentMethod(method)}
                              </option>
                            ))}
                          </select>
                        </div>

                        <div>
                          <label className="mb-1 block text-sm font-medium text-slate-700">
                            Reference Number
                          </label>

                          <input
                            type="text"
                            value={referenceNumber}
                            onChange={event =>
                              setReferenceNumber(event.target.value)
                            }
                            maxLength={100}
                            placeholder="Optional"
                            className="w-full rounded-lg border border-slate-300 bg-white px-3 py-3 text-sm"
                          />
                        </div>
                      </div>

                      <div>
                        <label className="mb-1 block text-sm font-medium text-slate-700">
                          Notes
                        </label>

                        <textarea
                          value={notes}
                          onChange={event => setNotes(event.target.value)}
                          rows={2}
                          maxLength={500}
                          placeholder="Optional payment notes"
                          className="w-full rounded-lg border border-slate-300 bg-white px-3 py-3 text-sm"
                        />
                      </div>

                      <div className="flex flex-col-reverse justify-end gap-2 sm:flex-row">
                        <button
                          type="button"
                          onClick={closePaymentForm}
                          disabled={saving}
                          className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-600 hover:bg-slate-100"
                        >
                          Cancel
                        </button>

                        <button
                          type="submit"
                          disabled={saving}
                          className="rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
                        >
                          {saving ? 'Saving...' : 'Save Payment'}
                        </button>
                      </div>
                    </form>
                  )}

                  {/* Payment history */}
                  <details className="mt-4 border-t border-slate-100 pt-3">
                    <summary className="cursor-pointer text-sm font-semibold text-slate-700">
                      Payment History ({row.transactions.length})
                    </summary>

                    {sortedTransactions.length === 0 ? (
                      <p className="mt-3 text-sm text-slate-500">
                        No payments recorded yet.
                      </p>
                    ) : (
                      <div className="mt-3 space-y-3">
                        {sortedTransactions.map(transaction => {
                          const isReversal =
                            transaction.transactionType === 'Reversal' ||
                            transaction.amountPaidCents < 0

                          const alreadyReversed = row.transactions.some(
                            item =>
                              item.reversesTransactionId === transaction.id
                          )

                          return (
                            <div
                              key={transaction.id}
                              className="rounded-lg border border-slate-200 bg-white p-3"
                            >
                              <div className="flex items-center justify-between gap-3">
                                <div>
                                  <p className="text-sm font-medium text-slate-800">
                                    Payment date: {formatDate(transaction.paymentDate)}
                                  </p>

                                  <p className="mt-1 text-xs text-slate-500">
                                    Recorded: {formatRecordedAt(transaction.createdAt)}
                                  </p>

                                  <p className="mt-1 text-xs text-slate-500">
                                    {formatPaymentMethod(transaction.paymentMethod)}
                                  </p>
                                </div>

                                <p
                                  className={`text-sm font-semibold ${
                                    isReversal
                                      ? 'text-red-600'
                                      : 'text-emerald-700'
                                  }`}
                                >
                                  {isReversal ? '-' : '+'}
                                  {formatPeso(Math.abs(transaction.amountPaidCents))}
                                </p>
                              </div>

                              <div className="mt-2 flex flex-wrap gap-2">
                                {isReversal && (
                                  <span className="rounded-full bg-red-50 px-2 py-1 text-[10px] font-semibold text-red-700">
                                    Reversal
                                  </span>
                                )}

                                {!isReversal && alreadyReversed && (
                                  <span className="rounded-full bg-slate-100 px-2 py-1 text-[10px] font-semibold text-slate-600">
                                    Reversed
                                  </span>
                                )}

                                {transaction.paymentGroupId && (
                                  <span className="rounded-full bg-blue-50 px-2 py-1 text-[10px] font-semibold text-blue-700">
                                    Bulk payment
                                  </span>
                                )}
                              </div>

                              {transaction.referenceNumber && (
                                <p className="mt-2 text-xs text-slate-500">
                                  Reference: {transaction.referenceNumber}
                                </p>
                              )}

                              {transaction.paymentGroupId && (
                                <p className="mt-1 text-xs text-slate-500">
                                  Original receipt: {formatPeso(
                                    transaction.paymentGroupTotalCents ??
                                    Math.abs(transaction.amountPaidCents)
                                  )}
                                </p>
                              )}

                              {transaction.reversalReason && (
                                <p className="mt-2 rounded-md bg-red-50 p-2 text-xs text-red-700">
                                  Reversal reason: {transaction.reversalReason}
                                </p>
                              )}

                              {transaction.notes && (
                                <p className="mt-1 text-xs text-slate-500">
                                  Notes: {transaction.notes}
                                </p>
                              )}

                              {!isReversal && !alreadyReversed && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    void handleReverseTransaction(transaction)
                                  }
                                  disabled={saving}
                                  className="mt-3 rounded-lg border border-red-200 px-3 py-2 text-xs font-semibold text-red-600 hover:bg-red-50 disabled:opacity-50"
                                >
                                  {transaction.paymentGroupId
                                    ? 'Reverse Entire Receipt'
                                    : 'Reverse / Correct Payment'}
                                </button>
                              )}
                            </div>
                          )
                        })}
                      </div>
                    )}
                  </details>
                </article>
              )
            })}
          </div>
        )}
      </section>
    </div>
  )
}
