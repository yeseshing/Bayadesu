
import { db } from '../db/database'

export interface DashboardSummary {
  totalReceivablesCents: number
  collectedCents: number
  outstandingCents: number
  overdueCents: number
  dueTodayCents: number
  upcomingCents: number
}

function getLocalDateString(): string {
  const now = new Date()

  const year = now.getFullYear()
  const month = String(now.getMonth() + 1).padStart(2, '0')
  const day = String(now.getDate()).padStart(2, '0')

  return `${year}-${month}-${day}`
}

export async function getDashboardSummary(): Promise<DashboardSummary> {
  const today = getLocalDateString()

  const activePayables = await db.payables
    .filter(payable => !payable.archivedAt)
    .toArray()

  const activePayableIds = new Set(
    activePayables.map(payable => payable.id)
  )

  const installments = await db.installments
    .filter(item => activePayableIds.has(item.payableId))
    .toArray()

  const installmentIds = new Set(
    installments.map(item => item.id)
  )

  const transactions = await db.paymentTransactions.toArray()

  const paidByInstallment = new Map<string, number>()

  for (const transaction of transactions) {
    if (!installmentIds.has(transaction.installmentId)) {
      continue
    }

    const current =
      paidByInstallment.get(transaction.installmentId) ?? 0

    paidByInstallment.set(
      transaction.installmentId,
      current + transaction.amountPaidCents
    )
  }

  const summary: DashboardSummary = {
    totalReceivablesCents: 0,
    collectedCents: 0,
    outstandingCents: 0,
    overdueCents: 0,
    dueTodayCents: 0,
    upcomingCents: 0
  }

  for (const installment of installments) {
    const amountPaid =
      paidByInstallment.get(installment.id) ?? 0

    const remaining = Math.max(
      0,
      installment.amountDueCents - amountPaid
    )

    summary.totalReceivablesCents += installment.amountDueCents
    summary.collectedCents += amountPaid
    summary.outstandingCents += remaining

    if (remaining === 0) {
      continue
    }

    if (installment.dueDate < today) {
      summary.overdueCents += remaining
    } else if (installment.dueDate === today) {
      summary.dueTodayCents += remaining
    } else {
      summary.upcomingCents += remaining
    }
  }

  return summary
}
