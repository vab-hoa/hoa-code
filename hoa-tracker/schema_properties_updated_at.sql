-- properties.updated_at was being maintained by update_updated_at(), which
-- assigns NEW.updated_date. work_items has updated_date and still uses that
-- function. properties only has updated_at, so every update of a property
-- failed. This trigger writes the column properties actually has.
--
-- Safe to re-run.

CREATE OR REPLACE FUNCTION public.touch_updated_at()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS properties_updated_at ON public.properties;
CREATE TRIGGER properties_updated_at
  BEFORE UPDATE ON public.properties
  FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();
