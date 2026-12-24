'use client'

import { useState, useEffect, useRef } from 'react'
import { getEmails, getEmailLinkedWorkItems, getNeedsReviewCount, getOpenWorkItemChoices } from '@/lib/queries'
import { Loading } from '@/components/loading'
import { formatDateTime } from '@/lib/format'
import { DISPOSITION_LABELS, EMAIL_CLASSIFICATION_LABELS } from '@/lib/constants'
import Link from 'next/link'

function emailLabel(email: { disposition?: string | null; classification?: string | null }) {
  if (email.disposition && DISPOSITION_LABELS[email.disposition]) return DISPOSITION_LABELS[email.disposition]
  if (email.classification && EMAIL_CLASSIFICATION_LABELS[email.classification]) {
    return EMAIL_CLASSIFICATION_LABELS[email.classification]
  }
  return email.classification || 'unclassified'
}

function reasonReady(value: string) {
  return value.replace(/\s/g, '').length >= 3
}

function titleFromSubject(subject: string | null | undefined) {
  return (subject || '').replace(/^((re|fwd)\s*:\s*)+/i, '').trim()
}

export default function EmailsPage() {
  const [emails, setEmails] = useState<any[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [showNoise, setShowNoise] = useState(false)
  const [needsReviewOnly, setNeedsReviewOnly] = useState(false)
  const [reviewCount, setReviewCount] = useState(0)
  const [selectedEmail, setSelectedEmail] = useState<any>(null)
  const [linkedItems, setLinkedItems] = useState<any[]>([])
  const [offset, setOffset] = useState(0)
  const pageSize = 50

  const loadEmails = async (off: number) => {
    setLoading(true)
    try {
      const data = await getEmails({
        isNoise: showNoise ? undefined : false,
        needsReview: needsReviewOnly ? true : undefined,
        limit: pageSize,
        offset: off,
      })
      setEmails(data)
      setError(null)
    } catch (e: any) {
      setError(e.message)
    } finally {
      setLoading(false)
    }
  }

  const loadCount = async () => {
    setReviewCount(await getNeedsReviewCount())
  }

  useEffect(() => {
    loadEmails(offset)
  }, [showNoise, needsReviewOnly, offset])

  useEffect(() => {
    loadCount()
  }, [])

  useEffect(() => {
    if (!selectedEmail) return
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setSelectedEmail(null)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [selectedEmail])

  const handleSelectEmail = async (email: any) => {
    setSelectedEmail(email)
    const items = await getEmailLinkedWorkItems(email.id)
    setLinkedItems(items)
  }

  const handleResolved = async (patch: { disposition: string; dispositionReason: string; workItemId?: string }) => {
    setSelectedEmail((current: any) => current ? {
      ...current,
      needs_review: false,
      disposition: patch.disposition,
      disposition_reason: patch.dispositionReason,
    } : current)
    if (patch.workItemId) {
      const items = await getEmailLinkedWorkItems(selectedEmail.id)
      setLinkedItems(items)
    }
    await loadEmails(offset)
    await loadCount()
  }

  if (loading && emails.length === 0) return <Loading />

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6">
      <h1 className="text-2xl font-bold text-ink mb-6">
        Emails{reviewCount > 0 ? ` · ${reviewCount} need review` : ''}
      </h1>

      <div className="mb-4 flex items-center gap-4">
        <label className="flex items-center gap-2 text-sm text-ink">
          <input
            type="checkbox"
            checked={showNoise}
            onChange={e => { setOffset(0); setShowNoise(e.target.checked) }}
            className="rounded"
          />
          Show noise emails
        </label>
        <label className="flex items-center gap-2 text-sm text-ink">
          <input
            type="checkbox"
            checked={needsReviewOnly}
            onChange={e => { setOffset(0); setNeedsReviewOnly(e.target.checked) }}
            className="rounded"
          />
          Needs review only
        </label>
      </div>

      {error && <div className="text-red-600 mb-4">Error: {error}</div>}

      <div className="bg-white rounded-lg shadow overflow-x-auto mb-6">
        <table className="w-full">
          <thead className="bg-gray-50 border-b border-gray-200">
            <tr>
              <th className="px-4 py-2 text-left text-xs font-semibold text-gray-700">Date</th>
              <th className="px-4 py-2 text-left text-xs font-semibold text-gray-700">From</th>
              <th className="px-4 py-2 text-left text-xs font-semibold text-gray-700">Subject</th>
              <th className="px-4 py-2 text-left text-xs font-semibold text-gray-700">Classification</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100">
            {emails.map(email => (
              <tr
                key={email.id}
                onClick={() => handleSelectEmail(email)}
                className="hover:bg-blue-50 cursor-pointer"
              >
                <td className="px-4 py-2 text-xs text-gray-600">{formatDateTime(email.received_date)}</td>
                <td className="px-4 py-2 text-sm text-gray-900">{email.from_name || email.from_email}</td>
                <td className="px-4 py-2 text-sm text-gray-700 truncate">{email.subject || '(no subject)'}</td>
                <td className={`px-4 py-2 text-xs ${email.needs_review ? 'text-amber-800 font-medium' : 'text-gray-700'}`}>
                  {emailLabel(email)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="mb-6 flex items-center justify-between text-sm">
        <span className="text-ink">
          {emails.length === 0 ? 'No emails' : `${offset + 1}–${offset + emails.length}`}
          {loading ? ' · loading…' : ''}
        </span>
        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => setOffset(current => Math.max(0, current - pageSize))}
            disabled={offset === 0 || loading}
            className="px-3 py-1 rounded border border-edge bg-surface text-ink disabled:opacity-40"
          >
            Previous
          </button>
          <button
            type="button"
            onClick={() => setOffset(current => current + pageSize)}
            disabled={loading || emails.length < pageSize}
            className="px-3 py-1 rounded border border-edge bg-surface text-ink disabled:opacity-40"
          >
            Next
          </button>
        </div>
      </div>

      {selectedEmail && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50">
          <div className="bg-white rounded-lg shadow-xl max-w-2xl w-full max-h-[80vh] flex flex-col m-4">
            <div className="flex items-center justify-between p-4 border-b border-gray-200">
              <h3 className="font-bold text-gray-900 flex-1">{selectedEmail.subject || '(no subject)'}</h3>
              <button type="button" onClick={() => setSelectedEmail(null)} className="text-gray-500 hover:text-gray-700 text-xl">
                ✕
              </button>
            </div>

            <div className="px-4 py-3 border-b border-gray-100 text-xs text-gray-600">
              <div>From: {selectedEmail.from_name} &lt;{selectedEmail.from_email}&gt;</div>
              <div>Date: {formatDateTime(selectedEmail.received_date)}</div>
              <div>{emailLabel(selectedEmail)}</div>
              {selectedEmail.disposition_reason && <div>Reason: {selectedEmail.disposition_reason}</div>}
              {selectedEmail.classification && <div>Classification: {selectedEmail.classification}</div>}
            </div>

            <div className="flex-1 overflow-y-auto p-4">
              <pre className="text-xs text-gray-800 font-mono whitespace-pre-wrap break-words">
                {selectedEmail.body_text || '(no body)'}
              </pre>
            </div>

            {selectedEmail.needs_review ? (
              <ReviewPanel email={selectedEmail} onResolved={handleResolved} />
            ) : null}

            {linkedItems.length > 0 && (
              <div className="p-4 border-t border-gray-200">
                <div className="text-sm font-semibold text-gray-900 mb-2">Linked Work Items:</div>
                <ul className="space-y-1 text-sm">
                  {linkedItems.map(link => (
                    <li key={link.work_item_id}>
                      <Link
                        href={`/work-items/${link.work_item_id}`}
                        className="text-blue-600 hover:underline"
                      >
                        {link.work_items?.title || `Item ${link.work_item_id}`}
                      </Link>
                    </li>
                  ))}
                </ul>
              </div>
            )}

            <div className="p-4 border-t border-gray-200 text-right">
              <button
                type="button"
                onClick={() => setSelectedEmail(null)}
                className="px-3 py-1 bg-gray-100 hover:bg-gray-200 text-gray-800 rounded text-sm"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

function ReviewPanel({
  email,
  onResolved,
}: {
  email: any
  onResolved: (patch: { disposition: string; dispositionReason: string; workItemId?: string }) => Promise<void>
}) {
  const reasonRef = useRef<HTMLInputElement>(null)
  const [reason, setReason] = useState('')
  const [mode, setMode] = useState<'link' | 'create' | null>(null)
  const [search, setSearch] = useState('')
  const [items, setItems] = useState<any[]>([])
  const [picked, setPicked] = useState<string>('')
  const [title, setTitle] = useState(titleFromSubject(email.subject))
  const [category, setCategory] = useState('work_order')
  const [parcel, setParcel] = useState(email.primary_parcel_code || '')
  const [priority, setPriority] = useState('normal')
  const [saving, setSaving] = useState(false)
  const [panelError, setPanelError] = useState<string | null>(null)

  useEffect(() => {
    reasonRef.current?.focus()
  }, [email.id])

  useEffect(() => {
    if (mode !== 'link') return
    const timer = setTimeout(() => {
      getOpenWorkItemChoices(search).then(setItems)
    }, 200)
    return () => clearTimeout(timer)
  }, [mode, search])

  const post = async (action: 'update' | 'unrelated' | 'new_request') => {
    setSaving(true)
    setPanelError(null)
    try {
      const response = await fetch('/api/emails/review', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          emailId: email.id,
          action,
          reason,
          workItemId: action === 'update' ? picked : undefined,
          newItem: action === 'new_request' ? {
            title,
            category,
            parcelCode: parcel || null,
            priority,
          } : undefined,
        }),
      })
      const data = await response.json()
      if (response.status === 409) {
        setPanelError('Already reviewed — refreshing')
        await onResolved({
          disposition: data.disposition || email.disposition,
          dispositionReason: data.dispositionReason || email.disposition_reason || '',
        })
        return
      }
      if (!response.ok) {
        setPanelError(data.error || 'Could not save')
        return
      }
      await onResolved({
        disposition: data.disposition,
        dispositionReason: data.dispositionReason,
        workItemId: data.workItemId,
      })
    } catch (error: any) {
      setPanelError(error.message || 'Could not save')
    } finally {
      setSaving(false)
    }
  }

  const onKeyDown = (event: React.KeyboardEvent) => {
    if (event.key !== 'Enter' || saving) return
    if (mode === 'link' && picked) {
      event.preventDefault()
      post('update')
    } else if (mode === 'create' && title.trim()) {
      event.preventDefault()
      post('new_request')
    }
  }

  return (
    <div className="p-4 border-t border-amber-200 bg-amber-50" onKeyDown={onKeyDown}>
      <div className="text-sm font-semibold text-gray-900 mb-2">Review this email</div>
      <label htmlFor="review-reason" className="block text-xs text-gray-700 mb-1">Reason (one line)</label>
      <input
        id="review-reason"
        ref={reasonRef}
        value={reason}
        onChange={e => setReason(e.target.value)}
        className="w-full mb-3 px-2 py-1 border border-gray-300 rounded text-sm text-gray-900"
      />
      <div className="flex flex-wrap gap-2 mb-3">
        <button type="button" disabled={saving} onClick={() => setMode(mode === 'link' ? null : 'link')} className="px-3 py-1 bg-white border border-gray-300 rounded text-sm text-gray-900">
          Link to work item
        </button>
        <button type="button" disabled={saving} onClick={() => setMode(mode === 'create' ? null : 'create')} className="px-3 py-1 bg-white border border-gray-300 rounded text-sm text-gray-900">
          Create work item
        </button>
        <button
          type="button"
          disabled={saving || !reasonReady(reason)}
          onClick={() => post('unrelated')}
          className="px-3 py-1 bg-white border border-gray-300 rounded text-sm text-gray-900 disabled:opacity-40"
        >
          Not a work item
        </button>
      </div>

      {mode === 'link' && (
        <div className="mb-3">
          <label htmlFor="review-search" className="block text-xs text-gray-700 mb-1">Search open items</label>
          <input
            id="review-search"
            value={search}
            onChange={e => setSearch(e.target.value)}
            className="w-full mb-2 px-2 py-1 border border-gray-300 rounded text-sm text-gray-900"
          />
          <ul className="max-h-36 overflow-y-auto border border-gray-200 rounded bg-white">
            {items.map(item => (
              <li key={item.id}>
                <button
                  type="button"
                  onClick={() => setPicked(item.id)}
                  className={`w-full text-left px-2 py-1 text-sm ${picked === item.id ? 'bg-blue-50' : ''}`}
                >
                  <span className="text-gray-900">{item.title || '(no title)'}</span>
                  <span className="text-gray-500"> · {item.category} · {item.status}</span>
                </button>
              </li>
            ))}
            {items.length === 0 && <li className="px-2 py-1 text-sm text-gray-500">No open items</li>}
          </ul>
          <button
            type="button"
            disabled={saving || !picked}
            onClick={() => post('update')}
            className="mt-2 px-3 py-1 bg-blue-600 text-white rounded text-sm disabled:opacity-40"
          >
            {saving ? 'Saving…' : 'Link'}
          </button>
        </div>
      )}

      {mode === 'create' && (
        <div className="mb-3 grid gap-2">
          <label htmlFor="review-title" className="text-xs text-gray-700">Title</label>
          <input id="review-title" value={title} onChange={e => setTitle(e.target.value)} className="px-2 py-1 border border-gray-300 rounded text-sm text-gray-900" />
          <label htmlFor="review-category" className="text-xs text-gray-700">Category</label>
          <select id="review-category" value={category} onChange={e => setCategory(e.target.value)} className="px-2 py-1 border border-gray-300 rounded text-sm text-gray-900">
            <option value="work_order">Work order</option>
            <option value="arc_request">ARC request</option>
            <option value="violation">Violation</option>
            <option value="other">Other</option>
          </select>
          <label htmlFor="review-parcel" className="text-xs text-gray-700">Parcel</label>
          <input id="review-parcel" value={parcel} onChange={e => setParcel(e.target.value)} className="px-2 py-1 border border-gray-300 rounded text-sm text-gray-900" />
          <label htmlFor="review-priority" className="text-xs text-gray-700">Priority</label>
          <select id="review-priority" value={priority} onChange={e => setPriority(e.target.value)} className="px-2 py-1 border border-gray-300 rounded text-sm text-gray-900">
            <option value="normal">Normal</option>
            <option value="low">Low</option>
            <option value="high">High</option>
            <option value="urgent">Urgent</option>
          </select>
          <button
            type="button"
            disabled={saving || !title.trim()}
            onClick={() => post('new_request')}
            className="px-3 py-1 bg-blue-600 text-white rounded text-sm disabled:opacity-40 justify-self-start"
          >
            {saving ? 'Saving…' : 'Create'}
          </button>
        </div>
      )}

      {saving && mode !== 'link' && mode !== 'create' && <div className="text-sm text-gray-700">Saving…</div>}
      {panelError && <div className="text-sm text-red-700">{panelError}</div>}
    </div>
  )
}
