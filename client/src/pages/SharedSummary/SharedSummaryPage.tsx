
import { useEffect, useState } from 'react'

import {
  getSharedSummary
} from '../../services/sharingService'

import type {
  BayadesuShareSnapshot
} from '../../services/shareSnapshotService'

import { formatPeso } from '../../utils/currency'
import {
  formatRecordedAt,
  sortPaymentHistory,
  type PaymentHistorySort as SortOption
} from '../../utils/paymentHistory'
import PaymentHistorySort from '../../components/PaymentHistorySort'

interface SharedSummaryPageProps {
  token: string
  nightMode: boolean
  onNightModeChange: (value: boolean) => void
}

interface MonthColumn {
  key: string
  year: number
  month: number
  label: string
}

function formatDate(value: string): string {
  const date = new Date(value)

  if (Number.isNaN(date.getTime())) {
    return value
  }

  return date.toLocaleDateString('en-PH', {
    year: 'numeric',
    month: 'short',
    day: 'numeric'
  })
}

function getYearMonth(value: string): {
  year: number
  month: number
} | null {
  // Use the date portion directly to avoid timezone shifts.
  const match = value.match(/^(\d{4})-(\d{2})/)

  if (match) {
    const year = Number(match[1])
    const month = Number(match[2])

    if (month >= 1 && month <= 12) {
      return { year, month }
    }
  }

  const date = new Date(value)

  if (Number.isNaN(date.getTime())) {
    return null
  }

  return {
    year: date.getFullYear(),
    month: date.getMonth() + 1
  }
}

function buildMonthColumns(
  snapshot: BayadesuShareSnapshot
): MonthColumn[] {
  const dates = snapshot.agreements.flatMap(agreement =>
    agreement.installments
      .map(installment => getYearMonth(installment.dueDate))
      .filter(
        (value): value is { year: number; month: number } =>
          value !== null
      )
  )

  if (dates.length === 0) {
    return []
  }

  const sorted = [...dates].sort(
    (a, b) =>
      a.year - b.year || a.month - b.month
  )

  const first = sorted[0]
  const last = sorted[sorted.length - 1]

  const columns: MonthColumn[] = []

  let year = first.year
  let month = first.month

  while (
    year < last.year ||
    (year === last.year && month <= last.month)
  ) {
    const date = new Date(Date.UTC(year, month - 1, 1))

    columns.push({
      key: `${year}-${String(month).padStart(2, '0')}`,
      year,
      month,
      label: date.toLocaleDateString('en-US', {
        month: 'short',
        timeZone: 'UTC'
      })
    })

    month++

    if (month > 12) {
      month = 1
      year++
    }
  }

  return columns
}

function SummaryCard({
  title,
  amount,
  color
}: {
  title: string
  amount: number
  color: string
}) {
  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
      <p className="text-sm font-medium text-slate-500">
        {title}
      </p>

      <p className={`mt-3 text-2xl font-bold ${color}`}>
        {formatPeso(amount)}
      </p>
    </div>
  )
}

function getStatus(
  paidCents: number,
  remainingCents: number
): 'Paid' | 'Partial' | 'Unpaid' {
  if (remainingCents <= 0) {
    return 'Paid'
  }

  if (paidCents > 0) {
    return 'Partial'
  }

  return 'Unpaid'
}

function getStatusStyle(status: string): string {
  switch (status) {
    case 'Paid':
      return 'bg-emerald-50 text-emerald-700'

    case 'Partial':
      return 'bg-amber-50 text-amber-700'

    default:
      return 'bg-red-50 text-red-700'
  }
}

function MonthlyCell({
  installments
}: {
  installments: BayadesuShareSnapshot['agreements'][number]['installments']
}) {
  if (installments.length === 0) {
    return (
      <td className="px-3 py-3 text-center text-slate-300">
        —
      </td>
    )
  }

  const amountDue = installments.reduce(
    (sum, item) => sum + item.amountDueCents,
    0
  )

  const paid = installments.reduce(
    (sum, item) => sum + item.paidCents,
    0
  )

  const remaining = installments.reduce(
    (sum, item) => sum + item.remainingCents,
    0
  )

  const status = getStatus(paid, remaining)

  return (
    <td className="min-w-[135px] border-l border-slate-100 px-3 py-3 align-top">
      <div className="space-y-1">
        <p className="font-semibold text-slate-900">
          {formatPeso(amountDue)}
        </p>

        <span
          className={`inline-block rounded-full px-2 py-0.5 text-[10px] font-semibold ${getStatusStyle(status)}`}
        >
          {status}
        </span>

        {paid > 0 && (
          <p className="text-xs text-emerald-600">
            Paid: {formatPeso(paid)}
          </p>
        )}

        {remaining > 0 && (
          <p className="text-xs text-slate-500">
            Unpaid: {formatPeso(remaining)}
          </p>
        )}
      </div>
    </td>
  )
}

