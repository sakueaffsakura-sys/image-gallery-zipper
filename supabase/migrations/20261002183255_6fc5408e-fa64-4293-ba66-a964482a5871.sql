CREATE POLICY "Internal service manages font library"
ON public.font_library
FOR ALL
TO service_role
USING (true)
WITH CHECK (true);