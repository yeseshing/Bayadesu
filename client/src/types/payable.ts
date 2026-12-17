
export type PaymentType = 'OneTime' | 'Monthly'

export type CalculationType = 'FixedMonthly' | 'DivideTotal'

export interface Payable {
  id: string
  personId: string
  name: string

  paymentType: PaymentType
  calculationType?: CalculationType

  // All monetary values are stored in centavos.
  totalAmountCents?: number
  monthlyAmountCents?: number

  // Used for monthly agreements.
  startDate: string
  endDate?: string
  dueDay?: number
  installmentCount?: number

  notes?: string
  createdAt: string
  updatedAt: string
  archivedAt?: string
}
