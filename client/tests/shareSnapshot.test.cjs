const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const test = require('node:test')
const vm = require('node:vm')
const ts = require('typescript')

test('shared snapshots carry each payment and reversal recording timestamp', async () => {
  const transactions = [
    { installmentId: 'i1', paymentDate: '2026-01-01', createdAt: '2026-02-01T10:00:00Z', amountPaidCents: 500, paymentMethod: 'Cash' },
    { installmentId: 'i1', paymentDate: '2026-01-02', createdAt: '2026-02-02T11:00:00Z', amountPaidCents: -500, paymentMethod: 'Cash', transactionType: 'Reversal' },
    { installmentId: 'i1', paymentDate: '2026-01-03', amountPaidCents: 200, paymentMethod: 'Cash' }
  ]
  const db = {
    people: { get: async () => ({ name: 'Person' }) },
    payables: { where: () => ({ equals: () => ({ toArray: async () => [{ id: 'p1', name: 'Agreement', paymentType: 'OneTime', startDate: '2026-01-01' }] }) }) },
    installments: { toArray: async () => [{ id: 'i1', payableId: 'p1', installmentNumber: 1, dueDate: '2026-01-01', amountDueCents: 1000 }] },
    paymentTransactions: { toArray: async () => transactions }
  }
  const source = fs.readFileSync(
    path.join(__dirname, '../src/services/shareSnapshotService.ts'),
    'utf8'
  )
  const js = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS }
  }).outputText
  const snapshotExports = {}

  vm.runInNewContext(js, {
    exports: snapshotExports,
    require: name => {
      if (name === '../db/database') return { db }
      throw new Error(`Unexpected dependency: ${name}`)
    }
  })

  const snapshot = await snapshotExports.buildShareSnapshot('person')
  assert.equal(snapshot.payments[0].createdAt, transactions[0].createdAt)
  assert.equal(snapshot.payments[1].createdAt, transactions[1].createdAt)
  assert.equal(snapshot.payments[1].transactionType, 'Reversal')
  assert.equal(snapshot.payments[2].createdAt, undefined)
})
