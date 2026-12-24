-- Audit columns for a board member resolving a needs_review email.
-- Applied in Supabase on 2026-12-24.
-- The checked-in schema files are not the live DDL. Supabase is ahead of this
-- repo. This file records one change that was applied; it is not a full schema.

ALTER TABLE email_message
  ADD COLUMN IF NOT EXISTS reviewed_by text,
  ADD COLUMN IF NOT EXISTS reviewed_at timestamptz;

CREATE INDEX IF NOT EXISTS idx_email_message_needs_review
  ON email_message (needs_review) WHERE needs_review;
