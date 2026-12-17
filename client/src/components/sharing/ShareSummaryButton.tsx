
import { useEffect, useState } from 'react'

import { buildShareSnapshot } from '../../services/shareSnapshotService'
import {
  isShareOwnerSignedIn,
  publishSharedSummary,
  revokeSharedSummary,
  signInShareOwner
} from '../../services/sharingService'
import {
  deleteShareLink,
  getShareLink,
  saveShareLink
} from '../../services/shareLinkService'

interface ShareSummaryButtonProps {
  personId: string
}

export default function ShareSummaryButton({
  personId
}: ShareSummaryButtonProps) {
  const [signedIn, setSignedIn] = useState(false)
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [showLogin, setShowLogin] = useState(false)
  const [hasActiveLink, setHasActiveLink] = useState(false)
  const [loading, setLoading] = useState(false)
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')

  useEffect(() => {
    let mounted = true

    async function initialize() {
      try {
        const [ownerSignedIn, link] = await Promise.all([
          isShareOwnerSignedIn(),
          getShareLink(personId)
        ])

        if (!mounted) return

        setSignedIn(ownerSignedIn)
        setHasActiveLink(Boolean(link?.isActive))
      } catch (err) {
        if (mounted) {
          setError(
            err instanceof Error
              ? err.message
              : 'Unable to initialize sharing.'
          )
        }
      }
    }

    void initialize()

    return () => {
      mounted = false
    }
  }, [personId])

  async function handleShare() {
    setError('')
    setMessage('')
    setLoading(true)

    try {
      if (!signedIn) {
        await signInShareOwner(email.trim(), password)
        setSignedIn(true)
      }

      const snapshot = await buildShareSnapshot(personId)
      const existingLink = await getShareLink(personId)

      const result = await publishSharedSummary(
        personId,
        snapshot,
        existingLink?.isActive ? existingLink.token : undefined
      )

      let token = existingLink?.token

      if (result.created && result.token) {
        token = result.token
        await saveShareLink(personId, result.token)
      }

      if (!token) {
        throw new Error('The sharing link token could not be retrieved.')
      }

      const shareUrl = new URL(window.location.origin)
      shareUrl.searchParams.set('share', token)

      await navigator.clipboard.writeText(shareUrl.toString())

      setHasActiveLink(true)
      setShowLogin(false)
      setPassword('')
      setMessage(
        result.created
          ? 'Sharing link created and copied!'
          : 'Sharing summary updated and link copied!'
      )
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Unable to create or update sharing link.'
      )
    } finally {
      setLoading(false)
    }
  }

  async function handleRevoke() {
    const confirmed = window.confirm(
      'Revoke this sharing link? Anyone using the link will no longer be able to view this summary.'
    )

    if (!confirmed) return

    setError('')
    setMessage('')
    setLoading(true)

    try {
      if (!signedIn) {
        setShowLogin(true)
        throw new Error('Please sign in as the Bayadesu owner first.')
      }

      await revokeSharedSummary(personId)
      await deleteShareLink(personId)

      setHasActiveLink(false)
      setMessage('Sharing link revoked successfully.')
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Unable to revoke sharing link.'
      )
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="mt-3 space-y-3">
      {!signedIn && (
        <button
          type="button"
          onClick={() => setShowLogin(value => !value)}
          className="rounded-lg border border-indigo-300 px-3 py-2 text-sm font-medium text-indigo-700 hover:bg-indigo-50 dark:border-indigo-700 dark:text-indigo-300 dark:hover:bg-indigo-950"
        >
          {showLogin ? 'Cancel sign in' : 'Sign in to share'}
        </button>
      )}

      {showLogin && !signedIn && (
        <div className="max-w-sm space-y-2 rounded-lg border border-slate-200 p-3 dark:border-slate-700">
          <p className="text-sm font-semibold text-slate-700 dark:text-slate-200">
            Bayadesu owner sign in
          </p>

          <input
            type="email"
            value={email}
            onChange={event => setEmail(event.target.value)}
            placeholder="Owner email"
            autoComplete="username"
            className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-600 dark:bg-slate-800 dark:text-white"
          />

          <input
            type="password"
            value={password}
            onChange={event => setPassword(event.target.value)}
            placeholder="Password"
            autoComplete="current-password"
            className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-600 dark:bg-slate-800 dark:text-white"
          />

          <button
            type="button"
            onClick={() => void handleShare()}
            disabled={loading || !email.trim() || !password}
            className="w-full rounded-lg bg-indigo-600 px-3 py-2 text-sm font-medium text-white hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {loading ? 'Signing in...' : 'Sign in and create link'}
          </button>
        </div>
      )}

      {signedIn && (
        <div className="flex flex-wrap gap-2">
          
      <button
        type="button"
        onClick={() => void handleShare()}
        disabled={loading}
        className="rounded-lg px-3 py-2 text-sm font-medium transition-colors disabled:opacity-50"
        style={{
          backgroundColor: 'var(--bm-neon)',
          color: 'var(--bm-neon-foreground)'
        }}
        onMouseEnter={(e) => {
          if (!loading) {
            e.currentTarget.style.backgroundColor = 'var(--bm-neon-hover)'
          }
        }}
        onMouseLeave={(e) => {
          e.currentTarget.style.backgroundColor = 'var(--bm-neon)'
        }}
      >
        {loading
          ? 'Please wait...'
          : hasActiveLink
            ? 'Update / Copy Link'
            : 'Share Summary'}
      </button>

          {hasActiveLink && (
            <button
              type="button"
              onClick={() => void handleRevoke()}
              disabled={loading}
              className="rounded-lg border border-red-300 px-3 py-2 text-sm font-medium text-red-600 hover:bg-red-50 disabled:opacity-50 dark:border-red-800 dark:text-red-400 dark:hover:bg-red-950"
            >
              Revoke Link
            </button>
          )}
        </div>
      )}

      {message && (
        <p className="text-sm text-green-600 dark:text-green-400">
          {message}
        </p>
      )}

      {error && (
        <p className="text-sm text-red-600 dark:text-red-400">
          {error}
        </p>
      )}
    </div>
  )
}
