import { NextRequest, NextResponse } from 'next/server'
import { requireBoard } from '@/lib/require-board'
import { createSupabaseAdmin } from '@/lib/supabase-admin'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

const ACTIONS = ['update', 'unrelated', 'new_request'] as const
type Action = (typeof ACTIONS)[number]

const CATEGORIES = ['work_order', 'arc_request', 'violation', 'other']
const PRIORITIES = ['urgent', 'high', 'normal', 'low']
const CLOSED = ['closed', 'completed', 'cancelled']

type NewItem = {
  title?: string
  category?: string
  parcelCode?: string | null
  priority?: string
}

export async function POST(request: NextRequest) {
  const access = await requireBoard()
  if (!access.ok) return access.response

  let body: {
    emailId?: string
    action?: string
    workItemId?: string
    reason?: string
    newItem?: NewItem
  }
  try {
    body = await request.json()
  } catch {
    return NextResponse.json({ error: 'Invalid JSON' }, { status: 400 })
  }

  const emailId = body.emailId || ''
  const action = body.action as Action
  if (!emailId) return NextResponse.json({ error: 'emailId is required' }, { status: 400 })
  if (!ACTIONS.includes(action)) return NextResponse.json({ error: 'Unknown action' }, { status: 400 })

  const reason = (body.reason || '').trim()
  if (action === 'unrelated' && reason.replace(/\s/g, '').length < 3) {
    return NextResponse.json({ error: 'A reason of at least 3 characters is required' }, { status: 400 })
  }
  if (action === 'update' && !body.workItemId) {
    return NextResponse.json({ error: 'workItemId is required' }, { status: 400 })
  }
  if (action === 'new_request') {
    const title = body.newItem?.title?.trim() || ''
    const category = body.newItem?.category || ''
    if (!title || !CATEGORIES.includes(category)) {
      return NextResponse.json({ error: 'title and a valid category are required' }, { status: 400 })
    }
  }

  const admin = createSupabaseAdmin()
  const { data: email, error: emailError } = await admin
    .from('email_message')
    .select('id, disposition, disposition_reason, needs_review, subject, body_text, from_name, from_email, received_date, gmail_message_id, gmail_thread_id, primary_parcel_code')
    .eq('id', emailId)
    .maybeSingle()

  if (emailError) {
    if (/reviewed_by|reviewed_at/.test(emailError.message)) {
      return NextResponse.json({
        error: 'reviewed_by and reviewed_at are missing. Apply hoa-tracker/schema_email_review_audit.sql',
      }, { status: 500 })
    }
    return NextResponse.json({ error: emailError.message }, { status: 500 })
  }
  if (!email) return NextResponse.json({ error: 'Email not found' }, { status: 404 })

  const open = email.needs_review === true || email.disposition === 'needs_review'
  if (!open) {
    const same = await sameDecision(admin, email, action, body.workItemId)
    if (same.ok) {
      return NextResponse.json({
        success: true,
        alreadyResolved: true,
        disposition: email.disposition,
        dispositionReason: email.disposition_reason,
        workItemId: same.workItemId,
      })
    }
    return NextResponse.json({
      error: 'Already reviewed',
      disposition: email.disposition,
      dispositionReason: email.disposition_reason,
      needsReview: email.needs_review,
    }, { status: 409 })
  }

  const reviewedAt = new Date().toISOString()
  try {
    if (action === 'unrelated') {
      await markEmail(admin, emailId, {
        disposition: 'unrelated',
        disposition_reason: reason,
        needs_review: false,
        reviewed_by: access.email,
        reviewed_at: reviewedAt,
      })
      return NextResponse.json({ success: true, disposition: 'unrelated', dispositionReason: reason })
    }

    if (action === 'update') {
      const item = await loadOpenItem(admin, body.workItemId || '')
      if (!item) return NextResponse.json({ error: 'Work item not found' }, { status: 404 })
      if (CLOSED.includes(item.status)) {
        return NextResponse.json({ error: 'That work item is closed' }, { status: 400 })
      }
      const { error: linkError } = await admin.from('issue_email_link').upsert({
        work_item_id: item.id,
        email_message_id: emailId,
        role: 'update',
        match_method: 'manual',
        match_confidence: 1,
      }, { onConflict: 'work_item_id,email_message_id' })
      if (linkError) return NextResponse.json({ error: linkError.message }, { status: 500 })
      const storedReason = reason || `Linked manually to ${item.title || 'work item'}`
      await markEmail(admin, emailId, {
        disposition: 'update',
        disposition_reason: storedReason,
        needs_review: false,
        reviewed_by: access.email,
        reviewed_at: reviewedAt,
      })
      return NextResponse.json({
        success: true,
        disposition: 'update',
        dispositionReason: storedReason,
        workItemId: item.id,
      })
    }

    const created = await createFromEmail(admin, email, body.newItem || {}, reason, access.email, reviewedAt)
    return NextResponse.json({
      success: true,
      disposition: 'new_request',
      dispositionReason: created.reason,
      workItemId: created.workItemId,
    })
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Review failed'
    return NextResponse.json({ error: message }, { status: 500 })
  }
}

