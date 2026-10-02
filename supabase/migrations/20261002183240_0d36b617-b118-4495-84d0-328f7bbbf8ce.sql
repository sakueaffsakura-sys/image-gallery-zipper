CREATE TABLE public.font_library (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  normalized_name text NOT NULL UNIQUE,
  source text NOT NULL DEFAULT 'google' CHECK (source IN ('google', 'upload')),
  mime_type text NOT NULL DEFAULT 'font/woff2',
  font_data text NOT NULL,
  stylesheet_url text,
  detected_font text,
  usage_count integer NOT NULL DEFAULT 1 CHECK (usage_count >= 0),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT ALL ON public.font_library TO service_role;
ALTER TABLE public.font_library ENABLE ROW LEVEL SECURITY;
CREATE OR REPLACE FUNCTION public.update_font_library_updated_at()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;
CREATE TRIGGER update_font_library_updated_at
BEFORE UPDATE ON public.font_library
FOR EACH ROW EXECUTE FUNCTION public.update_font_library_updated_at();