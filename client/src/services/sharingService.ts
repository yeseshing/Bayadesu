
import { getSupabaseClient } from '../lib/supabase'

const EDGE_FUNCTION_NAME = 'bayadesu-sharing'

export type ShareSnapshot = object

export interface PublishShareResponse {
  success: boolean
  created?: boolean
  updated?: boolean
  token?: string
}

export interface GetShareResponse<T extends ShareSnapshot> {
  snapshot: T
}

export interface RevokeShareResponse {
  success: boolean
  revoked: boolean
}

/**
 * Sign in using the Bayadesu owner's Supabase account.
 *
 * Public signup is not required. This uses the owner account
 * that was already created in Supabase.
 */
export async function signInShareOwner(
  email: string,
  password: string
): Promise<void> {
  const supabase = getSupabaseClient()

  const { error } = await supabase.auth.signInWithPassword({
    email,
    password
  })

  if (error) {
    throw new Error(`Owner sign-in failed: ${error.message}`)
  }
}

/**
 * Sign out the current owner.
 */
export async function signOutShareOwner(): Promise<void> {
  const supabase = getSupabaseClient()

  const { error } = await supabase.auth.signOut()

  if (error) {
    throw new Error(`Owner sign-out failed: ${error.message}`)
  }
}

/**
 * Check whether an owner session currently exists.
 */
export async function isShareOwnerSignedIn(): Promise<boolean> {
  const supabase = getSupabaseClient()

  const { data, error } = await supabase.auth.getSession()

  if (error) {
    throw new Error(`Unable to check owner session: ${error.message}`)
  }

  return Boolean(data.session)
}

/**
 * Publish a person's summary.
 *
 * If token is omitted, the Edge Function creates a new share
 * and returns the raw token.
 *
 * If token is supplied, the existing share is updated.
 */
export async function publishSharedSummary(
  localPersonId: string,
  snapshot: ShareSnapshot,
  token?: string
): Promise<PublishShareResponse> {
  const supabase = getSupabaseClient()

  const { data, error } = await supabase.functions.invoke(
    EDGE_FUNCTION_NAME,
    {
      body: {
        action: 'publish',
        local_person_id: localPersonId,
        snapshot,
        ...(token ? { token } : {})
      }
    }
  )

  if (error) {
    throw new Error(`Unable to publish summary: ${error.message}`)
  }

  const result = data as PublishShareResponse

  if (!result?.success) {
    throw new Error('The sharing service did not confirm the publish request.')
  }

  return result
}

/**
 * Retrieve a published summary using its share token.
 *
 * This is a public read-only operation. The recipient does
 * not need a Supabase account.
 */
export async function getSharedSummary<
  T extends ShareSnapshot = ShareSnapshot
>(token: string): Promise<T> {
  const supabase = getSupabaseClient()

  const { data, error } = await supabase.functions.invoke(
    EDGE_FUNCTION_NAME,
    {
      body: {
        action: 'get',
        token
      }
    }
  )

  if (error) {
    throw new Error(`Unable to load shared summary: ${error.message}`)
  }

  const result = data as GetShareResponse<T>

  if (!result?.snapshot) {
    throw new Error('The shared summary was not found or is no longer available.')
  }

  return result.snapshot
}

/**
 * Revoke a person's published summary.
 *
 * The owner must be signed in.
 */
export async function revokeSharedSummary(
  localPersonId: string
): Promise<void> {
  const supabase = getSupabaseClient()

  const { data, error } = await supabase.functions.invoke(
    EDGE_FUNCTION_NAME,
    {
      body: {
        action: 'revoke',
        local_person_id: localPersonId
      }
    }
  )

  if (error) {
    throw new Error(`Unable to revoke share: ${error.message}`)
  }

  const result = data as RevokeShareResponse

  if (!result?.success || !result.revoked) {
    throw new Error('The sharing service did not confirm the revoke request.')
  }
}
