import { NextRequest, NextResponse } from 'next/server'
import { requireBoard } from '@/lib/require-board'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

function withoutViolations<T extends { category?: string | null }>(rows: T[] | null): T[] {
  return (rows || []).filter(row => row.category !== 'violation')
}

function withoutViolationLinks<T extends { work_items?: { category?: string | null } | null }>(rows: T[] | null): T[] {
  return (rows || []).filter(row => row.work_items?.category !== 'violation')
}

async function isViolation(
  supabase: { from: (table: string) => any },
  id: string
): Promise<boolean> {
  const { data } = await supabase.from('work_items').select('category').eq('id', id).maybeSingle()
  return data?.category === 'violation'
}

export async function GET(request: NextRequest) {
  const access = await requireBoard()
  if (!access.ok) return access.response
  const supabase = access.supabase
  const params = request.nextUrl.searchParams
  const q = params.get('q')

  try {
    if (q === 'summary') {
      const { data, error } = await supabase.from('v_dashboard_summary').select('*').single()
      if (error) return NextResponse.json({ error: error.message }, { status: 500 })
      return NextResponse.json(data)
    }
    if (q === 'aging') {
      const { data, error } = await supabase.from('v_aging_work_items').select('*').order('days_open', { ascending: false })
      if (error) return NextResponse.json({ error: error.message }, { status: 500 })
      return NextResponse.json(withoutViolations(data))
    }
    if (q === 'open') {
      const { data, error } = await supabase.from('v_open_work_items').select('*').order('priority', { ascending: false })
      if (error) return NextResponse.json({ error: error.message }, { status: 500 })
      return NextResponse.json(withoutViolations(data))
    }
    if (q === 'recent-correspondence') {
      const limit = Number(params.get('limit') || 10)
      const { data, error } = await supabase
        .from('correspondence_entries')
        .select('*, work_items (title, category, status)')
        .order('entry_date', { ascending: false })
        .limit(Math.max(limit, 40))
      if (error) return NextResponse.json({ error: error.message }, { status: 500 })
      return NextResponse.json(withoutViolationLinks(data).slice(0, limit))
    }
    if (q === 'work-item') {
      const { data, error } = await supabase.from('work_items').select('*, properties(*)').eq('id', params.get('id') || '').single()
      if (error || data?.category === 'violation') return NextResponse.json({ error: 'Not found' }, { status: 404 })
      return NextResponse.json(data)
    }
    if (q === 'correspondence') {
      if (await isViolation(supabase, params.get('id') || '')) return NextResponse.json([])
      const { data, error } = await supabase
        .from('correspondence_entries')
        .select('*')
        .eq('work_item_id', params.get('id') || '')
        .order('entry_date', { ascending: true })
      if (error) return NextResponse.json({ error: error.message }, { status: 500 })
      return NextResponse.json(data || [])
    }
    if (q === 'status-history') {
      if (await isViolation(supabase, params.get('id') || '')) return NextResponse.json([])
      const { data, error } = await supabase
        .from('correspondence_entries')
        .select('*')
        .eq('work_item_id', params.get('id') || '')
        .not('old_status', 'is', null)
        .order('entry_date', { ascending: true })
      if (error) return NextResponse.json({ error: error.message }, { status: 500 })
      return NextResponse.json(data || [])
    }
    if (q === 'emails') {
      if (await isViolation(supabase, params.get('id') || '')) return NextResponse.json([])
      const { data, error } = await supabase
        .from('issue_email_link')
        .select('*, email_message(*)')
        .eq('work_item_id', params.get('id') || '')
        .order('email_message(received_date)', { ascending: true })
      if (error) return NextResponse.json({ error: error.message }, { status: 500 })
      return NextResponse.json(data || [])
    }
    if (q === 'documents') {
      if (await isViolation(supabase, params.get('id') || '')) return NextResponse.json([])
      const { data, error } = await supabase
        .from('work_item_documents')
        .select('*')
        .eq('work_item_id', params.get('id') || '')
        .order('uploaded_at', { ascending: false })
      if (error) return NextResponse.json({ error: error.message }, { status: 500 })
      return NextResponse.json(data || [])
    }
    if (q === 'notes') {
      if (await isViolation(supabase, params.get('id') || '')) return NextResponse.json([])
      const { data, error } = await supabase
        .from('work_item_notes')
        .select('*')
        .eq('work_item_id', params.get('id') || '')
        .order('note_date', { ascending: true })
      if (error) return NextResponse.json({ error: error.message }, { status: 500 })
      return NextResponse.json(data || [])
    }
    if (q === 'property-work-items') {
      const { data, error } = await supabase
        .from('work_items')
        .select('*')
        .eq('property_id', params.get('id') || '')
        .is('excluded_at', null)
        .neq('category', 'violation')
        .order('created_date', { ascending: false })
      if (error) return NextResponse.json({ error: error.message }, { status: 500 })
      return NextResponse.json(data || [])
    }
    if (q === 'source-documents') {
      const { data, error } = await supabase
        .from('source_documents')
        .select('*')
        .eq('property_id', params.get('id') || '')
        .order('received_date', { ascending: false })
      if (error) return NextResponse.json({ error: error.message }, { status: 500 })
      return NextResponse.json(data || [])
    }
    if (q === 'inbox') {
      let query = supabase.from('email_message').select('*').order('received_date', { ascending: false })
      const classification = params.get('classification')
      if (classification) query = query.eq('classification', classification)
      if (params.get('isNoise') === 'true') query = query.eq('is_noise', true)
      if (params.get('isNoise') === 'false') query = query.eq('is_noise', false)
      if (params.get('needsReview') === 'true') query = query.eq('needs_review', true)
      if (params.get('needsReview') === 'false') query = query.eq('needs_review', false)
      // "Not a work item" and "System" are filed mail, not the inbox.
      query = query.or('disposition.is.null,disposition.not.in.(unrelated,system)')
      const limit = Number(params.get('limit') || 50)
      const offset = Number(params.get('offset') || 0)
      const { data, error } = await query.range(offset, offset + limit - 1)
      if (error) return NextResponse.json({ error: error.message }, { status: 500 })
      return NextResponse.json(data || [])
    }
    if (q === 'email-by-gmail-id') {
      const { data, error } = await supabase.from('email_message').select('*').eq('gmail_message_id', params.get('id') || '').single()
      if (error) return NextResponse.json({ error: error.message }, { status: 404 })
      return NextResponse.json(data)
    }
    if (q === 'email-links') {
      const { data, error } = await supabase
        .from('issue_email_link')
        .select('*, work_items(title, category, status)')
        .eq('email_message_id', params.get('id') || '')
      if (error) return NextResponse.json({ error: error.message }, { status: 500 })
      return NextResponse.json(withoutViolationLinks(data))
    }
    if (q === 'thread') {
      const { data, error } = await supabase
        .from('email_message')
        .select('*')
        .eq('gmail_thread_id', params.get('id') || '')
        .order('received_date', { ascending: true })
      if (error) return NextResponse.json({ error: error.message }, { status: 500 })
      return NextResponse.json(data || [])
    }
    if (q === 'property') {
      const { data, error } = await supabase.from('properties').select('*').eq('id', params.get('id') || '').single()
      if (error) return NextResponse.json({ error: error.message }, { status: 404 })
      return NextResponse.json(data)
    }
    if (q === 'property-ownership') {
      const { data, error } = await supabase
        .from('ownership_transfers')
        .select('position, grantor, grantee, sale_date, sale_price, kind')
        .eq('property_id', params.get('id') || '')
        .order('position', { ascending: false })
      if (error) return NextResponse.json({ error: error.message }, { status: 500 })
      return NextResponse.json(data || [])
    }
    if (q === 'property-key-fobs') {
      const { data, error } = await supabase
        .from('property_key_fobs')
        .select('fob_number, kind, position, notes, register_name')
        .eq('property_id', params.get('id') || '')
        .order('kind', { ascending: true })
        .order('position', { ascending: true })
      if (error) return NextResponse.json({ error: error.message }, { status: 500 })
      return NextResponse.json(data || [])
    }
    if (q === 'property-by-parcel') {
      const { data, error } = await supabase.from('properties').select('*').eq('parcel_code', params.get('id') || '').single()
      if (error) return NextResponse.json({ error: error.message }, { status: 404 })
      return NextResponse.json(data)
    }
    if (q === 'properties') {
      const { data, error } = await supabase.from('properties').select('*').order('address', { ascending: true })
      if (error) return NextResponse.json({ error: error.message }, { status: 500 })
      return NextResponse.json(data || [])
    }
    if (q === 'needs-review-count') {
      const { count, error } = await supabase
        .from('email_message')
        .select('id', { count: 'exact', head: true })
        .eq('needs_review', true)
      if (error) return NextResponse.json({ error: error.message }, { status: 500 })
      return NextResponse.json({ count: count || 0 })
    }
    if (q === 'open-work-items') {
      let query = supabase
        .from('work_items')
        .select('id, title, category, status, property_id, properties(address, parcel_code)')
        .neq('category', 'violation')
        .not('status', 'in', '("closed","completed","cancelled")')
        .order('status_changed_at', { ascending: false })
        .limit(20)
      const search = (params.get('search') || '').replace(/[%_,]/g, '').trim()
      if (search) query = query.ilike('title', `%${search}%`)
      const { data, error } = await query
      if (error) return NextResponse.json({ error: error.message }, { status: 500 })
      return NextResponse.json(data || [])
    }
    if (q === 'email-stats') {
      const { data, error } = await supabase.from('v_email_processing_stats').select('*').order('message_count', { ascending: false })
      if (error) return NextResponse.json({ error: error.message }, { status: 500 })
      return NextResponse.json(data || [])
    }
    return NextResponse.json({ error: 'Unknown query' }, { status: 400 })
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Internal server error'
    return NextResponse.json({ error: message }, { status: 500 })
  }
}
