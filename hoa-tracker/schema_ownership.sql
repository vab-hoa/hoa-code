-- County deed history for each property, from the Broomfield assessor extract.
--
-- county_parcel and county_account are the assessor's identifiers.
-- county_owner_name is the assessor's current owner string, which can differ
-- from the last recorded buyer and from the Google Contacts directory.
-- ownership_transfers is the deed chain. kind 'land' is a developer-to-developer
-- conveyance copied onto the unit. 'sale' has a price. 'transfer' was recorded
-- with no price. Names are stored as the county wrote them.
--
-- Safe to re-run. Does not delete existing rows.

ALTER TABLE public.properties ADD COLUMN IF NOT EXISTS county_parcel TEXT;
ALTER TABLE public.properties ADD COLUMN IF NOT EXISTS county_account TEXT;
ALTER TABLE public.properties ADD COLUMN IF NOT EXISTS county_owner_name TEXT;

CREATE UNIQUE INDEX IF NOT EXISTS properties_county_parcel_key
  ON public.properties (county_parcel)
  WHERE county_parcel IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS properties_county_account_key
  ON public.properties (county_account)
  WHERE county_account IS NOT NULL;

COMMENT ON COLUMN public.properties.county_parcel IS
  'Broomfield County parcel number, for example 157320305115.';
COMMENT ON COLUMN public.properties.county_account IS
  'Broomfield County account number, for example R0132723.';
COMMENT ON COLUMN public.properties.county_owner_name IS
  'Current owner as printed by the county assessor.';

CREATE TABLE IF NOT EXISTS public.ownership_transfers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  property_id UUID NOT NULL REFERENCES public.properties(id) ON DELETE CASCADE,
  position INTEGER NOT NULL,
  grantor TEXT NOT NULL,
  grantee TEXT NOT NULL,
  sale_date DATE,
  sale_price NUMERIC,
  kind TEXT NOT NULL CHECK (kind IN ('land', 'sale', 'transfer')),
  source TEXT NOT NULL DEFAULT 'broomfield-eagleweb-2026-12-12',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT ownership_transfers_position_key UNIQUE (property_id, position),
  CONSTRAINT ownership_transfers_position_positive CHECK (position > 0)
);

COMMENT ON TABLE public.ownership_transfers IS
  'Recorded conveyances for a property, oldest position 1. County text is kept as written.';
COMMENT ON COLUMN public.ownership_transfers.sale_price IS
  'Recorded consideration. 0 means the deed had no price. Null means the price was not usable.';
COMMENT ON COLUMN public.ownership_transfers.kind IS
  'land: developer-to-developer. sale: a price was recorded. transfer: no price was recorded.';

CREATE INDEX IF NOT EXISTS ownership_transfers_property_id_idx
  ON public.ownership_transfers (property_id);

ALTER TABLE public.ownership_transfers ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.ownership_transfers FROM PUBLIC, anon;
GRANT SELECT ON TABLE public.ownership_transfers TO authenticated;
GRANT ALL ON TABLE public.ownership_transfers TO service_role;

DROP POLICY IF EXISTS "board members read ownership_transfers" ON public.ownership_transfers;
CREATE POLICY "board members read ownership_transfers"
  ON public.ownership_transfers
  FOR SELECT TO authenticated
  USING (public.is_board_member());
