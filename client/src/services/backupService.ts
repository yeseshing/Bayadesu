
import { db } from '../db/database'
import type { Person } from '../types/person'
import type { Payable } from '../types/payable'
import type { Installment } from '../types/installment'
import type { PaymentTransaction } from '../types/payment'

const BACKUP_FORMAT_VERSION = 1
const BACKUP_FILE_PREFIX = 'BillMate_Backup'

interface BillMateBackup {
  appName: 'BillMate'
  formatVersion: number
  exportedAt: string
  data: {
    people: Person[]
    payables: Payable[]
    installments: Installment[]
    paymentTransactions: PaymentTransaction[]
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function isRecordArray(value: unknown): value is Record<string, unknown>[] {
  return (
    Array.isArray(value) &&
    value.every(
      item => isRecord(item) && typeof item.id === 'string'
    )
  )
}

function validateBackup(value: unknown): BillMateBackup {
  if (!isRecord(value)) {
    throw new Error('Invalid backup file.')
  }

  if (
    value.appName !== 'BillMate' ||
    value.formatVersion !== BACKUP_FORMAT_VERSION ||
    !isRecord(value.data)
  ) {
    throw new Error('Unsupported or invalid BillMate backup file.')
  }

  const data = value.data

  if (
    !isRecordArray(data.people) ||
    !isRecordArray(data.payables) ||
    !isRecordArray(data.installments) ||
    !isRecordArray(data.paymentTransactions)
  ) {
    throw new Error('The backup file is missing valid data tables.')
  }

  return value as unknown as BillMateBackup
}

export async function exportBackup(): Promise<void> {
  const backup: BillMateBackup = {
    appName: 'BillMate',
    formatVersion: BACKUP_FORMAT_VERSION,
    exportedAt: new Date().toISOString(),
    data: {
      people: await db.people.toArray(),
      payables: await db.payables.toArray(),
      installments: await db.installments.toArray(),
      paymentTransactions: await db.paymentTransactions.toArray()
    }
  }

  const json = JSON.stringify(backup, null, 2)
  const blob = new Blob([json], {
    type: 'application/json'
  })

  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  const date = new Date().toISOString().slice(0, 10)

  link.href = url
  link.download = `${BACKUP_FILE_PREFIX}_${date}.json`

  document.body.appendChild(link)
  link.click()
  document.body.removeChild(link)

  URL.revokeObjectURL(url)

  localStorage.setItem('billmate_last_backup', new Date().toISOString())
}

export async function importBackup(file: File): Promise<void> {
  const fileContent = await file.text()

  let parsed: unknown

  try {
    parsed = JSON.parse(fileContent)
  } catch {
    throw new Error('The selected file is not valid JSON.')
  }

  const backup = validateBackup(parsed)

  await db.transaction(
    'rw',
    db.people,
    db.payables,
    db.installments,
    db.paymentTransactions,
    async () => {
      await db.people.clear()
      await db.payables.clear()
      await db.installments.clear()
      await db.paymentTransactions.clear()

      await db.people.bulkAdd(backup.data.people)
      await db.payables.bulkAdd(backup.data.payables)
      await db.installments.bulkAdd(backup.data.installments)
      await db.paymentTransactions.bulkAdd(
        backup.data.paymentTransactions
      )
    }
  )

  localStorage.setItem(
    'billmate_last_backup',
    backup.exportedAt
  )
}

export function getLastBackupDate(): string | null {
  return localStorage.getItem('billmate_last_backup')
}
