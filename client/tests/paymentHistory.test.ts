import assert from 'node:assert/strict'
import test from 'node:test'

import {
  formatRecordedAt,
  sortPaymentHistory
} from '../src/utils/paymentHistory.ts'

const payments = [
  { id: 'later-payment', paymentDate: '2026-03-01', createdAt: '2026-01-01T10:00:00Z' },
  { id: 'later-recording', paymentDate: '2026-01-01', createdAt: '2026-02-01T10:00:00Z' },
  { id: 'old-snapshot', paymentDate: '2026-02-01' },
  { id: 'invalid-recording', paymentDate: '2026-04-01', createdAt: 'invalid' }
]

test('sorts by recorded time in either direction, leaving unknown times last', () => {
  assert.deepEqual(
    sortPaymentHistory(payments, 'recorded-newest').map(payment => payment.id),
    ['later-recording', 'later-payment', 'old-snapshot', 'invalid-recording']
  )
  assert.deepEqual(
    sortPaymentHistory(payments, 'recorded-oldest').map(payment => payment.id),
    ['later-payment', 'later-recording', 'old-snapshot', 'invalid-recording']
  )
  assert.deepEqual(payments.map(payment => payment.id), [
    'later-payment', 'later-recording', 'old-snapshot', 'invalid-recording'
  ])
})

test('sorts by payment date independently of recorded time', () => {
  assert.deepEqual(
    sortPaymentHistory(payments, 'payment-newest').map(payment => payment.id),
    ['invalid-recording', 'later-payment', 'old-snapshot', 'later-recording']
  )
  assert.deepEqual(
    sortPaymentHistory(payments, 'payment-oldest').map(payment => payment.id),
    ['later-recording', 'old-snapshot', 'later-payment', 'invalid-recording']
  )
})

test('shows unavailable for missing or invalid recording timestamps', () => {
  assert.equal(formatRecordedAt(), 'Unavailable')
  assert.equal(formatRecordedAt('invalid'), 'Unavailable')
  assert.notEqual(formatRecordedAt('2026-02-01T10:00:00Z'), 'Unavailable')
})

test('sorts agreement names in either direction and leaves missing names last', () => {
  const entries = [
    { paymentDate: '2026-01-01', agreementName: 'Zoo' },
    { paymentDate: '2026-01-01', agreementName: 'agreement 10' },
    { paymentDate: '2026-01-01', agreementName: 'Agreement 2' },
    { paymentDate: '2026-01-01' }
  ]

  assert.deepEqual(
    sortPaymentHistory(entries, 'agreement-ascending').map(item => item.agreementName),
    ['Agreement 2', 'agreement 10', 'Zoo', undefined]
  )
  assert.deepEqual(
    sortPaymentHistory(entries, 'agreement-descending').map(item => item.agreementName),
    ['Zoo', 'agreement 10', 'Agreement 2', undefined]
  )
})
