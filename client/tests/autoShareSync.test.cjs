const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const test = require('node:test')
const vm = require('node:vm')
const ts = require('typescript')

test('signing in refreshes active shares and unsubscribes on cleanup', async () => {
  let onAuthChange
  let unsubscribed = false
  const timers = new Map()
  let nextTimer = 0
  const published = []
  const db = {
    shareLinks: {
      toArray: async () => [
        { localPersonId: 'one', token: 'token-one', isActive: true },
        { localPersonId: 'two', token: 'token-two', isActive: true },
        { localPersonId: 'three', token: 'token-three', isActive: false }
      ]
    }
  }
  const dependencies = {
    dexie: { liveQuery: () => ({ subscribe: () => ({ unsubscribe() {} }) }) },
    '../db/database': { db },
    '../lib/supabase': {
      getSupabaseClient: () => ({
        auth: {
          onAuthStateChange: callback => {
            onAuthChange = callback
            return { data: { subscription: { unsubscribe: () => { unsubscribed = true } } } }
          }
        }
      })
    },
    './shareSnapshotService': {
      buildShareSnapshot: async personId => ({ personId })
    },
    './sharingService': {
      isShareOwnerSignedIn: async () => true,
      publishSharedSummary: async (personId, snapshot, token) => {
        published.push({ personId, snapshot, token })
      }
    }
  }
  const source = fs.readFileSync(
    path.join(__dirname, '../src/services/autoShareSyncService.ts'),
    'utf8'
  )
  const js = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS }
  }).outputText
  const syncExports = {}
  const eventTarget = { addEventListener() {}, removeEventListener() {} }

  vm.runInNewContext(js, {
    exports: syncExports,
    require: name => {
      if (dependencies[name]) return dependencies[name]
      throw new Error(`Unexpected dependency: ${name}`)
    },
    navigator: { onLine: true },
    window: eventTarget,
    document: eventTarget,
    console: { info() {}, error: console.error },
    setTimeout: callback => {
      const id = ++nextTimer
      timers.set(id, callback)
      return id
    },
    clearTimeout: id => timers.delete(id)
  })

  const stop = syncExports.startAutoShareSync()
  onAuthChange('SIGNED_IN')
  assert.equal(timers.size, 1)
  const callback = [...timers.values()][0]
  timers.clear()
  callback()
  await new Promise(resolve => setImmediate(resolve))

  assert.deepEqual(published.map(item => item.personId), ['one', 'two'])
  assert.equal(published[0].snapshot.personId, 'one')
  assert.equal(published[1].token, 'token-two')
  stop()
  assert.equal(unsubscribed, true)
})
