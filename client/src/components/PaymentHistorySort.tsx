import type { PaymentHistorySort as SortOption } from '../utils/paymentHistory'

interface PaymentHistorySortProps {
  value: SortOption
  onChange: (value: SortOption) => void
  includeAgreement?: boolean
}

export default function PaymentHistorySort({
  value,
  onChange,
  includeAgreement = false
}: PaymentHistorySortProps) {
  return (
    <label className="flex flex-wrap items-center gap-2 text-sm text-slate-600">
      Sort payment history
      <select
        value={value}
        onChange={event => onChange(event.target.value as SortOption)}
        className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-700"
      >
        <option value="recorded-newest">Recorded: newest first</option>
        <option value="recorded-oldest">Recorded: oldest first</option>
        <option value="payment-newest">Payment date: newest first</option>
        <option value="payment-oldest">Payment date: oldest first</option>
        {includeAgreement && (
          <>
            <option value="agreement-ascending">Agreement: A to Z</option>
            <option value="agreement-descending">Agreement: Z to A</option>
          </>
        )}
      </select>
    </label>
  )
}
