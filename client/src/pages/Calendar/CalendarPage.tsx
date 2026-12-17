
import { useCallback, useEffect, useMemo, useState } from 'react'

import { db } from '../../db/database'
import { formatPeso } from '../../utils/currency'

import type { Installment } from '../../types/installment'
import type { Payable } from '../../types/payable'
import type {
  PaymentMethod,
  PaymentTransaction
} from '../../types/payment'

interface CalendarEntry {
  installment: Installment
  payable: Payable
  personName: string
  transactions: PaymentTransaction[]
  paidCents: number
  remainingCents: number
  status: InstallmentStatus
}

type InstallmentStatus =
  | 'Upcoming'
  | 'DueToday'
  | 'Overdue'
  | 'PartiallyPaid'
  | 'PartiallyPaidOverdue'
  | 'Paid'

function getTodayDate(): string {
  const today = new Date()
  const year = today.getFullYear()
  const month = String(today.getMonth() + 1).padStart(2, '0')
  const day = String(today.getDate()).padStart(2, '0')

  return `${year}-${month}-${day}`
}

function formatLocalDate(date: Date): string {
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')

  return `${year}-${month}-${day}`
}

function formatDate(value: string): string {
  return new Date(`${value}T00:00:00`).toLocaleDateString('en-PH', {
    year: 'numeric',
    month: 'short',
    day: 'numeric'
  })
}

function formatPaymentMethod(method: PaymentMethod): string {
  return method.replace(/([A-Z])/g, ' $1').trim()
}

