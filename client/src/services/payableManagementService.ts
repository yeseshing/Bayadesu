
import { db } from '../db/database'
import { generateInstallments } from './installmentService'
import type { Payable } from '../types/payable'

export const TRASH_RETENTION_DAYS = 30

function getLocalDateString(): string {
  const now = new Date()
  const year = now.getFullYear()
  const month = String(now.getMonth() + 1).padStart(2, '0')
  const day = String(now.getDate()).padStart(2, '0')

  return `${year}-${month}-${day}`
}

function getExpiryDate(archivedAt: string): Date {
  const expiry = new Date(archivedAt)
  expiry.setDate(expiry.getDate() + TRASH_RETENTION_DAYS)
  return expiry
}

export async function updatePayableAndInstallments(
  updatedPayable: Payable
): Promise<void> {
  await db.transaction(
    'rw',
    db.payables,
    db.installments,
    db.paymentTransactions,
    async () => {
      const existingPayable = await db.payables.get(updatedPayable.id)

      if (!existingPayable || existingPayable.archivedAt) {
        throw new Error('This payable agreement is no longer active.')
      }

      const existingInstallments = await db.installments
        .where('payableId')
        .equals(updatedPayable.id)
        .toArray()

      const installmentIds = existingInstallments.map(item => item.id)

      const transactions = installmentIds.length
        ? await db.paymentTransactions
            .where('installmentId')
            .anyOf(installmentIds)
            .toArray()
        : []

      const installmentIdsWithPayments = new Set(
        transactions.map(transaction => transaction.installmentId)
      )

      const today = getLocalDateString()

      const hasProtectedHistory = existingInstallments.some(
        installment =>
          installmentIdsWithPayments.has(installment.id) ||
          installment.dueDate <= today
      )

      const agreementTypeChanged =
        existingPayable.paymentType !== updatedPayable.paymentType ||
        existingPayable.calculationType !== updatedPayable.calculationType

      const personChanged =
        existingPayable.personId !== updatedPayable.personId

        if (hasProtectedHistory && (agreementTypeChanged || personChanged)) {
        throw new Error(
            'The person, payment type, and calculation method cannot be changed after an installment has been paid or has become due. You can still edit the agreement name and eligible future installments.'
        )
      }

      // Generate the proposed schedule from the edited agreement.
      const generated = generateInstallments(updatedPayable)
      const generatedByNumber = new Map(
        generated.map(item => [item.installmentNumber, item])
      )

      const now = new Date().toISOString()

      for (const existing of existingInstallments) {
        const isProtected =
          installmentIdsWithPayments.has(existing.id) ||
          existing.dueDate <= today

        // Never modify an installment with payment history or one
        // that is already due/overdue.
        if (isProtected) {
          generatedByNumber.delete(existing.installmentNumber)
          continue
        }

        const replacement = generatedByNumber.get(
          existing.installmentNumber
        )

        if (replacement) {
          // Keep the original installment ID so references remain stable.
          await db.installments.update(existing.id, {
            dueDate: replacement.dueDate,
            amountDueCents: replacement.amountDueCents,
            updatedAt: now
          })

          generatedByNumber.delete(existing.installmentNumber)
        } else {
          // This is a future, unpaid installment removed by the new schedule.
          await db.installments.delete(existing.id)
        }
      }

      // Add any newly generated installments not already matched.
      for (const installment of generatedByNumber.values()) {
        await db.installments.add({
          ...installment,
          payableId: updatedPayable.id,
          createdAt: now,
          updatedAt: now
        })
      }

      const resultingInstallments = await db.installments
        .where('payableId')
        .equals(updatedPayable.id)
        .toArray()

      const actualTotalCents = resultingInstallments.reduce(
        (total, installment) => total + installment.amountDueCents,
        0
      )

      await db.payables.put({
        ...updatedPayable,
        totalAmountCents: actualTotalCents,
        installmentCount: resultingInstallments.length,
        updatedAt: now
      })
    }
  )
}

export async function archivePayable(id: string): Promise<void> {
  const now = new Date().toISOString()

  await db.payables.update(id, {
    archivedAt: now,
    updatedAt: now
  })
}

export async function restorePayable(id: string): Promise<void> {
  await db.transaction(
    'rw',
    db.payables,
    db.people,
    async () => {
      const payable = await db.payables.get(id)

      if (!payable || !payable.archivedAt) {
        throw new Error('Archived payable agreement not found.')
      }

      const now = new Date().toISOString()

      await db.payables.update(id, {
        archivedAt: undefined,
        updatedAt: now
      })

      const person = await db.people.get(payable.personId)

      if (person?.archivedAt) {
        await db.people.update(person.id, {
          archivedAt: undefined,
          updatedAt: now
        })
      }
    }
  )
}

async function permanentlyDeletePayableInsideTransaction(
  id: string
): Promise<void> {
  const installments = await db.installments
    .where('payableId')
    .equals(id)
    .toArray()

  const installmentIds = installments.map(item => item.id)

  if (installmentIds.length > 0) {
    await db.paymentTransactions
      .where('installmentId')
      .anyOf(installmentIds)
      .delete()
  }

  await db.installments
    .where('payableId')
    .equals(id)
    .delete()

  await db.payables.delete(id)
}

export async function permanentlyDeletePayable(
  id: string
): Promise<void> {
  const payable = await db.payables.get(id)

  if (!payable || !payable.archivedAt) {
    throw new Error('Only archived agreements can be permanently deleted.')
  }

  await db.transaction(
    'rw',
    db.payables,
    db.installments,
    db.paymentTransactions,
    async () => {
      await permanentlyDeletePayableInsideTransaction(id)
    }
  )
}

export async function purgeExpiredTrash(): Promise<number> {
  const now = new Date()

  return db.transaction(
    'rw',
    db.payables,
    db.installments,
    db.paymentTransactions,
    async () => {
      const archivedPayables = await db.payables
        .filter(payable => Boolean(payable.archivedAt))
        .toArray()

      const expiredPayables = archivedPayables.filter(payable => {
        if (!payable.archivedAt) return false

        return getExpiryDate(payable.archivedAt).getTime() <= now.getTime()
      })

      for (const payable of expiredPayables) {
        await permanentlyDeletePayableInsideTransaction(payable.id)
      }

      return expiredPayables.length
    }
  )
}

export function getTrashExpiryDate(archivedAt: string): Date {
  return getExpiryDate(archivedAt)
}
