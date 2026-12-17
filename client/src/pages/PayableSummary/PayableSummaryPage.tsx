
import { Fragment, useCallback, useEffect, useMemo, useState } from 'react'
import type { FormEvent } from 'react'
import { Download, RefreshCw } from 'lucide-react'

import { db } from '../../db/database'
import {
  recordPayment,
  recordBulkPayment
} from '../../services/paymentService'
import { formatPeso, pesoToCents } from '../../utils/currency'

import type { Person } from '../../types/person'
import type { Payable } from '../../types/payable'
import type { Installment } from '../../types/installment'
import type { PaymentMethod } from '../../types/payment'
import ShareSummaryButton from '../../components/sharing/ShareSummaryButton'

interface InstallmentBalance {
  installment: Installment
  paidCents: number
  remainingCents: number
}

interface AgreementData {
  payable: Payable
  installments: InstallmentBalance[]
}

interface PersonGroup {
  person: Person
  agreements: AgreementData[]
}

interface MonthSummary {
  scheduledCents: number
  paidCents: number
  remainingCents: number
}

interface AgreementReport {
  payable: Payable
  installments: InstallmentBalance[]
  months: MonthSummary[]
  yearTotalCents: number
  remainingCents: number
}

interface PersonReport {
  person: Person
  agreements: AgreementReport[]
  monthlyTotals: MonthSummary[]
  yearTotalCents: number
  remainingCents: number
}

type PaymentAction = 'single' | 'bulk' | null

const monthNames = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December'
]

const paymentMethods: PaymentMethod[] = [
  'Cash',
  'BankTransfer',
  'GCash',
  'Maya',
  'Other'
]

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

function formatPaymentMethod(method: PaymentMethod): string {
  return method.replace(/([A-Z])/g, ' $1').trim()
}

function csvCell(value: string | number): string {
  let text = String(value)

  if (typeof value === 'string' && /^[\t\r ]*[=+\-@]/.test(text)) {
    text = `'${text}`
  }

  return `"${text.replace(/"/g, '""')}"`
}

function csvAmount(cents: number): string {
  return (cents / 100).toFixed(2)
}

