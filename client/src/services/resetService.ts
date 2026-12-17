
import { db } from '../db/database'

/**
 * Permanently clears all BillMate financial records.
 *
 * Preserves:
 * - Night Mode preference
 * - Neon accent color
 * - IndexedDB database and schema
 *
 * Removes:
 * - People
 * - Payable agreements
 * - Installments
 * - Payment transactions and reversal history
 */
export async function resetAllBillMateData(): Promise<void> {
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
    }
  )

  // A previous backup may contain the old records.
  // Require a new backup after starting with fresh data.
  try {
    localStorage.removeItem('billmate_last_backup')
  } catch {
    // Database reset has already completed.
  }
}
