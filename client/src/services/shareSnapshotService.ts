
import { db } from '../db/database'
import type { Payable } from '../types/payable'
import type { Installment } from '../types/installment'
import type { PaymentTransaction } from '../types/payment'

export interface SharedInstallment {
  installmentNumber: number
  dueDate: string
  amountDueCents: number
  paidCents: number
  remainingCents: number
  status: 'Paid' | 'Partial' | 'Unpaid'
}

export interface SharedAgreement {
  name: string
  paymentType: Payable['paymentType']
  calculationType?: Payable['calculationType']
  totalAmountCents?: number
  monthlyAmountCents?: number
  startDate: string
  endDate?: string
  dueDay?: number
  installmentCount?: number
  installments: SharedInstallment[]
  totalDueCents: number
  totalPaidCents: number
  totalRemainingCents: number
}

export interface SharedPayment {
  agreementName: string
  installmentNumber: number
  paymentDate: string
  createdAt?: string
  amountPaidCents: number
  paymentMethod: PaymentTransaction['paymentMethod']
  referenceNumber?: string
  transactionType: 'Payment' | 'Reversal'
  reversalReason?: string
}

export interface BayadesuShareSnapshot {
  version: 1
  generatedAt: string
  person: {
    name: string
  }
  agreements: SharedAgreement[]
  payments: SharedPayment[]
  totals: {
    totalDueCents: number
    totalPaidCents: number
    totalRemainingCents: number
  }
}

function calculateInstallmentPaid(
  installment: Installment,
  transactions: PaymentTransaction[]
): number {
  const netPaid = transactions
    .filter(transaction => transaction.installmentId === installment.id)
    .reduce((total, transaction) => total + transaction.amountPaidCents, 0)

  return Math.max(0, Math.min(netPaid, installment.amountDueCents))
}

export async function buildShareSnapshot(
  personId: string
): Promise<BayadesuShareSnapshot> {
  const person = await db.people.get(personId)

  if (!person || person.archivedAt) {
    throw new Error('Person not found or archived.')
  }

  const [allPayables, allInstallments, allTransactions] = await Promise.all([
    db.payables.where('personId').equals(personId).toArray(),
    db.installments.toArray(),
    db.paymentTransactions.toArray()
  ])

  const activePayables = allPayables.filter(
    payable => !payable.archivedAt
  )

  if (activePayables.length === 0) {
    throw new Error('This person has no active agreements to share.')
  }

  const payableIds = new Set(activePayables.map(payable => payable.id))

  const relevantInstallments = allInstallments.filter(
    installment => payableIds.has(installment.payableId)
  )

  const installmentIds = new Set(
    relevantInstallments.map(installment => installment.id)
  )

  const relevantTransactions = allTransactions
    .filter(transaction => installmentIds.has(transaction.installmentId))
    .sort((a, b) => {
      return a.paymentDate.localeCompare(b.paymentDate)
    })

  const transactionsByInstallment = new Map<string, PaymentTransaction[]>()

  for (const transaction of relevantTransactions) {
    const existing =
      transactionsByInstallment.get(transaction.installmentId) ?? []

    existing.push(transaction)
    transactionsByInstallment.set(transaction.installmentId, existing)
  }

  const installmentsByPayable = new Map<string, Installment[]>()

  for (const installment of relevantInstallments) {
    const existing =
      installmentsByPayable.get(installment.payableId) ?? []

    existing.push(installment)
    installmentsByPayable.set(installment.payableId, existing)
  }

  const agreementNameByPayableId = new Map<string, string>()
  const installmentInfoById = new Map<
    string,
    { agreementName: string; installmentNumber: number }
  >()

  let totalDueCents = 0
  let totalPaidCents = 0
  let totalRemainingCents = 0

  const agreements: SharedAgreement[] = activePayables.map(payable => {
    agreementNameByPayableId.set(payable.id, payable.name)

    const installments = (
      installmentsByPayable.get(payable.id) ?? []
    ).sort((a, b) => a.installmentNumber - b.installmentNumber)

    let agreementDueCents = 0
    let agreementPaidCents = 0
    let agreementRemainingCents = 0

    const sharedInstallments: SharedInstallment[] = installments.map(
      installment => {
        installmentInfoById.set(installment.id, {
          agreementName: payable.name,
          installmentNumber: installment.installmentNumber
        })

        const transactions =
          transactionsByInstallment.get(installment.id) ?? []

        const paidCents = calculateInstallmentPaid(
          installment,
          transactions
        )

        const remainingCents = Math.max(
          0,
          installment.amountDueCents - paidCents
        )

        const status: SharedInstallment['status'] =
          remainingCents === 0
            ? 'Paid'
            : paidCents > 0
              ? 'Partial'
              : 'Unpaid'

        agreementDueCents += installment.amountDueCents
        agreementPaidCents += paidCents
        agreementRemainingCents += remainingCents

        return {
          installmentNumber: installment.installmentNumber,
          dueDate: installment.dueDate,
          amountDueCents: installment.amountDueCents,
          paidCents,
          remainingCents,
          status
        }
      }
    )

    totalDueCents += agreementDueCents
    totalPaidCents += agreementPaidCents
    totalRemainingCents += agreementRemainingCents

    return {
      name: payable.name,
      paymentType: payable.paymentType,
      ...(payable.calculationType !== undefined && {
        calculationType: payable.calculationType
      }),
      ...(payable.totalAmountCents !== undefined && {
        totalAmountCents: payable.totalAmountCents
      }),
      ...(payable.monthlyAmountCents !== undefined && {
        monthlyAmountCents: payable.monthlyAmountCents
      }),
      startDate: payable.startDate,
      ...(payable.endDate !== undefined && {
        endDate: payable.endDate
      }),
      ...(payable.dueDay !== undefined && {
        dueDay: payable.dueDay
      }),
      ...(payable.installmentCount !== undefined && {
        installmentCount: payable.installmentCount
      }),
      installments: sharedInstallments,
      totalDueCents: agreementDueCents,
      totalPaidCents: agreementPaidCents,
      totalRemainingCents: agreementRemainingCents
    }
  })

  const payments: SharedPayment[] = relevantTransactions.map(transaction => {
    const installmentInfo = installmentInfoById.get(
      transaction.installmentId
    )

    return {
      agreementName: installmentInfo?.agreementName ?? 'Unknown agreement',
      installmentNumber: installmentInfo?.installmentNumber ?? 0,
      paymentDate: transaction.paymentDate,
      ...(transaction.createdAt && { createdAt: transaction.createdAt }),
      amountPaidCents: transaction.amountPaidCents,
      paymentMethod: transaction.paymentMethod,
      ...(transaction.referenceNumber && {
        referenceNumber: transaction.referenceNumber
      }),
      transactionType:
        transaction.transactionType ??
        (transaction.amountPaidCents < 0 ? 'Reversal' : 'Payment'),
      ...(transaction.reversalReason && {
        reversalReason: transaction.reversalReason
      })
    }
  })

  return {
    version: 1,
    generatedAt: new Date().toISOString(),
    person: {
      name: person.name
    },
    agreements,
    payments,
    totals: {
      totalDueCents,
      totalPaidCents,
      totalRemainingCents
    }
  }
}