async function sameDecision(
  admin: ReturnType<typeof createSupabaseAdmin>,
  email: { id: string; disposition: string | null },
  action: Action,
  workItemId?: string,
): Promise<{ ok: boolean; workItemId?: string }> {
  if (action === 'unrelated') return { ok: email.disposition === 'unrelated' }
  if (action === 'update') {
    if (email.disposition !== 'update' || !workItemId) return { ok: false }
    const { data } = await admin
      .from('issue_email_link')
      .select('work_item_id')
      .eq('email_message_id', email.id)
      .eq('work_item_id', workItemId)
      .maybeSingle()
    return data ? { ok: true, workItemId } : { ok: false }
  }
  if (email.disposition !== 'new_request') return { ok: false }
  const { data } = await admin
    .from('issue_email_link')
    .select('work_item_id')
    .eq('email_message_id', email.id)
    .eq('role', 'origin')
    .limit(1)
  const existing = data?.[0]?.work_item_id as string | undefined
  return existing ? { ok: true, workItemId: existing } : { ok: false }
}

async function loadOpenItem(admin: ReturnType<typeof createSupabaseAdmin>, id: string) {
  const { data, error } = await admin.from('work_items').select('id, title, status').eq('id', id).maybeSingle()
  if (error) throw new Error(error.message)
  return data
}

async function markEmail(
  admin: ReturnType<typeof createSupabaseAdmin>,
  emailId: string,
  patch: Record<string, unknown>,
) {
  const { error } = await admin.from('email_message').update(patch).eq('id', emailId)
  if (error) {
    if (/reviewed_by|reviewed_at/.test(error.message)) {
      throw new Error('reviewed_by and reviewed_at are missing. Apply hoa-tracker/schema_email_review_audit.sql')
    }
    throw new Error(error.message)
  }
}

async function createFromEmail(
  admin: ReturnType<typeof createSupabaseAdmin>,
  email: {
    id: string
    subject: string | null
    body_text: string | null
    from_name: string | null
    from_email: string | null
    received_date: string | null
    gmail_message_id: string | null
    gmail_thread_id: string | null
    primary_parcel_code: string | null
  },
  item: NewItem,
  reason: string,
  reviewer: string,
  reviewedAt: string,
) {
  const title = (item.title || '').trim()
  const category = item.category || ''
  const priority = PRIORITIES.includes(item.priority || '') ? item.priority : 'normal'
  const parcel = (item.parcelCode || email.primary_parcel_code || '').trim()
  let propertyId: string | null = null
  if (parcel) {
    const { data, error } = await admin.from('properties').select('id').eq('parcel_code', parcel).maybeSingle()
    if (error) throw new Error(error.message)
    propertyId = (data?.id as string) ?? null
  }
  const description = (email.body_text || '').slice(0, 5000)
  const { data: doc, error: docError } = await admin.from('source_documents').insert({
    property_id: propertyId,
    doc_type: 'email',
    source_ref: email.gmail_message_id,
    subject: email.subject,
    body_text: description,
    from_name: email.from_name,
    from_email: email.from_email,
    received_date: email.received_date,
    gmail_thread_id: email.gmail_thread_id,
  }).select('id').single()
  if (docError) throw new Error(docError.message)

  const { data: work, error: workError } = await admin.from('work_items').insert({
    source_document_id: doc?.id ?? null,
    property_id: propertyId,
    title,
    description,
    category,
    status: 'manager',
    priority,
  }).select('id').single()
  if (workError || !work) throw new Error(workError?.message || 'work item insert returned no id')

  const { error: linkError } = await admin.from('issue_email_link').insert({
    work_item_id: work.id,
    email_message_id: email.id,
    role: 'origin',
    match_method: 'manual',
    match_confidence: 1,
  })
  if (linkError) throw new Error(linkError.message)

  const storedReason = reason || 'Work item created from review'
  await markEmail(admin, email.id, {
    disposition: 'new_request',
    disposition_reason: storedReason,
    needs_review: false,
    reviewed_by: reviewer,
    reviewed_at: reviewedAt,
  })
  return { workItemId: work.id as string, reason: storedReason }
}
