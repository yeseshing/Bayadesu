
import { db, type ShareLink } from '../db/database'

/**
 * Save a newly created share link or update its existing token.
 */
export async function saveShareLink(
  localPersonId: string,
  token: string
): Promise<void> {
  const now = Date.now()
  const existing = await db.shareLinks.get(localPersonId)

  const shareLink: ShareLink = {
    localPersonId,
    token,
    createdAt: existing?.createdAt ?? now,
    updatedAt: now,
    isActive: true
  }

  await db.shareLinks.put(shareLink)
}

/**
 * Retrieve the saved share link for one person.
 */
export async function getShareLink(
  localPersonId: string
): Promise<ShareLink | undefined> {
  return db.shareLinks.get(localPersonId)
}

/**
 * Retrieve all active share links.
 */
export async function getActiveShareLinks(): Promise<ShareLink[]> {
  const links = await db.shareLinks.toArray()
  return links.filter(link => link.isActive)
}

/**
 * Delete a saved share link after it has been successfully revoked.
 */
export async function deleteShareLink(
  localPersonId: string
): Promise<void> {
  await db.shareLinks.delete(localPersonId)
}
