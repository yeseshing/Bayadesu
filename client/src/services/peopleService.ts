
import { db } from '../db/database'
import type { Person } from '../types/person'

export async function getAllPeople(): Promise<Person[]> {
  return db.people
    .filter(person => !person.archivedAt)
    .toArray()
}

export async function getPersonById(id: string): Promise<Person | undefined> {
  return db.people.get(id)
}

export async function createPerson(
  name: string,
  contactNumber?: string,
  notes?: string
): Promise<Person> {
  const trimmedName = name.trim()

  if (!trimmedName) {
    throw new Error('Person name is required.')
  }

  const now = new Date().toISOString()

  const person: Person = {
    id: crypto.randomUUID(),
    name: trimmedName,
    contactNumber: contactNumber?.trim() || undefined,
    notes: notes?.trim() || undefined,
    createdAt: now,
    updatedAt: now
  }

  await db.people.add(person)

  return person
}

export async function updatePerson(
  id: string,
  name: string,
  contactNumber?: string,
  notes?: string
): Promise<Person> {
  const existing = await db.people.get(id)

  if (!existing || existing.archivedAt) {
    throw new Error('Person not found.')
  }

  const trimmedName = name.trim()

  if (!trimmedName) {
    throw new Error('Person name is required.')
  }

  const updated: Person = {
    ...existing,
    name: trimmedName,
    contactNumber: contactNumber?.trim() || undefined,
    notes: notes?.trim() || undefined,
    updatedAt: new Date().toISOString()
  }

  await db.people.put(updated)

  return updated
}

export async function archivePerson(id: string): Promise<void> {
  const existing = await db.people.get(id)

  if (!existing) {
    throw new Error('Person not found.')
  }

  const now = new Date().toISOString()

  await db.transaction('rw', db.people, db.payables, async () => {
    await db.people.update(id, {
      archivedAt: now,
      updatedAt: now
    })

    // Archive the person's active payable agreements too.
    await db.payables
      .where('personId')
      .equals(id)
      .filter(payable => !payable.archivedAt)
      .modify({
        archivedAt: now,
        updatedAt: now
      })
  })
}