function PayableSummaryPage() {
  const currentYear = new Date().getFullYear()

  const [groups, setGroups] = useState<PersonGroup[]>([])
  const [selectedYear, setSelectedYear] = useState(currentYear)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [success, setSuccess] = useState('')

  // Payment dialog state
  const [paymentPayableId, setPaymentPayableId] =
    useState<string | null>(null)

  const [paymentAction, setPaymentAction] =
    useState<PaymentAction>(null)

  const [selectedInstallmentId, setSelectedInstallmentId] =
    useState('')

  const [paymentAmount, setPaymentAmount] = useState('')
  const [paymentDate, setPaymentDate] = useState(getTodayDate())
  const [paymentMethod, setPaymentMethod] =
    useState<PaymentMethod>('Cash')
  const [referenceNumber, setReferenceNumber] = useState('')
  const [paymentNotes, setPaymentNotes] = useState('')

  const loadData = useCallback(async () => {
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

      const activePeople = peopleData.filter(
        person => !person.archivedAt
      )

      const activePayables = payablesData.filter(
        payable => !payable.archivedAt
      )

      const peopleById = new Map(
        activePeople.map(person => [person.id, person])
      )

      const installmentsByPayable = new Map<string, Installment[]>()

      for (const installment of installmentsData) {
        const existing =
          installmentsByPayable.get(installment.payableId) ?? []

        existing.push(installment)
        installmentsByPayable.set(installment.payableId, existing)
      }

      // Include reversals in the net payment amount.
      const netPaidByInstallment = new Map<string, number>()

      for (const transaction of transactionsData) {
        const current =
          netPaidByInstallment.get(transaction.installmentId) ?? 0

        netPaidByInstallment.set(
          transaction.installmentId,
          current + transaction.amountPaidCents
        )
      }

      const groupsByPerson = new Map<string, PersonGroup>()

      for (const payable of activePayables) {
        const person = peopleById.get(payable.personId)

        if (!person) continue

        const payableInstallments =
          installmentsByPayable.get(payable.id) ?? []

        const installmentBalances: InstallmentBalance[] =
          payableInstallments
            .map(installment => {
              const netPaidCents =
                netPaidByInstallment.get(installment.id) ?? 0

              const paidCents = Math.min(
                installment.amountDueCents,
                Math.max(0, netPaidCents)
              )

              return {
                installment,
                paidCents,
                remainingCents: Math.max(
                  0,
                  installment.amountDueCents - paidCents
                )
              }
            })
            .sort((a, b) =>
              a.installment.dueDate.localeCompare(b.installment.dueDate)
            )

        let group = groupsByPerson.get(person.id)

        if (!group) {
          group = {
            person,
            agreements: []
          }

          groupsByPerson.set(person.id, group)
        }

        group.agreements.push({
          payable,
          installments: installmentBalances
        })
      }

      // Display people with at least one unpaid active agreement.
      // All their active agreements remain visible in the report.
      const debtorGroups = Array.from(groupsByPerson.values())
        .filter(group =>
          group.agreements.some(agreement =>
            agreement.installments.some(
              item => item.remainingCents > 0
            )
          )
        )
        .sort((a, b) =>
          a.person.name.localeCompare(b.person.name)
        )

      debtorGroups.forEach(group => {
        group.agreements.sort((a, b) =>
          a.payable.name.localeCompare(b.payable.name)
        )
      })

      setGroups(debtorGroups)
    } catch {
      setError('Unable to load the payable summary.')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void loadData()
  }, [loadData])

  const availableYears = useMemo(() => {
    const years = new Set<number>([currentYear])

    for (const group of groups) {
      for (const agreement of group.agreements) {
        for (const item of agreement.installments) {
          const year = Number(
            item.installment.dueDate.slice(0, 4)
          )

          if (Number.isInteger(year) && year > 0) {
            years.add(year)
          }
        }
      }
    }

    return Array.from(years).sort((a, b) => b - a)
  }, [groups, currentYear])

  const reports = useMemo<PersonReport[]>(() => {
    return groups.map(group => {
      const agreementReports: AgreementReport[] =
        group.agreements.map(agreement => {
          const months: MonthSummary[] = Array.from(
            { length: 12 },
            () => ({
              scheduledCents: 0,
              paidCents: 0,
              remainingCents: 0
            })
          )

          let agreementRemaining = 0

          for (const item of agreement.installments) {
            agreementRemaining += item.remainingCents

            const dueYear = Number(
              item.installment.dueDate.slice(0, 4)
            )

            if (dueYear !== selectedYear) continue

            const dueMonth =
              Number(item.installment.dueDate.slice(5, 7)) - 1

            if (dueMonth < 0 || dueMonth > 11) continue

            months[dueMonth].scheduledCents +=
              item.installment.amountDueCents

            months[dueMonth].paidCents += item.paidCents

            months[dueMonth].remainingCents +=
              item.remainingCents
          }

          const yearTotalCents = months.reduce(
            (total, month) => total + month.scheduledCents,
            0
          )

          return {
            payable: agreement.payable,
            installments: agreement.installments,
            months,
            yearTotalCents,
            remainingCents: agreementRemaining
          }
        })

      const monthlyTotals: MonthSummary[] = Array.from(
        { length: 12 },
        () => ({
          scheduledCents: 0,
          paidCents: 0,
          remainingCents: 0
        })
      )

      for (const agreement of agreementReports) {
        agreement.months.forEach((month, index) => {
          monthlyTotals[index].scheduledCents +=
            month.scheduledCents

          monthlyTotals[index].paidCents += month.paidCents

          monthlyTotals[index].remainingCents +=
            month.remainingCents
        })
      }

      const yearTotalCents = monthlyTotals.reduce(
        (total, month) => total + month.scheduledCents,
        0
      )

      const remainingCents = agreementReports.reduce(
        (total, agreement) => total + agreement.remainingCents,
        0
      )

      return {
        person: group.person,
        agreements: agreementReports,
        monthlyTotals,
        yearTotalCents,
        remainingCents
      }
    })
  }, [groups, selectedYear])

  const grandTotals = useMemo(() => {
    const monthlyTotals: MonthSummary[] = Array.from(
      { length: 12 },
      () => ({
        scheduledCents: 0,
        paidCents: 0,
        remainingCents: 0
      })
    )

    let yearTotalCents = 0
    let remainingCents = 0
    let agreementCount = 0

    for (const report of reports) {
      agreementCount += report.agreements.length
      yearTotalCents += report.yearTotalCents
      remainingCents += report.remainingCents

      report.monthlyTotals.forEach((month, index) => {
        monthlyTotals[index].scheduledCents +=
          month.scheduledCents

        monthlyTotals[index].paidCents += month.paidCents

        monthlyTotals[index].remainingCents +=
          month.remainingCents
      })
    }

    return {
      monthlyTotals,
      yearTotalCents,
      remainingCents,
      agreementCount
    }
  }, [reports])

  // Locate the agreement currently selected for payment.
  const activeAgreement = useMemo(() => {
    if (!paymentPayableId) return null

    for (const report of reports) {
      const match = report.agreements.find(
        agreement => agreement.payable.id === paymentPayableId
      )

      if (match) return match
    }

    return null
  }, [reports, paymentPayableId])

  const outstandingInstallments = useMemo(() => {
    return (activeAgreement?.installments ?? [])
      .filter(item => item.remainingCents > 0)
      .sort((a, b) =>
        a.installment.dueDate.localeCompare(b.installment.dueDate)
      )
  }, [activeAgreement])

  const selectedInstallment = outstandingInstallments.find(
    item => item.installment.id === selectedInstallmentId
  )

  function openPaymentDialog(
    agreement: AgreementReport,
    action: Exclude<PaymentAction, null>
  ) {
    const unpaid = agreement.installments
      .filter(item => item.remainingCents > 0)
      .sort((a, b) =>
        a.installment.dueDate.localeCompare(b.installment.dueDate)
      )

    if (unpaid.length === 0) return

    setError('')
    setSuccess('')

    setPaymentPayableId(agreement.payable.id)
    setPaymentAction(action)
    setSelectedInstallmentId(unpaid[0].installment.id)

    const amountToEnter =
      action === 'bulk'
        ? agreement.remainingCents
        : unpaid[0].remainingCents

    setPaymentAmount((amountToEnter / 100).toFixed(2))
    setPaymentDate(getTodayDate())
    setPaymentMethod('Cash')
    setReferenceNumber('')
    setPaymentNotes('')
  }

  function closePaymentDialog() {
    setPaymentPayableId(null)
    setPaymentAction(null)
    setSelectedInstallmentId('')
    setPaymentAmount('')
    setReferenceNumber('')
    setPaymentNotes('')
  }

  function handleInstallmentChange(installmentId: string) {
    setSelectedInstallmentId(installmentId)

    const selected = outstandingInstallments.find(
      item => item.installment.id === installmentId
    )

    if (selected) {
      setPaymentAmount(
        (selected.remainingCents / 100).toFixed(2)
      )
    }
  }

  async function handlePaymentSubmit(
    event: FormEvent<HTMLFormElement>
  ) {
    event.preventDefault()

    if (!activeAgreement || !paymentAction) {
      setError('Please select a valid payable agreement.')
      return
    }

    setError('')
    setSuccess('')

    try {
      const amountCents = pesoToCents(Number(paymentAmount))

      if (!Number.isSafeInteger(amountCents) || amountCents <= 0) {
        throw new Error('Enter a valid payment amount.')
      }

      if (!paymentDate) {
        throw new Error('Please select a payment date.')
      }

      setSaving(true)

      if (paymentAction === 'single') {
        if (!selectedInstallment) {
          throw new Error('Please select an unpaid installment.')
        }

        if (amountCents > selectedInstallment.remainingCents) {
          throw new Error(
            `Maximum payment for this installment is ${formatPeso(
              selectedInstallment.remainingCents
            )}.`
          )
        }

        await recordPayment(
          selectedInstallment.installment.id,
          amountCents,
          paymentDate,
          paymentMethod,
          paymentNotes,
          referenceNumber
        )
      } else {
        if (amountCents > activeAgreement.remainingCents) {
          throw new Error(
            `Maximum outstanding balance is ${formatPeso(
              activeAgreement.remainingCents
            )}.`
          )
        }

        await recordBulkPayment(
          activeAgreement.payable.id,
          amountCents,
          paymentDate,
          paymentMethod,
          paymentNotes,
          referenceNumber
        )
      }

      const completedAction = paymentAction
      const agreementName = activeAgreement.payable.name

      closePaymentDialog()
      await loadData()

      setSuccess(
        completedAction === 'bulk'
          ? `Bulk payment of ${formatPeso(amountCents)} recorded for "${agreementName}".`
          : `Payment of ${formatPeso(amountCents)} recorded for "${agreementName}".`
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

  function renderMonthCell(month: MonthSummary) {
    if (month.scheduledCents === 0) {
      return <span className="text-slate-300">—</span>
    }

    return (
      <div>
        <p className="font-semibold text-slate-800">
          {formatPeso(month.scheduledCents)}
        </p>

        <p
          className={`mt-1 text-[10px] ${
            month.remainingCents > 0
              ? 'text-amber-700'
              : 'text-emerald-600'
          }`}
        >
          {month.remainingCents > 0
            ? `${formatPeso(month.remainingCents)} left`
            : 'Paid'}
        </p>
      </div>
    )
  }

  function handleExportCsv() {
    const headers = [
      'Row Type',
      'Person',
      'Payable',
      'Payment Term',
      ...monthNames.flatMap(month => [
        `${month} ${selectedYear} Scheduled`,
        `${month} ${selectedYear} Paid`,
        `${month} ${selectedYear} Remaining`
      ]),
      'Year Scheduled Total',
      'Current Outstanding Balance'
    ]

    const csvRows: (string | number)[][] = [headers]

    for (const report of reports) {
      for (const agreement of report.agreements) {
        const term =
          agreement.payable.paymentType === 'OneTime'
            ? 'One-time'
            : `${agreement.payable.calculationType ?? 'Monthly'} - ${
                agreement.payable.installmentCount ?? 0
              } installments`

        const monthlyCells = agreement.months.flatMap(month => [
          csvAmount(month.scheduledCents),
          csvAmount(month.paidCents),
          csvAmount(month.remainingCents)
        ])

        csvRows.push([
          'Agreement',
          report.person.name,
          agreement.payable.name,
          term,
          ...monthlyCells,
          csvAmount(agreement.yearTotalCents),
          csvAmount(agreement.remainingCents)
        ])
      }

      const personMonthlyCells = report.monthlyTotals.flatMap(month => [
        csvAmount(month.scheduledCents),
        csvAmount(month.paidCents),
        csvAmount(month.remainingCents)
      ])

      csvRows.push([
        'Person Total',
        report.person.name,
        '',
        '',
        ...personMonthlyCells,
        csvAmount(report.yearTotalCents),
        csvAmount(report.remainingCents)
      ])
    }

    const grandMonthlyCells = grandTotals.monthlyTotals.flatMap(month => [
      csvAmount(month.scheduledCents),
      csvAmount(month.paidCents),
      csvAmount(month.remainingCents)
    ])

    csvRows.push([
      'Grand Total',
      '',
      '',
      '',
      ...grandMonthlyCells,
      csvAmount(grandTotals.yearTotalCents),
      csvAmount(grandTotals.remainingCents)
    ])

    const csvContent =
      '\uFEFF' +
      csvRows
        .map(row => row.map(csvCell).join(','))
        .join('\r\n')

    const blob = new Blob([csvContent], {
      type: 'text/csv;charset=utf-8;'
    })

    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    const exportDate = new Date().toISOString().slice(0, 10)

    link.href = url
    link.download =
      `BillMate_Payable_Summary_${selectedYear}_${exportDate}.csv`

    document.body.appendChild(link)
    link.click()
    document.body.removeChild(link)

    window.setTimeout(() => URL.revokeObjectURL(url), 1000)
  }

  const actionMaximumCents =
    paymentAction === 'bulk'
      ? activeAgreement?.remainingCents ?? 0
      : selectedInstallment?.remainingCents ?? 0

  return (
    <div className="space-y-6">
      {/* Page heading */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-2xl font-bold text-slate-900">
            Payable Summary
          </h2>

          <p className="mt-1 text-sm text-slate-500">
            Annual payment schedule grouped by person and agreement.
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <select
            value={selectedYear}
            onChange={event =>
              setSelectedYear(Number(event.target.value))
            }
            className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-700"
          >
            {availableYears.map(year => (
              <option key={year} value={year}>
                {year}
              </option>
            ))}
          </select>

            <button
            type="button"
            onClick={handleExportCsv}
            disabled={loading || reports.length === 0}
            title="Export CSV"
            aria-label="Export CSV"
            className="bm-icon-button bm-icon-button-success"
            >
            <Download size={18} />
            </button>

            <button
            type="button"
            onClick={() => void loadData()}
            disabled={loading}
            title="Refresh"
            aria-label="Refresh"
            className="bm-icon-button bm-icon-button-neutral"
            >
            <RefreshCw size={18} className={loading ? 'animate-spin' : ''} />
            </button>
        </div>
      </div>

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

      {/* Summary cards */}
      <section className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-sm text-slate-500">
            People With Outstanding Debt
          </p>

          <p className="mt-2 text-2xl font-bold text-slate-900">
            {reports.length}
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-sm text-slate-500">
            Active Agreements
          </p>

          <p className="mt-2 text-2xl font-bold text-slate-900">
            {grandTotals.agreementCount}
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-sm text-slate-500">
            Total Outstanding Balance
          </p>

          <p className="mt-2 text-2xl font-bold text-red-600">
            {formatPeso(grandTotals.remainingCents)}
          </p>
        </div>
      </section>

      {/* Report explanation */}
      <div className="rounded-xl border border-blue-200 bg-blue-50 p-4">
        <p className="text-sm font-semibold text-blue-900">
          How to read this report
        </p>

        <p className="mt-1 text-sm text-blue-800">
          Monthly amounts show the original scheduled installment.
          The smaller text below each amount shows its remaining
          balance, or Paid when completely settled.
        </p>

        <p className="mt-2 text-xs text-blue-700">
          Remaining Balance is the current unpaid amount across all
          installments, including installments outside the selected year.
        </p>
      </div>

      {/* Yearly table */}
      {loading ? (
        <p className="py-10 text-center text-sm text-slate-500">
          Loading payable summary...
        </p>
      ) : reports.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white px-6 py-12 text-center">
          <h3 className="font-semibold text-slate-800">
            No outstanding debts found
          </h3>

          <p className="mt-2 text-sm text-slate-500">
            People with active unpaid payable agreements will appear here.
          </p>
        </div>
      ) : (
        <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
          <div className="border-b border-slate-200 p-4">
            <h3 className="font-semibold text-slate-900">
              Annual Payable Schedule · {selectedYear}
            </h3>

            <p className="mt-1 text-xs text-slate-500">
              Scroll horizontally to view all months and payment actions.
            </p>
          </div>

          <div className="overflow-x-auto">
            <table className="min-w-[1700px] w-full border-collapse text-sm">
              <thead>
                <tr className="bg-slate-100">
                  <th className="sticky left-0 z-20 min-w-[220px] border-b border-r border-slate-200 bg-slate-100 px-4 py-3 text-left font-semibold text-slate-700">
                    Payables / Person
                  </th>

                  {monthNames.map(month => (
                    <th
                      key={month}
                      className="min-w-[120px] border-b border-slate-200 px-3 py-3 text-right font-semibold text-slate-700"
                    >
                      {month.slice(0, 3)} {selectedYear}
                    </th>
                  ))}

                  <th className="min-w-[130px] border-b border-slate-200 px-3 py-3 text-right font-semibold text-slate-700">
                    Year Total
                  </th>

                  <th className="min-w-[150px] border-b border-slate-200 px-3 py-3 text-right font-semibold text-red-700">
                    Remaining
                  </th>

                  <th className="sticky right-0 z-20 min-w-[105px] border-b border-l border-slate-200 bg-slate-100 px-3 py-3 text-center font-semibold text-slate-700">
                    Actions
                  </th>
                </tr>
              </thead>

              <tbody>
                {reports.map(report => (
                  <Fragment key={report.person.id}>
                    <tr className="bg-slate-50">
                    <td
                        colSpan={16}
                        className="border-b border-slate-200 px-4 py-3"
                    >
                        <div className="flex flex-col gap-2">
                        <div className="flex flex-wrap items-center gap-3">
                            <span className="font-bold text-slate-900">
                            {report.person.name}
                            </span>

                            <span className="text-xs font-normal text-slate-500">
                            {report.agreements.length} agreement(s)
                            </span>
                        </div>

                        <div>
                            <ShareSummaryButton personId={report.person.id} />
                        </div>
                        </div>
                    </td>
                    </tr>

                    {report.agreements.map(agreement => {
                      const hasBalance = agreement.remainingCents > 0

                      return (
                        <tr key={agreement.payable.id}>
                          <td className="sticky left-0 z-10 border-b border-r border-slate-100 bg-white px-4 py-3">
                            <p className="font-medium text-slate-800">
                              {agreement.payable.name}
                            </p>

                            <p className="mt-1 text-[11px] text-slate-500">
                              {agreement.payable.paymentType === 'OneTime'
                                ? 'One-time'
                                : `${agreement.payable.installmentCount ?? 0} installments`}
                            </p>
                          </td>

                          {agreement.months.map((month, index) => (
                            <td
                              key={index}
                              className="border-b border-slate-100 px-3 py-3 text-right align-top"
                            >
                              {renderMonthCell(month)}
                            </td>
                          ))}

                          <td className="border-b border-slate-100 px-3 py-3 text-right align-top font-semibold text-slate-800">
                            {formatPeso(agreement.yearTotalCents)}
                          </td>

                          <td className="border-b border-slate-100 px-3 py-3 text-right align-top font-semibold text-red-600">
                            {formatPeso(agreement.remainingCents)}
                          </td>

                          {/* Icon-only payment actions */}
                          <td className="sticky right-0 z-10 border-b border-l border-slate-100 bg-white px-3 py-3">
                            <div className="flex items-center justify-center gap-2">
                              <button
                                type="button"
                                title="Record payment for an installment"
                                aria-label={`Record payment for ${agreement.payable.name}`}
                                disabled={!hasBalance || saving}
                                onClick={() =>
                                  openPaymentDialog(agreement, 'single')
                                }
                                className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-slate-300 text-emerald-600 transition-colors hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-30"
                              >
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
                                  <rect x="3" y="5" width="18" height="14" rx="2" />
                                  <path d="M3 10h18" />
                                  <path d="M7 15h3" />
                                </svg>
                              </button>

                              <button
                                type="button"
                                title="Bulk payment across unpaid installments"
                                aria-label={`Bulk payment for ${agreement.payable.name}`}
                                disabled={!hasBalance || saving}
                                onClick={() =>
                                  openPaymentDialog(agreement, 'bulk')
                                }
                                className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-slate-300 text-emerald-600 transition-colors hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-30"
                              >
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
                                  <path d="m12 3 9 5-9 5-9-5 9-5Z" />
                                  <path d="m3 12 9 5 9-5" />
                                  <path d="m3 16 9 5 9-5" />
                                </svg>
                              </button>
                            </div>
                          </td>
                        </tr>
                      )
                    })}

                    {/* Person subtotal */}
                    <tr className="border-b-2 border-slate-300 bg-slate-50">
                      <td className="sticky left-0 z-10 border-r border-slate-200 bg-slate-50 px-4 py-3 font-bold text-slate-900">
                        {report.person.name} Total
                      </td>

                      {report.monthlyTotals.map((month, index) => (
                        <td
                          key={index}
                          className="px-3 py-3 text-right align-top font-bold text-slate-900"
                        >
                          {month.scheduledCents > 0
                            ? formatPeso(month.scheduledCents)
                            : '—'}

                          {month.scheduledCents > 0 && (
                            <p className="mt-1 text-[10px] font-normal text-amber-700">
                              {month.remainingCents > 0
                                ? `${formatPeso(month.remainingCents)} left`
                                : 'Paid'}
                            </p>
                          )}
                        </td>
                      ))}

                      <td className="px-3 py-3 text-right font-bold text-slate-900">
                        {formatPeso(report.yearTotalCents)}
                      </td>

                      <td className="px-3 py-3 text-right font-bold text-red-600">
                        {formatPeso(report.remainingCents)}
                      </td>

                      <td className="sticky right-0 z-10 border-l border-slate-200 bg-slate-50" />
                    </tr>
                  </Fragment>
                ))}

                {/* Grand total */}
                <tr className="bg-slate-900 text-white">
                  <td className="sticky left-0 z-10 border-r border-slate-700 bg-slate-900 px-4 py-4 font-bold">
                    GRAND TOTAL
                  </td>

                  {grandTotals.monthlyTotals.map((month, index) => (
                    <td
                      key={index}
                      className="px-3 py-4 text-right font-semibold"
                    >
                      {month.scheduledCents > 0
                        ? formatPeso(month.scheduledCents)
                        : '—'}
                    </td>
                  ))}

                  <td className="px-3 py-4 text-right font-bold">
                    {formatPeso(grandTotals.yearTotalCents)}
                  </td>

                  <td className="px-3 py-4 text-right font-bold text-red-200">
                    {formatPeso(grandTotals.remainingCents)}
                  </td>

                  <td className="sticky right-0 z-10 border-l border-slate-700 bg-slate-900" />
                </tr>
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* Payment dialog */}
      {paymentAction && activeAgreement && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-black/70 p-4"
          role="presentation"
        >
          <section
            role="dialog"
            aria-modal="true"
            aria-labelledby="summary-payment-title"
            className="my-auto w-full max-w-lg rounded-2xl border border-slate-200 bg-white p-5 shadow-xl"
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3
                  id="summary-payment-title"
                  className="text-lg font-bold text-slate-900"
                >
                  {paymentAction === 'bulk'
                    ? 'Bulk Payment'
                    : 'Record Payment'}
                </h3>

                <p className="mt-1 text-sm text-slate-500">
                  {activeAgreement.payable.name}
                </p>
              </div>

              <button
                type="button"
                onClick={closePaymentDialog}
                disabled={saving}
                aria-label="Close payment dialog"
                className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-slate-300 text-slate-600 hover:bg-slate-50"
              >
                <svg
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  className="h-5 w-5"
                  aria-hidden="true"
                >
                  <path d="m18 6-12 12M6 6l12 12" />
                </svg>
              </button>
            </div>

            <div className="mt-4 rounded-xl bg-slate-50 p-4">
              <p className="text-xs text-slate-500">
                Current agreement balance
              </p>

              <p className="mt-1 text-xl font-bold text-red-600">
                {formatPeso(activeAgreement.remainingCents)}
              </p>
            </div>

            {paymentAction === 'bulk' && (
              <div className="mt-3 rounded-lg border border-blue-200 bg-blue-50 p-3 text-xs leading-relaxed text-blue-800">
                The payment will be allocated to the oldest unpaid
                installment first, then continue through future
                installments. You may enter a partial bulk amount.
              </div>
            )}

            <form
              onSubmit={event => void handlePaymentSubmit(event)}
              className="mt-5 space-y-4"
            >
              {paymentAction === 'single' && (
                <div>
                  <label className="mb-1 block text-sm font-medium text-slate-700">
                    Installment
                  </label>

                  <select
                    required
                    value={selectedInstallmentId}
                    onChange={event =>
                      handleInstallmentChange(event.target.value)
                    }
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-3 text-sm"
                  >
                    {outstandingInstallments.map(item => (
                      <option
                        key={item.installment.id}
                        value={item.installment.id}
                      >
                        Installment {item.installment.installmentNumber}
                        {' · '}
                        {formatDate(item.installment.dueDate)}
                        {' · '}
                        Remaining {formatPeso(item.remainingCents)}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div>
                <label className="mb-1 block text-sm font-medium text-slate-700">
                  Payment Amount (₱)
                </label>

                <input
                  type="number"
                  min="0.01"
                  max={(actionMaximumCents / 100).toFixed(2)}
                  step="0.01"
                  required
                  value={paymentAmount}
                  onChange={event =>
                    setPaymentAmount(event.target.value)
                  }
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-3 text-sm"
                />

                <p className="mt-1 text-xs text-slate-500">
                  Maximum: {formatPeso(actionMaximumCents)}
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
              </div>

              <div>
                <label className="mb-1 block text-sm font-medium text-slate-700">
                  Reference Number
                </label>

                <input
                  type="text"
                  maxLength={100}
                  value={referenceNumber}
                  onChange={event =>
                    setReferenceNumber(event.target.value)
                  }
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
                  value={paymentNotes}
                  onChange={event =>
                    setPaymentNotes(event.target.value)
                  }
                  placeholder="Optional payment notes"
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-3 text-sm"
                />
              </div>

              <div className="flex flex-col-reverse justify-end gap-2 border-t border-slate-200 pt-4 sm:flex-row">
                <button
                  type="button"
                  onClick={closePaymentDialog}
                  disabled={saving}
                  className="rounded-lg border border-slate-300 px-4 py-2.5 text-sm font-semibold text-slate-600 hover:bg-slate-50"
                >
                  Cancel
                </button>

                <button
                  type="submit"
                  disabled={saving || actionMaximumCents <= 0}
                  className="rounded-lg bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {saving
                    ? 'Processing...'
                    : paymentAction === 'bulk'
                      ? 'Confirm Bulk Payment'
                      : 'Save Payment'}
                </button>
              </div>
            </form>
          </section>
        </div>
      )}
    </div>
  )
}

export default PayableSummaryPage