function getStatus(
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

  if (isOverdue) return 'Overdue'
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

function getDayIndicatorClass(dayEntries: CalendarEntry[]): string {
  if (dayEntries.length === 0) {
    return ''
  }

  if (dayEntries.every(entry => entry.status === 'Paid')) {
    return 'bg-emerald-500'
  }

  if (
    dayEntries.some(
      entry =>
        entry.status === 'Overdue' ||
        entry.status === 'PartiallyPaidOverdue'
    )
  ) {
    return 'bg-red-500'
  }

  if (dayEntries.some(entry => entry.status === 'DueToday')) {
    return 'bg-amber-500'
  }

  return 'bg-blue-500'
}

function CalendarPage() {
  const today = getTodayDate()

  const [entries, setEntries] = useState<CalendarEntry[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  const [viewDate, setViewDate] = useState(() => {
    const now = new Date()
    return new Date(now.getFullYear(), now.getMonth(), 1)
  })

  const [selectedDate, setSelectedDate] = useState(today)

  const loadCalendar = useCallback(async () => {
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

      const calendarEntries: CalendarEntry[] = []

      for (const installment of installmentsData) {
        const payable = activePayables.get(installment.payableId)

        if (!payable) continue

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

        calendarEntries.push({
          installment,
          payable,
          personName:
            peopleById.get(payable.personId)?.name ?? 'Unknown person',
          transactions,
          paidCents,
          remainingCents,
          status: getStatus(
            installment.dueDate,
            paidCents,
            remainingCents,
            today
          )
        })
      }

      calendarEntries.sort((a, b) =>
        a.installment.dueDate.localeCompare(b.installment.dueDate)
      )

      setEntries(calendarEntries)
    } catch {
      setError('Unable to load the calendar schedule.')
    } finally {
      setLoading(false)
    }
  }, [today])

  useEffect(() => {
    void loadCalendar()
  }, [loadCalendar])

  const year = viewDate.getFullYear()
  const month = viewDate.getMonth()

  const monthKey =
    `${year}-${String(month + 1).padStart(2, '0')}`

  const monthLabel = viewDate.toLocaleDateString('en-PH', {
    month: 'long',
    year: 'numeric'
  })

  const monthEntries = useMemo(
    () =>
      entries.filter(entry =>
        entry.installment.dueDate.startsWith(monthKey)
      ),
    [entries, monthKey]
  )

  const entriesByDate = useMemo(() => {
    const result = new Map<string, CalendarEntry[]>()

    for (const entry of monthEntries) {
      const date = entry.installment.dueDate
      const existing = result.get(date) ?? []

      existing.push(entry)
      result.set(date, existing)
    }

    return result
  }, [monthEntries])

  const monthlyScheduled = monthEntries.reduce(
    (total, entry) =>
      total + entry.installment.amountDueCents,
    0
  )

  const monthlyOutstanding = monthEntries.reduce(
    (total, entry) => total + entry.remainingCents,
    0
  )

  const monthlyOverdue = monthEntries.reduce(
    (total, entry) =>
      entry.installment.dueDate < today
        ? total + entry.remainingCents
        : total,
    0
  )

  // Payments are counted by the date they were actually received,
  // including payments against installments from earlier months.
  const paymentsReceivedThisMonth = entries.reduce(
    (total, entry) =>
      total +
      entry.transactions.reduce(
        (transactionTotal, transaction) =>
          transaction.paymentDate.startsWith(monthKey)
            ? transactionTotal + transaction.amountPaidCents
            : transactionTotal,
        0
      ),
    0
  )

  const selectedEntries = entriesByDate.get(selectedDate) ?? []

  const selectedDayTotal = selectedEntries.reduce(
    (total, entry) =>
      total + entry.installment.amountDueCents,
    0
  )

  const firstDayOfMonth = new Date(year, month, 1).getDay()
  const daysInMonth = new Date(year, month + 1, 0).getDate()

  const calendarCellCount =
    Math.ceil((firstDayOfMonth + daysInMonth) / 7) * 7

  const calendarDates = Array.from(
    { length: calendarCellCount },
    (_, index) =>
      formatLocalDate(
        new Date(year, month, index - firstDayOfMonth + 1)
      )
  )

  function selectCalendarDate(date: string) {
    setSelectedDate(date)

    if (!date.startsWith(monthKey)) {
        const [selectedYear, selectedMonth] = date
        .split('-')
        .map(Number)

        setViewDate(
        new Date(selectedYear, selectedMonth - 1, 1)
        )
    }
 }

  function changeMonth(offset: number) {
    const newDate = new Date(year, month + offset, 1)

    setViewDate(newDate)
    setSelectedDate(formatLocalDate(newDate))
  }

  function goToToday() {
    const now = new Date()

    setViewDate(new Date(now.getFullYear(), now.getMonth(), 1))
    setSelectedDate(getTodayDate())
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-2xl font-bold text-slate-900">
            Calendar & Monthly Schedule
          </h2>

          <p className="mt-1 text-sm text-slate-500">
            View scheduled installments, collections, and payment history.
          </p>
        </div>

        <button
          type="button"
          onClick={() => void loadCalendar()}
          disabled={loading}
          className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-600 hover:bg-slate-50 disabled:opacity-50"
        >
          Refresh
        </button>
      </div>

      {error && (
        <div className="rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-700">
          {error}
        </div>
      )}

      {/* Monthly summary */}
      <section className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-sm text-slate-500">
            Scheduled This Month
          </p>

          <p className="mt-2 text-xl font-bold text-slate-900">
            {formatPeso(monthlyScheduled)}
          </p>

          <p className="mt-1 text-xs text-slate-400">
            {monthEntries.length} installment(s)
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-sm text-slate-500">
            Outstanding This Month
          </p>

          <p className="mt-2 text-xl font-bold text-blue-600">
            {formatPeso(monthlyOutstanding)}
          </p>

          <p className="mt-1 text-xs text-slate-400">
            Remaining balances on this month's schedule
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-sm text-slate-500">
            Payments Received This Month
          </p>

          <p className="mt-2 text-xl font-bold text-emerald-600">
            {formatPeso(paymentsReceivedThisMonth)}
          </p>

          <p className="mt-1 text-xs text-slate-400">
            Based on actual payment dates
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-sm text-slate-500">
            Overdue This Month
          </p>

          <p className="mt-2 text-xl font-bold text-red-600">
            {formatPeso(monthlyOverdue)}
          </p>

          <p className="mt-1 text-xs text-slate-400">
            Remaining balances past their due dates
          </p>
        </div>
      </section>

      {/* Calendar */}
      <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5">
        <div className="mb-5 flex items-center justify-between gap-3">
          <div>
            <h3 className="text-lg font-bold text-slate-900">
              {monthLabel}
            </h3>

            <p className="mt-1 text-xs text-slate-500">
              Select a date to view its scheduled installments.
            </p>
          </div>

          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => changeMonth(-1)}
              aria-label="Previous month"
              className="rounded-lg border border-slate-300 px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              ‹
            </button>

            <button
              type="button"
              onClick={goToToday}
              className="rounded-lg border border-slate-300 px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              Today
            </button>

            <button
              type="button"
              onClick={() => changeMonth(1)}
              aria-label="Next month"
              className="rounded-lg border border-slate-300 px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              ›
            </button>
          </div>
        </div>

        {loading ? (
          <p className="py-10 text-center text-sm text-slate-500">
            Loading calendar...
          </p>
        ) : (
          <>
            <div className="grid grid-cols-7 gap-1 sm:gap-2">
              {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map(day => (
                <div
                  key={day}
                  className="py-2 text-center text-xs font-semibold text-slate-500"
                >
                  {day}
                </div>
              ))}

              {calendarDates.map(date => {
                const dayEntries = entriesByDate.get(date) ?? []
                const isCurrentMonth = date.startsWith(monthKey)
                const isSelected = selectedDate === date
                const isToday = date === today

                const dateDay = Number(date.slice(-2))
                const dayTotal = dayEntries.reduce(
                  (total, entry) =>
                    total + entry.installment.amountDueCents,
                  0
                )

                const indicatorClass =
                  getDayIndicatorClass(dayEntries)

                return (
                  <button
                    key={date}
                    type="button"
                    onClick={() => selectCalendarDate(date)}
                    className={`min-h-[86px] overflow-hidden rounded-lg border p-1.5 text-left transition-colors sm:min-h-[108px] sm:p-2 ${
                      isSelected
                        ? 'border-slate-900 bg-slate-100 ring-1 ring-slate-900'
                        : 'border-slate-100 hover:border-slate-300 hover:bg-slate-50'
                    } ${
                      isCurrentMonth
                        ? 'text-slate-900'
                        : 'bg-slate-50 text-slate-300'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1">
                      <span
                        className={`flex h-6 w-6 items-center justify-center rounded-full text-xs font-semibold ${
                          isToday
                            ? 'bg-slate-900 text-white'
                            : ''
                        }`}
                      >
                        {dateDay}
                      </span>

                      {dayEntries.length > 0 && (
                        <span className="text-[10px] text-slate-500 sm:text-xs">
                          {dayEntries.length}
                        </span>
                      )}
                    </div>

                    {dayEntries.length > 0 && (
                      <div className="mt-2 space-y-1">
                        <div className="flex items-center gap-1">
                          <span
                            className={`h-1.5 w-1.5 shrink-0 rounded-full ${indicatorClass}`}
                          />

                          <span className="truncate text-[10px] font-medium text-slate-600 sm:text-xs">
                            {dayEntries.length} due
                          </span>
                        </div>

                        <p className="truncate text-[10px] font-semibold text-slate-800 sm:text-xs">
                          {formatPeso(dayTotal)}
                        </p>
                      </div>
                    )}
                  </button>
                )
              })}
            </div>

            <div className="mt-4 flex flex-wrap gap-x-4 gap-y-2 border-t border-slate-100 pt-4">
              <div className="flex items-center gap-2 text-xs text-slate-500">
                <span className="h-2 w-2 rounded-full bg-emerald-500" />
                All paid
              </div>

              <div className="flex items-center gap-2 text-xs text-slate-500">
                <span className="h-2 w-2 rounded-full bg-blue-500" />
                Scheduled / partial
              </div>

              <div className="flex items-center gap-2 text-xs text-slate-500">
                <span className="h-2 w-2 rounded-full bg-amber-500" />
                Due today
              </div>

              <div className="flex items-center gap-2 text-xs text-slate-500">
                <span className="h-2 w-2 rounded-full bg-red-500" />
                Overdue
              </div>
            </div>
          </>
        )}
      </section>

      {/* Selected day schedule */}
      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h3 className="text-lg font-bold text-slate-900">
              {formatDate(selectedDate)}
            </h3>

            <p className="mt-1 text-sm text-slate-500">
              {selectedEntries.length} scheduled installment(s)
            </p>
          </div>

          {selectedEntries.length > 0 && (
            <div className="text-left sm:text-right">
              <p className="text-xs text-slate-500">
                Total Scheduled
              </p>

              <p className="mt-1 text-xl font-bold text-slate-900">
                {formatPeso(selectedDayTotal)}
              </p>
            </div>
          )}
        </div>

        {selectedEntries.length === 0 ? (
          <div className="mt-5 rounded-xl border border-dashed border-slate-300 p-8 text-center">
            <p className="font-medium text-slate-800">
              No scheduled payments
            </p>

            <p className="mt-2 text-sm text-slate-500">
              There are no installment due dates on this day.
            </p>
          </div>
        ) : (
          <div className="mt-5 space-y-4">
            {selectedEntries.map(entry => {
              const sortedTransactions = [...entry.transactions].sort(
                (a, b) =>
                  b.paymentDate.localeCompare(a.paymentDate)
              )

              return (
                <article
                  key={entry.installment.id}
                  className="rounded-xl border border-slate-200 p-4"
                >
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                    <div>
                      <h4 className="font-semibold text-slate-900">
                        {entry.payable.name}
                      </h4>

                      <p className="mt-1 text-sm text-slate-500">
                        {entry.personName}
                      </p>

                      <p className="mt-1 text-xs text-slate-500">
                        {entry.payable.paymentType === 'OneTime'
                          ? 'One-time payment'
                          : `Installment ${entry.installment.installmentNumber}`}
                      </p>
                    </div>

                    <span
                      className={`self-start rounded-full px-3 py-1 text-xs font-medium ${getStatusClass(entry.status)}`}
                    >
                      {getStatusLabel(entry.status)}
                    </span>
                  </div>

                  <div className="mt-4 grid grid-cols-3 gap-2 rounded-lg bg-slate-50 p-3">
                    <div>
                      <p className="text-xs text-slate-500">Due</p>
                      <p className="mt-1 text-sm font-semibold text-slate-900">
                        {formatPeso(entry.installment.amountDueCents)}
                      </p>
                    </div>

                    <div>
                      <p className="text-xs text-slate-500">Paid</p>
                      <p className="mt-1 text-sm font-semibold text-emerald-700">
                        {formatPeso(entry.paidCents)}
                      </p>
                    </div>

                    <div>
                      <p className="text-xs text-slate-500">Remaining</p>
                      <p className="mt-1 text-sm font-semibold text-slate-900">
                        {formatPeso(entry.remainingCents)}
                      </p>
                    </div>
                  </div>

                  <details className="mt-4 border-t border-slate-100 pt-3">
                    <summary className="cursor-pointer text-sm font-semibold text-slate-700">
                      Payment History ({entry.transactions.length})
                    </summary>

                    {sortedTransactions.length === 0 ? (
                      <p className="mt-3 text-sm text-slate-500">
                        No payments recorded yet.
                      </p>
                    ) : (
                      <div className="mt-3 space-y-2">
                        {sortedTransactions.map(transaction => (
                          <div
                            key={transaction.id}
                            className="rounded-lg border border-slate-200 bg-slate-50 p-3"
                          >
                            <div className="flex items-center justify-between gap-3">
                              <div>
                                <p className="text-sm font-medium text-slate-800">
                                  {formatDate(transaction.paymentDate)}
                                </p>

                                <p className="mt-1 text-xs text-slate-500">
                                  {formatPaymentMethod(transaction.paymentMethod)}
                                </p>
                              </div>

                              <p className="text-sm font-semibold text-emerald-700">
                                {transaction.amountPaidCents < 0 ? '-' : '+'}
                                {formatPeso(Math.abs(transaction.amountPaidCents))}
                              </p>
                            </div>

                            {transaction.referenceNumber && (
                              <p className="mt-2 text-xs text-slate-500">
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
                        ))}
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

export default CalendarPage
