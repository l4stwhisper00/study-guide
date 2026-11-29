ALTER TABLE public.study_profiles
  ADD COLUMN IF NOT EXISTS admissions_data jsonb NOT NULL DEFAULT '{}'::jsonb;

ALTER TABLE public.study_profiles
  DROP CONSTRAINT IF EXISTS study_profiles_admissions_data_object_size_check;

ALTER TABLE public.study_profiles
  ADD CONSTRAINT study_profiles_admissions_data_object_size_check
  CHECK (jsonb_typeof(admissions_data) = 'object' AND pg_column_size(admissions_data) <= 131072);
