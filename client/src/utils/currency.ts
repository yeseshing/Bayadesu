
const pesoFormatter = new Intl.NumberFormat('en-PH', {
  style: 'currency',
  currency: 'PHP',
  minimumFractionDigits: 2,
  maximumFractionDigits: 2
})

export function formatPeso(amountCents: number): string {
  return pesoFormatter.format(amountCents / 100)
}

export function pesoToCents(amount: number): number {
  if (!Number.isFinite(amount) || amount < 0) {
    throw new Error('Invalid peso amount.')
  }

  return Math.round(amount * 100)
}