export default function SharedSummaryPage({
  token,
  nightMode,
  onNightModeChange
}: SharedSummaryPageProps) {
  const [snapshot, setSnapshot] =
    useState<BayadesuShareSnapshot | null>(null)

  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [historySort, setHistorySort] =
    useState<SortOption>('recorded-newest')

  useEffect(() => {
    let mounted = true

    async function loadSummary() {
      try {
        setLoading(true)
        setError('')

        const result =
          await getSharedSummary<BayadesuShareSnapshot>(token)

        if (!mounted) return

        setSnapshot(result)
      } catch {
        if (mounted) {
          setError(
            'This sharing link is invalid, expired, or has been revoked.'
          )
        }
      } finally {
        if (mounted) {
          setLoading(false)
        }
      }
    }

    void loadSummary()

    return () => {
      mounted = false
    }
  }, [token])

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50 px-5">
        <p className="text-sm text-slate-500">
          Loading shared summary...
        </p>
      </div>
    )
  }

  if (error || !snapshot) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50 px-5">
        <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-8 text-center shadow-sm">
          <h1 className="text-xl font-bold text-slate-900">
            Shared Summary Unavailable
          </h1>

          <p className="mt-3 text-sm text-slate-500">
            {error || 'Unable to load this summary.'}
          </p>

          <p className="mt-6 text-xs text-slate-400">
            Bayadesu · Read-only sharing
          </p>
        </div>
      </div>
    )
  }

  const monthColumns = buildMonthColumns(snapshot)
  const sortedPayments = sortPaymentHistory(snapshot.payments, historySort)
  const missingRecordedDates = snapshot.payments.some(
    payment => formatRecordedAt(payment.createdAt) === 'Unavailable'
  )

  const yearGroups = monthColumns.reduce<
    { year: number; count: number }[]
  >((groups, column) => {
    const lastGroup = groups[groups.length - 1]

    if (lastGroup?.year === column.year) {
      lastGroup.count++
    } else {
      groups.push({
        year: column.year,
        count: 1
      })
    }

    return groups
  }, [])

  return (
    <div className="min-h-screen bg-slate-50">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto max-w-7xl px-5 py-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h1 className="text-2xl font-bold tracking-tight text-slate-900">
              Bayadesu
            </h1>
            <button
              type="button"
              role="switch"
              aria-label="Night Mode"
              aria-checked={nightMode}
              onClick={() => onNightModeChange(!nightMode)}
              className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              Night Mode: {nightMode ? 'On' : 'Off'}
            </button>
          </div>

          <p className="mt-1 text-sm text-slate-500">
            Shared Payable Summary
          </p>

          <div className="mt-4 flex flex-wrap items-center gap-2">
            <h2 className="text-xl font-bold text-slate-900">
              {snapshot.person.name}
            </h2>

            <span className="rounded-full bg-emerald-50 px-3 py-1 text-xs font-semibold text-emerald-700">
              Read-only
            </span>
          </div>

          <p className="mt-2 text-xs text-slate-400">
            Last updated: {formatDate(snapshot.generatedAt)}
          </p>
        </div>
      </header>

      <main className="mx-auto max-w-7xl space-y-8 px-5 py-8">
        {/* Financial overview */}
        <section>
          <h3 className="mb-4 text-lg font-bold text-slate-900">
            Financial Overview
          </h3>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <SummaryCard
              title="Total Due"
              amount={snapshot.totals.totalDueCents}
              color="text-slate-900"
            />

            <SummaryCard
              title="Total Paid"
              amount={snapshot.totals.totalPaidCents}
              color="text-emerald-600"
            />

            <SummaryCard
              title="Remaining Balance"
              amount={snapshot.totals.totalRemainingCents}
              color="text-blue-600"
            />
          </div>
        </section>

        {/* Monthly payable matrix */}
        <section>
          <div className="mb-4">
            <h3 className="text-lg font-bold text-slate-900">
              Monthly Payable Summary
            </h3>

            <p className="mt-1 text-sm text-slate-500">
              Monthly installment amounts and payment status per agreement.
            </p>
          </div>

          <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white shadow-sm">
            <table className="w-full min-w-max text-sm">
              <thead>
                <tr className="bg-slate-100 text-slate-700">
                  <th
                    rowSpan={2}
                    className="sticky left-0 z-20 w-[105px] min-w-[105px] max-w-[105px] sm:w-[150px] sm:min-w-[150px] sm:max-w-[150px] border-b border-r border-slate-200 bg-slate-100 px-2 py-3 text-left"
                  >
                    Agreement
                  </th>

                  <th
                    rowSpan={2}
                    className="min-w-[110px] border-b border-r border-slate-200 px-3 py-3 text-left"
                  >
                    Payment Type
                  </th>

                  {yearGroups.map(group => (
                    <th
                      key={group.year}
                      colSpan={group.count}
                      className="border-b border-l border-slate-200 px-3 py-2 text-center font-bold"
                    >
                      {group.year}
                    </th>
                  ))}

                  <th
                    rowSpan={2}
                    className="min-w-[120px] border-b border-l border-slate-200 px-3 py-3 text-right"
                  >
                    Total Due
                  </th>

                  <th
                    rowSpan={2}
                    className="min-w-[120px] border-b border-slate-200 px-3 py-3 text-right text-emerald-700"
                  >
                    Paid
                  </th>

                  <th
                    rowSpan={2}
                    className="min-w-[120px] border-b border-slate-200 px-3 py-3 text-right text-red-700"
                  >
                    Unpaid
                  </th>
                </tr>

                <tr className="bg-slate-50 text-xs font-semibold text-slate-600">
                  {monthColumns.map(column => (
                    <th
                      key={column.key}
                      className="min-w-[135px] border-b border-l border-slate-200 px-3 py-3 text-center"
                    >
                      {column.label}
                    </th>
                  ))}
                </tr>
              </thead>

              <tbody>
                {snapshot.agreements.map((agreement, index) => (
                  <tr
                    key={`${agreement.name}-${index}`}
                    className="border-t border-slate-100 hover:bg-slate-50"
                  >
                    <td className="sticky left-0 z-10 w-[105px] min-w-[105px] max-w-[105px] sm:w-[150px] sm:min-w-[150px] sm:max-w-[150px] border-r border-slate-100 bg-white px-2 py-3 font-semibold text-slate-900 whitespace-normal break-words">
                      {agreement.name}
                    </td>

                    <td className="border-r border-slate-100 px-3 py-3 text-slate-600">
                      {agreement.paymentType}
                    </td>

                    {monthColumns.map(column => {
                      const monthlyInstallments =
                        agreement.installments.filter(installment => {
                          const date = getYearMonth(installment.dueDate)

                          return (
                            date?.year === column.year &&
                            date?.month === column.month
                          )
                        })

                      return (
                        <MonthlyCell
                          key={column.key}
                          installments={monthlyInstallments}
                        />
                      )
                    })}

                    <td className="border-l border-slate-100 px-3 py-3 text-right font-semibold text-slate-900">
                      {formatPeso(agreement.totalDueCents)}
                    </td>

                    <td className="px-3 py-3 text-right font-semibold text-emerald-600">
                      {formatPeso(agreement.totalPaidCents)}
                    </td>

                    <td className="px-3 py-3 text-right font-semibold text-red-600">
                      {formatPeso(agreement.totalRemainingCents)}
                    </td>
                  </tr>
                ))}

                {snapshot.agreements.length === 0 && (
                  <tr>
                    <td
                      colSpan={monthColumns.length + 5}
                      className="px-4 py-10 text-center text-slate-400"
                    >
                      No agreements available.
                    </td>
                  </tr>
                )}
              </tbody>

              {snapshot.agreements.length > 0 && (
                <tfoot className="border-t-2 border-slate-200 bg-slate-50 font-bold">
                  <tr>
                    <td
                      colSpan={2}
                      className="sticky left-0 z-10 border-r border-slate-200 bg-slate-50 px-4 py-3"
                    >
                      Total
                    </td>

                    {monthColumns.map(column => {
                      const monthlyTotal =
                        snapshot.agreements.reduce(
                          (total, agreement) => {
                            return total + agreement.installments
                              .filter(installment => {
                                const date = getYearMonth(installment.dueDate)

                                return (
                                  date?.year === column.year &&
                                  date?.month === column.month
                                )
                              })
                              .reduce(
                                (sum, installment) =>
                                  sum + installment.amountDueCents,
                                0
                              )
                          },
                          0
                        )

                      return (
                        <td
                          key={column.key}
                          className="border-l border-slate-200 px-3 py-3 text-right"
                        >
                          {monthlyTotal > 0
                            ? formatPeso(monthlyTotal)
                            : '—'}
                        </td>
                      )
                    })}

                    <td className="border-l border-slate-200 px-3 py-3 text-right">
                      {formatPeso(snapshot.totals.totalDueCents)}
                    </td>

                    <td className="px-3 py-3 text-right text-emerald-700">
                      {formatPeso(snapshot.totals.totalPaidCents)}
                    </td>

                    <td className="px-3 py-3 text-right text-red-700">
                      {formatPeso(snapshot.totals.totalRemainingCents)}
                    </td>
                  </tr>
                </tfoot>
              )}
            </table>
          </div>

          <div className="mt-3 flex flex-wrap gap-4 text-xs text-slate-500">
            <span className="flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-full bg-emerald-500" />
              Paid
            </span>

            <span className="flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-full bg-amber-500" />
              Partial
            </span>

            <span className="flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-full bg-red-500" />
              Unpaid
            </span>
          </div>
        </section>

        {/* Payment history */}
        <section>
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <h3 className="text-lg font-bold text-slate-900">
              Payment History
            </h3>
            <PaymentHistorySort
              value={historySort}
              onChange={setHistorySort}
              includeAgreement
            />
          </div>

          {missingRecordedDates && (
            <p className="mb-3 text-sm text-slate-500">
              If recorded dates are unavailable, ask the owner to update the
              shared summary from the device where the payments were recorded.
            </p>
          )}

          <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white shadow-sm">
            <table className="w-full min-w-[850px] text-sm">
              <thead className="bg-slate-50 text-left text-slate-600">
                <tr>
                  <th className="px-4 py-3">Payment Date</th>
                  <th className="px-4 py-3">Recorded</th>
                  <th className="px-4 py-3">Agreement</th>
                  <th className="px-4 py-3">Installment</th>
                  <th className="px-4 py-3 text-right">Amount</th>
                  <th className="px-4 py-3">Method</th>
                  <th className="px-4 py-3">Type</th>
                </tr>
              </thead>

              <tbody>
                {sortedPayments.map((payment, index) => (
                  <tr
                    key={`${payment.agreementName}-${payment.paymentDate}-${index}`}
                    className="border-t border-slate-100"
                  >
                    <td className="px-4 py-3">
                      {formatDate(payment.paymentDate)}
                    </td>

                    <td className="px-4 py-3">
                      {formatRecordedAt(payment.createdAt)}
                    </td>

                    <td className="px-4 py-3">
                      {payment.agreementName}
                    </td>

                    <td className="px-4 py-3">
                      #{payment.installmentNumber}
                    </td>

                    <td className="px-4 py-3 text-right font-medium">
                      {formatPeso(payment.amountPaidCents)}
                    </td>

                    <td className="px-4 py-3">
                      {payment.paymentMethod}
                    </td>

                    <td className="px-4 py-3">
                      <span
                        className={
                          payment.transactionType === 'Reversal'
                            ? 'font-semibold text-red-600'
                            : 'font-semibold text-emerald-600'
                        }
                      >
                        {payment.transactionType}
                      </span>
                    </td>
                  </tr>
                ))}

                {snapshot.payments.length === 0 && (
                  <tr>
                    <td
                      colSpan={7}
                      className="px-4 py-8 text-center text-slate-400"
                    >
                      No payment history available.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </section>

        <footer className="border-t border-slate-200 pt-5 text-center text-xs text-slate-400">
          Bayadesu · Shared financial summary · Read-only
        </footer>
      </main>
    </div>
  )
}
