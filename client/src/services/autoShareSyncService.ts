
import { liveQuery } from 'dexie'

import { db } from '../db/database'
import { getSupabaseClient } from '../lib/supabase'
import { buildShareSnapshot } from './shareSnapshotService'
import {
  isShareOwnerSignedIn,
  publishSharedSummary
} from './sharingService'

const DEBOUNCE_MS = 1000
const RETRY_MS = 30000

/**
 * Starts automatic synchronization of active shared summaries.
 *
 * Monitors local IndexedDB changes and republishes summaries
 * using their existing sharing tokens.
 *
 * Returns a cleanup function that stops the listeners.
 */
export function startAutoShareSync(): () => void {
  let stopped = false
  let syncing = false
  let syncRequested = false

  let debounceTimer: ReturnType<typeof setTimeout> | undefined
  let retryTimer: ReturnType<typeof setTimeout> | undefined

  async function synchronize() {
    if (stopped) return

    if (!navigator.onLine) {
      return
    }

    if (syncing) {
      syncRequested = true
      return
    }

    syncing = true
    let publishFailed = false

    try {
      const signedIn = await isShareOwnerSignedIn()

      if (!signedIn) {
        return
      }

      const links = await db.shareLinks.toArray()
      const activeLinks = links.filter(link => link.isActive)

      for (const link of activeLinks) {
        if (stopped) return

        try {
          const snapshot = await buildShareSnapshot(
            link.localPersonId
          )

          await publishSharedSummary(
            link.localPersonId,
            snapshot,
            link.token
          )

          console.info(
            `Bayadesu: shared summary synchronized for ${link.localPersonId}`
          )
        } catch (error) {
          publishFailed = true

          console.error(
            `Bayadesu: unable to synchronize shared summary for ${link.localPersonId}`,
            error
          )
        }
      }
    } catch (error) {
      publishFailed = true

      console.error(
        'Bayadesu: automatic sharing synchronization failed.',
        error
      )
    } finally {
      syncing = false

      if (syncRequested && !stopped) {
        syncRequested = false
        scheduleSync()
      }

      if (publishFailed && !stopped) {
        if (retryTimer) {
          clearTimeout(retryTimer)
        }

        retryTimer = setTimeout(() => {
          void synchronize()
        }, RETRY_MS)
      }
    }
  }

  function scheduleSync() {
    if (stopped) return

    if (debounceTimer) {
      clearTimeout(debounceTimer)
    }

    debounceTimer = setTimeout(() => {
      void synchronize()
    }, DEBOUNCE_MS)
  }

  function handleOnline() {
    scheduleSync()
  }

  function handleVisibilityChange() {
    if (document.visibilityState === 'visible') {
      scheduleSync()
    }
  }

  let authSubscription: { unsubscribe: () => void } | undefined

  try {
    const { data } = getSupabaseClient().auth.onAuthStateChange(event => {
      if (event === 'SIGNED_IN') scheduleSync()
    })
    authSubscription = data.subscription
  } catch (error) {
    console.error('Bayadesu: unable to monitor sharing sign-in.', error)
  }

  // Observe changes to all data tables and sharing links.
  // Counting records is enough to make Dexie track table changes.
  const subscription = liveQuery(() =>
    Promise.all([
      db.people.count(),
      db.payables.count(),
      db.installments.count(),
      db.paymentTransactions.count(),
      db.shareLinks.count()
    ])
  ).subscribe({
    next: () => {
      scheduleSync()
    },
    error: error => {
      console.error(
        'Bayadesu: unable to monitor local database changes.',
        error
      )
    }
  })

  window.addEventListener('online', handleOnline)
  document.addEventListener(
    'visibilitychange',
    handleVisibilityChange
  )

  return () => {
    stopped = true

    subscription.unsubscribe()
    authSubscription?.unsubscribe()

    window.removeEventListener('online', handleOnline)
    document.removeEventListener(
      'visibilitychange',
      handleVisibilityChange
    )

    if (debounceTimer) {
      clearTimeout(debounceTimer)
    }

    if (retryTimer) {
      clearTimeout(retryTimer)
    }
  }
}
