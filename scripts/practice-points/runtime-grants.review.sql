-- Proposal only. Requires separate approval of the exact target, LOGIN and migration.
-- No DELETE anywhere, and no UPDATE on awards, so the runtime cannot change or remove an award.
GRANT SELECT, INSERT ON public.practice_point_award, public.practice_point_day, public.practice_point_assist,
  public.practice_point_settings, public.practice_point_rate TO :"runtime_role";
GRANT UPDATE (parts_solved, points) ON public.practice_point_day TO :"runtime_role";
GRANT UPDATE (hints_opened, solution_opened_at) ON public.practice_point_assist TO :"runtime_role";
GRANT UPDATE (time_zone, zone_changed_at, daily_goal, previous_goal, goal_from)
  ON public.practice_point_settings TO :"runtime_role";
GRANT UPDATE (window_start, requests) ON public.practice_point_rate TO :"runtime_role";
