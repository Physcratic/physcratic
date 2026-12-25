-- Disable the feature before rollback. Run this only in a single transaction.
LOCK TABLE public.practice_point_award, public.practice_point_day, public.practice_point_assist,
  public.practice_point_settings, public.practice_point_rate IN ACCESS EXCLUSIVE MODE;
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM public.practice_point_award)
    OR EXISTS (SELECT 1 FROM public.practice_point_day)
    OR EXISTS (SELECT 1 FROM public.practice_point_assist)
    OR EXISTS (SELECT 1 FROM public.practice_point_settings) THEN
    RAISE EXCEPTION 'Preserve practice point records and disable the feature';
  END IF;
END
$$;
DROP TABLE public.practice_point_rate, public.practice_point_settings, public.practice_point_assist,
  public.practice_point_day, public.practice_point_award;
