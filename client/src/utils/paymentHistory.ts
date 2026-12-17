export type PaymentHistorySort =
  | 'recorded-newest'
  | 'recorded-oldest'
  | 'payment-newest'
  | 'payment-oldest'
  | 'agreement-ascending'
  | 'agreement-descending'

interface PaymentHistoryEntry {
  paymentDate: string
  createdAt?: string
  agreementName?: string
}

export function formatRecordedAt(value?: string): string {
  if (!value) return 'Unavailable'

  const date = new Date(value)

  if (Number.isNaN(date.getTime())) return 'Unavailable'

  return date.toLocaleString('en-PH', {
    dateStyle: 'medium',
    timeStyle: 'short'
  })
}

export function sortPaymentHistory<T extends PaymentHistoryEntry>(
  payments: T[],
  sort: PaymentHistorySort
): T[] {
  if (sort === 'agreement-ascending' || sort === 'agreement-descending') {
    const direction = sort === 'agreement-ascending' ? 1 : -1

    return [...payments].sort((a, b) => {
      if (!a.agreementName) return b.agreementName ? 1 : 0
      if (!b.agreementName) return -1

      return direction * a.agreementName.localeCompare(
        b.agreementName,
        'en',
        { sensitivity: 'base', numeric: true }
      )
    })
  }

  const field = sort.startsWith('recorded') ? 'createdAt' : 'paymentDate'
  const direction = sort.endsWith('newest') ? -1 : 1

  return [...payments].sort((a, b) => {
    const aTime = a[field] ? Date.parse(a[field]) : NaN
    const bTime = b[field] ? Date.parse(b[field]) : NaN

    if (Number.isNaN(aTime)) return Number.isNaN(bTime) ? 0 : 1
    if (Number.isNaN(bTime)) return -1

    return (aTime - bTime) * direction
  })
}
