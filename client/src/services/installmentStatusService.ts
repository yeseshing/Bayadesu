
import { db } from '../db/database'

export type InstallmentStatus =
  | 'Upcoming'
  | 'DueToday'
  | 'Overdue'
  | 'PartiallyPaid'
  | 'PartiallyPaidOverdue'
  | 'Paid'

export interface InstallmentStatusResult {
  installmentId: string
  amountDueCents: number
  amountPaidCents: number
  remainingBalanceCents: number
  status: InstallmentStatus
}

export async function getInstallmentStatus(
  installmentId: string,
  today: string = getLocalDateString()
): Promise<InstallmentStatusResult> {
  const installment = await db.installments.get(installmentId)

  if (!installment) {
    throw new Error('Installment not found.')
  }

  const transactions = await db.paymentTransactions
    .where('installmentId')
    .equals(installmentId)
    .toArray()

  const amountPaidCents = transactions.reduce(
    (total, transaction) => total + transaction.amountPaidCents,
    0
  )

  const remainingBalanceCents = Math.max(
    0,
    installment.amountDueCents - amountPaidCents
  )

  let status: InstallmentStatus

  if (remainingBalanceCents === 0) {
    status = 'Paid'
  } else if (amountPaidCents > 0) {
    status = installment.dueDate < today
      ? 'PartiallyPaidOverdue'
      : 'PartiallyPaid'
  } else if (installment.dueDate < today) {
    status = 'Overdue'
  } else if (installment.dueDate === today) {
    status = 'DueToday'
  } else {
    status = 'Upcoming'
  }

  return {
    installmentId,
    amountDueCents: installment.amountDueCents,
    amountPaidCents,
    remainingBalanceCents,
    status
  }
}

export async function getAllInstallmentStatuses(
  today: string = getLocalDateString()
): Promise<InstallmentStatusResult[]> {
  const installments = await db.installments.toArray()

  const results = await Promise.all(
    installments.map(async installment => {
      return getInstallmentStatus(installment.id, today)
    })
  )

  return results
}

function getLocalDateString(): string {
  const now = new Date()

  const year = now.getFullYear()
  const month = String(now.getMonth() + 1).padStart(2, '0')
  const day = String(now.getDate()).padStart(2, '0')

  return `${year}-${month}-${day}`
}
