-- Additive and empty on install. Apply in a reviewed transaction.
-- Private practice score. Awards have no key to a problem, so a withdrawn problem keeps its points.
CREATE TABLE public.practice_point_award (
  user_id text NOT NULL REFERENCES public."user"(id) ON DELETE CASCADE,
  problem_key text NOT NULL,
  version text NOT NULL,
  problem_rating integer NOT NULL CHECK (problem_rating BETWEEN 0 AND 4000),
  student_level integer CHECK (student_level BETWEEN 0 AND 4000),
  points integer NOT NULL CHECK (points BETWEEN 0 AND 400),
  wrong_answers integer NOT NULL CHECK (wrong_answers >= 0),
  hints_opened integer NOT NULL CHECK (hints_opened >= 0),
  solution_opened boolean NOT NULL,
  author_limited boolean NOT NULL DEFAULT false,
  local_day date NOT NULL,
  awarded_at timestamptz(3) NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (user_id, problem_key),
  CONSTRAINT practice_point_award_key_check CHECK (
    length(problem_key) <= 128 AND (
      (problem_key ~ '^arena:arena-[a-z0-9]+(-[a-z0-9]+)*$' AND version ~ '^[a-f0-9]{64}$')
      OR (problem_key ~ '^authored:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
        AND version ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$')
    )
  )
);
CREATE INDEX practice_point_award_time_idx ON public.practice_point_award (user_id, awarded_at);

CREATE TABLE public.practice_point_day (
  user_id text NOT NULL REFERENCES public."user"(id) ON DELETE CASCADE,
  local_day date NOT NULL,
  parts_solved integer NOT NULL CHECK (parts_solved >= 0),
  points integer NOT NULL CHECK (points >= 0),
  daily_goal integer NOT NULL CHECK (daily_goal IN (30, 60, 120)),
  PRIMARY KEY (user_id, local_day)
);

-- Scope is one answer part, or '*' for the whole worked solution.
CREATE TABLE public.practice_point_assist (
  user_id text NOT NULL REFERENCES public."user"(id) ON DELETE CASCADE,
  problem_key text NOT NULL,
  scope text NOT NULL,
  hints_opened integer NOT NULL DEFAULT 0 CHECK (hints_opened BETWEEN 0 AND 100),
  solution_opened_at timestamptz(3),
  PRIMARY KEY (user_id, problem_key, scope),
  CONSTRAINT practice_point_assist_key_check CHECK (
    length(problem_key) <= 128 AND (
      problem_key ~ '^arena:arena-[a-z0-9]+(-[a-z0-9]+)*$'
      OR problem_key ~ '^authored:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    )
  ),
  CONSTRAINT practice_point_assist_scope_check CHECK (
    length(scope) <= 100 AND (
      (scope = '*' AND hints_opened = 0 AND solution_opened_at IS NOT NULL)
      OR (scope ~ '^[a-z0-9]+([.-][a-z0-9]+)*$' AND (hints_opened > 0 OR solution_opened_at IS NOT NULL))
    )
  )
);

-- A new goal starts on goal_from. Before that day previous_goal still applies.
CREATE TABLE public.practice_point_settings (
  user_id text PRIMARY KEY REFERENCES public."user"(id) ON DELETE CASCADE,
  time_zone text NOT NULL DEFAULT 'UTC' CHECK (length(time_zone) <= 64 AND time_zone ~ '^[A-Za-z0-9_+-]+(/[A-Za-z0-9_+-]+)*$'),
  zone_changed_at timestamptz(3),
  daily_goal integer NOT NULL DEFAULT 30 CHECK (daily_goal IN (30, 60, 120)),
  previous_goal integer NOT NULL DEFAULT 30 CHECK (previous_goal IN (30, 60, 120)),
  goal_from date
);

CREATE TABLE public.practice_point_rate (
  user_id text PRIMARY KEY REFERENCES public."user"(id) ON DELETE CASCADE,
  window_start timestamptz NOT NULL,
  requests integer NOT NULL CHECK (requests BETWEEN 1 AND 61)
);

REVOKE ALL ON public.practice_point_award, public.practice_point_day, public.practice_point_assist,
  public.practice_point_settings, public.practice_point_rate FROM PUBLIC;
