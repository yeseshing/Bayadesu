
import { db } from '../db/database'
import type { Payable } from '../types/payable'
import type { Installment } from '../types/installment'

function createId(): string {
  return crypto.randomUUID()
}

function getDateString(year: number, month: number, day: number): string {
  const date = new Date(year, month, day)
  return [
    date.getFullYear(),
    String(date.getMonth() + 1).padStart(2, '0'),
    String(date.getDate()).padStart(2, '0')
  ].join('-')
}

function getMonthlyDueDate(
  startDate: string,
  monthOffset: number,
  dueDay: number
): string {
  const [year, month] = startDate.split('-').map(Number)

  const targetMonth = new Date(year, month - 1 + monthOffset, 1)
  const lastDay = new Date(
    targetMonth.getFullYear(),
    targetMonth.getMonth() + 1,
    0
  ).getDate()

  return getDateString(
    targetMonth.getFullYear(),
    targetMonth.getMonth(),
    Math.min(dueDay, lastDay)
  )
}

export function generateInstallments(
  payable: Payable
): Installment[] {
  const installments: Installment[] = []
  const now = new Date().toISOString()

  if (payable.paymentType === 'OneTime') {
    if (!payable.totalAmountCents || payable.totalAmountCents <= 0) {
      throw new Error('One-time payable must have a valid total amount.')
    }

    return [{
      id: createId(),
      payableId: payable.id,
      installmentNumber: 1,
      dueDate: payable.startDate,
      amountDueCents: payable.totalAmountCents,
      createdAt: now,
      updatedAt: now
    }]
  }

  const count = payable.installmentCount
  const dueDay = payable.dueDay

  if (!count || count <= 0 || !dueDay || dueDay < 1 || dueDay > 31) {
    throw new Error('Monthly payable requires a valid installment count and due day.')
  }

  if (payable.calculationType === 'FixedMonthly') {
    if (!payable.monthlyAmountCents || payable.monthlyAmountCents <= 0) {
      throw new Error('Monthly amount must be greater than zero.')
    }

    for (let i = 0; i < count; i++) {
      installments.push({
        id: createId(),
        payableId: payable.id,
        installmentNumber: i + 1,
        dueDate: getMonthlyDueDate(payable.startDate, i, dueDay),
        amountDueCents: payable.monthlyAmountCents,
        createdAt: now,
        updatedAt: now
      })
    }
  } else if (payable.calculationType === 'DivideTotal') {
    const total = payable.totalAmountCents

    if (!total || total <= 0) {
      throw new Error('Total contract amount must be greater than zero.')
    }

    const baseAmount = Math.floor(total / count)
    const remainder = total - baseAmount * count

    for (let i = 0; i < count; i++) {
      installments.push({
        id: createId(),
        payableId: payable.id,
        installmentNumber: i + 1,
        dueDate: getMonthlyDueDate(payable.startDate, i, dueDay),
        amountDueCents: baseAmount + (i === count - 1 ? remainder : 0),
        createdAt: now,
        updatedAt: now
      })
    }
  } else {
    throw new Error('Invalid monthly calculation type.')
  }

  if (payable.endDate) {
    const endDate = payable.endDate

    if (installments.some(item => item.dueDate > endDate)) {
      throw new Error('The installment schedule extends beyond the end date.')
    }
  }

  return installments
}

export async function createPayableWithInstallments(
  payable: Payable
): Promise<void> {
  const installments = generateInstallments(payable)

  await db.transaction('rw', db.payables, db.installments, async () => {
    await db.payables.add(payable)
    await db.installments.bulkAdd(installments)
  })
}
