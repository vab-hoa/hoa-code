'use client'

import Link from 'next/link'
import React, { useEffect, useState } from 'react'
import { Loading } from '@/components/loading'
import { contactsOf, ROLE_LABEL, type DirectoryPerson } from '@/lib/directory'
import { formatDate } from '@/lib/format'

export default function PersonDetail({ params }: { params: Promise<{ id: string }> }) {
  const { id } = React.use(params)
  const [person, setPerson] = useState<DirectoryPerson | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false
    setLoading(true)
    fetch('/api/directory')
      .then(async (res) => {
        const body = await res.json()
        if (!res.ok) throw new Error(body.error || `HTTP ${res.status}`)
        return (body.people || []) as DirectoryPerson[]
      })
      .then((people) => {
        if (cancelled) return
        setPerson(people.find((item) => item.id === id) || null)
        setError(null)
      })
      .catch((e: Error) => {
        if (!cancelled) setError(e.message)
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [id])

  if (loading) return <Loading />
  if (error) return <div className="p-6 text-red-600">Error: {error}</div>
  if (!person) return <div className="p-6 text-gray-600">Person not found</div>

  const name = [person.firstName, person.lastName].filter(Boolean).join(' ') || 'Person'
  const emails = contactsOf(person, 'email')
  const phones = contactsOf(person, 'phone')

  return (
    <div className="bg-app-bg min-h-screen">
      <div className="max-w-3xl mx-auto px-4 sm:px-6 lg:px-8 py-6">
        <Link href="/properties" className="text-blue-300 hover:underline text-sm mb-4 inline-block">
          ← Back to properties
        </Link>

        <div className="bg-surface border border-edge rounded-lg p-6 mb-6">
          <h1 className="text-2xl font-bold text-ink mb-1">
            {name}
            {person.inactive && (
              <span className="ml-3 text-xs uppercase tracking-wide text-mute align-middle">Inactive</span>
            )}
          </h1>
          <p className="text-sm text-mute">
            {ROLE_LABEL[person.role]}
            {person.inactive && person.inactiveAt ? ` · inactive since ${formatDate(person.inactiveAt)}` : ''}
          </p>
        </div>

        <section className="bg-surface border border-edge rounded-lg p-6 mb-6">
          <h2 className="text-sm font-semibold text-ink mb-2">Address</h2>
          {person.propertyId ? (
            <Link href={`/properties/${person.propertyId}`} className="text-blue-300 hover:underline text-sm">
              {person.fullAddress || 'View property'}
            </Link>
          ) : (
            <p className="text-sm text-ink">{person.fullAddress || '—'}</p>
          )}
          {person.parcelCode && <p className="text-xs text-mute mt-1">Parcel {person.parcelCode}</p>}
        </section>

        <section className="bg-surface border border-edge rounded-lg p-6 mb-6">
          <h2 className="text-sm font-semibold text-ink mb-2">Labels</h2>
          {person.labels.length === 0 ? (
            <p className="text-sm text-mute">No labels.</p>
          ) : (
            <ul className="flex flex-wrap gap-2">
              {person.labels.map((label) => (
                <li key={label} className="text-xs text-ink border border-edge rounded-full px-2.5 py-1">
                  {label}
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="bg-surface border border-edge rounded-lg p-6 mb-6">
          <h2 className="text-sm font-semibold text-ink mb-2">Email</h2>
          {emails.length === 0 ? (
            <p className="text-sm text-mute">No email on file.</p>
          ) : (
            <ul className="space-y-2">
              {emails.map((contact) => (
                <li key={contact.value} className="text-sm">
                  <a href={`mailto:${contact.value}`} className="text-blue-300 hover:underline break-all">
                    {contact.value}
                  </a>
                  <ContactMeta contact={contact} />
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="bg-surface border border-edge rounded-lg p-6">
          <h2 className="text-sm font-semibold text-ink mb-2">Phone</h2>
          {phones.length === 0 ? (
            <p className="text-sm text-mute">No phone on file.</p>
          ) : (
            <ul className="space-y-2">
              {phones.map((contact) => (
                <li key={contact.value} className="text-sm text-ink">
                  {contact.value}
                  <ContactMeta contact={contact} />
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </div>
  )
}

function ContactMeta({ contact }: { contact: { label: string | null; isPrimary: boolean } }) {
  const bits = [contact.label, contact.isPrimary ? 'primary' : ''].filter(Boolean)
  if (bits.length === 0) return null
  return <span className="text-xs text-mute"> · {bits.join(' · ')}</span>
}
