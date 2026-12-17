
import { db } from '../db/database'
import type { PaymentMethod, PaymentTransaction } from '../types/payment'

function isValidPaymentDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return false
  }

  const [year, month, day] = value.split('-').map(Number)
  const date = new Date(year, month - 1, day)

  return (
    date.getFullYear() === year &&
    date.getMonth() === month - 1 &&
    date.getDate() === day
  )
}

function validatePaymentInput(
  amountPaidCents: number,
  paymentDate: string
): void {
  if (
    !Number.isSafeInteger(amountPaidCents) ||
    amountPaidCents <= 0
  ) {
    throw new Error('Payment amount must be a positive valid amount.')
  }

  if (!isValidPaymentDate(paymentDate)) {
    throw new Error('Please provide a valid payment date.')
  }
}

export async function getInstallmentBalance(
  installmentId: string
): Promise<number> {
  const installment = await db.installments.get(installmentId)

  if (!installment) {
    throw new Error('Installment not found.')
  }

  const payments = await db.paymentTransactions
    .where('installmentId')
    .equals(installmentId)
    .toArray()

  const netPaidCents = payments.reduce(
    (total, payment) => total + payment.amountPaidCents,
    0
  )

  return Math.max(0, installment.amountDueCents - netPaidCents)
}

export async function recordPayment(
  installmentId: string,
  amountPaidCents: number,
  paymentDate: string,
  paymentMethod: PaymentMethod,
  notes?: string,
  referenceNumber?: string
): Promise<PaymentTransaction> {
  validatePaymentInput(amountPaidCents, paymentDate)

  let createdPayment: PaymentTransaction | undefined

  await db.transaction(
    'rw',
    db.installments,
    db.paymentTransactions,
    async () => {
      const installment = await db.installments.get(installmentId)

      if (!installment) {
        throw new Error('Installment not found.')
      }

      const payments = await db.paymentTransactions
        .where('installmentId')
        .equals(installmentId)
        .toArray()

      const netPaidCents = payments.reduce(
        (total, payment) => total + payment.amountPaidCents,
        0
      )

      const remainingCents =
        installment.amountDueCents - netPaidCents

      if (remainingCents <= 0) {
        throw new Error('This installment is already fully paid.')
      }

      if (amountPaidCents > remainingCents) {
        throw new Error(
          `Payment exceeds the remaining balance of ₱${(
            remainingCents / 100
          ).toFixed(2)}.`
        )
      }

      createdPayment = {
        id: crypto.randomUUID(),
        installmentId,
        amountPaidCents,
        paymentDate,
        paymentMethod,
        referenceNumber: referenceNumber?.trim() || undefined,
        notes: notes?.trim() || undefined,
        createdAt: new Date().toISOString(),
        transactionType: 'Payment'
      }

      await db.paymentTransactions.add(createdPayment)
    }
  )

  if (!createdPayment) {
    throw new Error('Unable to record payment.')
  }

  return createdPayment
}

/**
 * Records one lump-sum receipt against one payable agreement.
 * The oldest unpaid installment is covered first.
 */
export async function recordBulkPayment(
  payableId: string,
  amountPaidCents: number,
  paymentDate: string,
  paymentMethod: PaymentMethod,
  notes?: string,
  referenceNumber?: string
): Promise<PaymentTransaction[]> {
  validatePaymentInput(amountPaidCents, paymentDate)

  const paymentGroupId = crypto.randomUUID()
  const now = new Date().toISOString()

  let createdPayments: PaymentTransaction[] = []

  await db.transaction(
    'rw',
    db.payables,
    db.installments,
    db.paymentTransactions,
    async () => {
      const payable = await db.payables.get(payableId)

      if (!payable || payable.archivedAt) {
        throw new Error('Active payable agreement not found.')
      }

      const installments = await db.installments
        .where('payableId')
        .equals(payableId)
        .toArray()

      if (installments.length === 0) {
        throw new Error('This agreement has no installments.')
      }

      const installmentIds = installments.map(item => item.id)

      const existingPayments = await db.paymentTransactions
        .where('installmentId')
        .anyOf(installmentIds)
        .toArray()

      const paidByInstallment = new Map<string, number>()

      for (const payment of existingPayments) {
        const current =
          paidByInstallment.get(payment.installmentId) ?? 0

        paidByInstallment.set(
          payment.installmentId,
          current + payment.amountPaidCents
        )
      }

      const outstandingInstallments = installments
        .map(installment => {
          const paidCents =
            paidByInstallment.get(installment.id) ?? 0

          return {
            installment,
            remainingCents: Math.max(
              0,
              installment.amountDueCents - paidCents
            )
          }
        })
        .filter(item => item.remainingCents > 0)
        .sort((a, b) => {
          const dateComparison =
            a.installment.dueDate.localeCompare(b.installment.dueDate)

          return dateComparison !== 0
            ? dateComparison
            : a.installment.installmentNumber -
                b.installment.installmentNumber
        })

      const totalOutstandingCents = outstandingInstallments.reduce(
        (total, item) => total + item.remainingCents,
        0
      )

      if (totalOutstandingCents <= 0) {
        throw new Error('This agreement is already fully paid.')
      }

      if (amountPaidCents > totalOutstandingCents) {
        throw new Error(
          `Bulk payment exceeds this agreement's outstanding balance of ₱${(
            totalOutstandingCents / 100
          ).toFixed(2)}.`
        )
      }

      let amountRemainingToAllocate = amountPaidCents

      createdPayments = []

      for (const item of outstandingInstallments) {
        if (amountRemainingToAllocate <= 0) break

        const allocationCents = Math.min(
          amountRemainingToAllocate,
          item.remainingCents
        )

        createdPayments.push({
          id: crypto.randomUUID(),
          installmentId: item.installment.id,
          amountPaidCents: allocationCents,
          paymentDate,
          paymentMethod,
          referenceNumber: referenceNumber?.trim() || undefined,
          notes: notes?.trim() || undefined,
          createdAt: now,
          transactionType: 'Payment',
          paymentGroupId,
          paymentGroupTotalCents: amountPaidCents
        })

        amountRemainingToAllocate -= allocationCents
      }

      if (amountRemainingToAllocate !== 0) {
        throw new Error('Unable to allocate the full bulk payment.')
      }

      await db.paymentTransactions.bulkAdd(createdPayments)
    }
  )

  return createdPayments
}

