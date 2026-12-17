
export type PaymentMethod =
  | 'Cash'
  | 'BankTransfer'
  | 'GCash'
  | 'Maya'
  | 'Other'


export interface PaymentTransaction {
  id: string
  installmentId: string

  // Positive for payments, negative for reversals.
  // Existing payment records remain compatible.
  amountPaidCents: number

  paymentDate: string
  paymentMethod: PaymentMethod
  referenceNumber?: string
  notes?: string
  createdAt: string

  // Bulk payment information.
  paymentGroupId?: string
  paymentGroupTotalCents?: number

  // Correction and reversal information.
  transactionType?: 'Payment' | 'Reversal'
  reversesTransactionId?: string
  reversalReason?: string
}

