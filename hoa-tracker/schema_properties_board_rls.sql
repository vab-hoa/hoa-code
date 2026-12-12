-- Signed-in board members could not read properties. The only policy was
-- FOR SELECT TO anon, so a board session (role authenticated) got zero rows.
-- The property page then reported "Property not found".
--
-- The anon policy is left in place. This adds the same board check used by
-- people, work items, and the other tracker tables.
--
-- Safe to re-run.

GRANT SELECT ON TABLE public.properties TO authenticated;

DROP POLICY IF EXISTS "board members read properties" ON public.properties;
CREATE POLICY "board members read properties"
  ON public.properties
  FOR SELECT TO authenticated
  USING (public.is_board_member());
