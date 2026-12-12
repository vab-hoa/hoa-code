-- Mail kiosk key fobs, one row per fob, linked to properties.
--
-- Loaded from the 2026-12-12 paper register (HOA Board Documents /
-- Member Lists / Mailbox Kiosk Data / Mail Kiosk Key Fobs).
-- Fob numbers are 10-digit text; leading zeros are significant.
-- The post-office master fob has no property.
--
-- Safe to re-run. Does not change existing tables.

CREATE TABLE IF NOT EXISTS public.property_key_fobs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  property_id UUID REFERENCES public.properties(id) ON DELETE CASCADE,
  fob_number TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('issued', 'replacement', 'master')),
  position SMALLINT,
  register_name TEXT,
  neighborhood TEXT,
  address_label TEXT,
  notes TEXT,
  source TEXT NOT NULL DEFAULT 'mail-kiosk-register-2026-12-12',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT property_key_fobs_fob_number_digits CHECK (fob_number ~ '^[0-9]{10}$'),
  CONSTRAINT property_key_fobs_fob_number_key UNIQUE (fob_number),
  CONSTRAINT property_key_fobs_shape CHECK (
    (kind = 'master' AND property_id IS NULL AND position IS NULL)
    OR (kind IN ('issued', 'replacement') AND property_id IS NOT NULL AND position IN (1, 2))
  )
);

COMMENT ON TABLE public.property_key_fobs IS
  'Mail kiosk key fobs. Issued and replacement fobs belong to a property. The post-office master fob has no property.';
COMMENT ON COLUMN public.property_key_fobs.fob_number IS
  'Exactly 10 digits, including leading zeros.';
COMMENT ON COLUMN public.property_key_fobs.register_name IS
  'Homeowner name as written on the paper register, which can differ from the current owner.';
COMMENT ON COLUMN public.property_key_fobs.address_label IS
  'Address as written on the register, NNNNN/UUU.';

CREATE UNIQUE INDEX IF NOT EXISTS property_key_fobs_slot_idx
  ON public.property_key_fobs (property_id, kind, position)
  WHERE property_id IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS property_key_fobs_one_master_idx
  ON public.property_key_fobs (kind)
  WHERE kind = 'master';

CREATE INDEX IF NOT EXISTS property_key_fobs_property_id_idx
  ON public.property_key_fobs (property_id);

ALTER TABLE public.property_key_fobs ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.property_key_fobs FROM PUBLIC, anon;
GRANT SELECT ON TABLE public.property_key_fobs TO authenticated;
GRANT ALL ON TABLE public.property_key_fobs TO service_role;

DROP POLICY IF EXISTS "board members read property_key_fobs" ON public.property_key_fobs;
CREATE POLICY "board members read property_key_fobs"
  ON public.property_key_fobs
  FOR SELECT TO authenticated
  USING (public.is_board_member());