/**
 * Reverses one ordinary payment.
 * Bulk allocations must be reversed using reverseBulkPayment().
 */
export async function reversePaymentTransaction(
  transactionId: string,
  reason: string,
  reversalDate: string
): Promise<PaymentTransaction> {
  if (!reason.trim()) {
    throw new Error('Please provide a reason for the reversal.')
  }

  if (!isValidPaymentDate(reversalDate)) {
    throw new Error('Please provide a valid reversal date.')
  }

  let reversal: PaymentTransaction | undefined

  await db.transaction(
    'rw',
    db.paymentTransactions,
    async () => {
      const allTransactions = await db.paymentTransactions.toArray()

      const original = allTransactions.find(
        item => item.id === transactionId
      )

      if (!original) {
        throw new Error('Payment transaction not found.')
      }

      if (
        original.transactionType === 'Reversal' ||
        original.amountPaidCents <= 0
      ) {
        throw new Error('A reversal cannot be reversed.')
      }

      if (original.paymentGroupId) {
        throw new Error(
          'This is part of a bulk receipt. Reverse the entire bulk receipt instead.'
        )
      }

      const alreadyReversed = allTransactions.some(
        item => item.reversesTransactionId === original.id
      )

      if (alreadyReversed) {
        throw new Error('This payment has already been reversed.')
      }

      reversal = {
        id: crypto.randomUUID(),
        installmentId: original.installmentId,
        amountPaidCents: -original.amountPaidCents,
        paymentDate: reversalDate,
        paymentMethod: original.paymentMethod,
        referenceNumber: original.referenceNumber,
        notes: `Reversal: ${reason.trim()}`,
        createdAt: new Date().toISOString(),
        transactionType: 'Reversal',
        reversesTransactionId: original.id,
        reversalReason: reason.trim()
      }

      await db.paymentTransactions.add(reversal)
    }
  )

  if (!reversal) {
    throw new Error('Unable to reverse payment.')
  }

  return reversal
}

/**
 * Reverses all active allocations belonging to one bulk receipt.
 * Already reversed allocations are skipped.
 */
export async function reverseBulkPayment(
  paymentGroupId: string,
  reason: string,
  reversalDate: string
): Promise<PaymentTransaction[]> {
  if (!reason.trim()) {
    throw new Error('Please provide a reason for the reversal.')
  }

  if (!isValidPaymentDate(reversalDate)) {
    throw new Error('Please provide a valid reversal date.')
  }

  let reversals: PaymentTransaction[] = []

  await db.transaction(
    'rw',
    db.paymentTransactions,
    async () => {
      const allTransactions = await db.paymentTransactions.toArray()

      const originalAllocations = allTransactions.filter(
        item =>
          item.paymentGroupId === paymentGroupId &&
          item.transactionType !== 'Reversal' &&
          item.amountPaidCents > 0
      )

      if (originalAllocations.length === 0) {
        throw new Error('Bulk payment receipt not found.')
      }

      const alreadyReversedIds = new Set(
        allTransactions
          .filter(item => item.reversesTransactionId)
          .map(item => item.reversesTransactionId as string)
      )

      const allocationsToReverse = originalAllocations.filter(
        item => !alreadyReversedIds.has(item.id)
      )

      if (allocationsToReverse.length === 0) {
        throw new Error('This bulk receipt has already been reversed.')
      }

      const now = new Date().toISOString()

      reversals = allocationsToReverse.map(original => ({
        id: crypto.randomUUID(),
        installmentId: original.installmentId,
        amountPaidCents: -original.amountPaidCents,
        paymentDate: reversalDate,
        paymentMethod: original.paymentMethod,
        referenceNumber: original.referenceNumber,
        notes: `Bulk receipt reversal: ${reason.trim()}`,
        createdAt: now,
        transactionType: 'Reversal' as const,
        reversesTransactionId: original.id,
        reversalReason: reason.trim(),
        paymentGroupId,
        paymentGroupTotalCents:
          original.paymentGroupTotalCents
      }))

      await db.paymentTransactions.bulkAdd(reversals)
    }
  )

  return reversals
}
