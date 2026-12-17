
import Dexie, { type Table } from 'dexie'

import type { Person } from '../types/person'
import type { Payable } from '../types/payable'
import type { Installment } from '../types/installment'
import type { PaymentTransaction } from '../types/payment'

export interface ShareLink {
  localPersonId: string
  token: string
  createdAt: number
  updatedAt: number
  isActive: boolean
}

export class BillMateDatabase extends Dexie {
  people!: Table<Person, string>
  payables!: Table<Payable, string>
  installments!: Table<Installment, string>
  paymentTransactions!: Table<PaymentTransaction, string>
  shareLinks!: Table<ShareLink, string>

  constructor() {
    super('BillMateDatabase')

    this.version(1).stores({
      people: '&id, name, createdAt, archivedAt',
      payables:
        '&id, personId, name, paymentType, startDate, endDate, archivedAt',
      installments: '&id, payableId, dueDate, [payableId+dueDate]',
      paymentTransactions:
        '&id, installmentId, paymentDate, [installmentId+paymentDate]'
    })

    this.version(2).stores({
      people: '&id, name, createdAt, archivedAt',
      payables:
        '&id, personId, name, paymentType, startDate, endDate, archivedAt',
      installments: '&id, payableId, dueDate, [payableId+dueDate]',
      paymentTransactions:
        '&id, installmentId, paymentDate, [installmentId+paymentDate]',
      shareLinks: '&localPersonId, createdAt, updatedAt, isActive'
    })
  }
}

export const db = new BillMateDatabase()
