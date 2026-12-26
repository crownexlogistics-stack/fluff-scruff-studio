CREATE TABLE public.shop_search_log (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  searched_at timestamptz NOT NULL DEFAULT now(),
  query text NOT NULL CHECK (length(query) BETWEEN 2 AND 60),
  query_clean text NOT NULL CHECK (length(query_clean) BETWEEN 2 AND 60),
  match_count integer NOT NULL DEFAULT 0 CHECK (match_count >= 0),
  in_stock_match_count integer NOT NULL DEFAULT 0 CHECK (in_stock_match_count >= 0),
  department text CHECK (department IS NULL OR length(department) <= 80),
  opened_product boolean NOT NULL DEFAULT false
);
CREATE INDEX shop_search_log_searched_at_idx ON public.shop_search_log (searched_at);
GRANT ALL ON public.shop_search_log TO service_role;
ALTER TABLE public.shop_search_log ENABLE ROW LEVEL SECURITY;
COMMENT ON TABLE public.shop_search_log IS 'Anonymous public shop searches. No personal data. Written only by the shop-search-log function; read only through shop_search_report.';

CREATE FUNCTION public.shop_search_report(_from date, _to date)
RETURNS TABLE(kind text, label text, searches bigint, opened bigint)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT public.shop_is_admin() THEN
    RAISE EXCEPTION 'Not allowed' USING ERRCODE = '42501';
  END IF;
  IF _from IS NULL OR _to IS NULL OR _to < _from OR _to - _from > 800 THEN
    RAISE EXCEPTION 'Invalid dates';
  END IF;
  RETURN QUERY
  WITH r AS (
    SELECT l.query_clean AS q, l.match_count AS m, l.in_stock_match_count AS s, l.opened_product AS o,
           (l.searched_at AT TIME ZONE 'Europe/London')::date AS d
    FROM public.shop_search_log l
    WHERE l.searched_at >= (_from::timestamp AT TIME ZONE 'Europe/London')
      AND l.searched_at < ((_to + 1)::timestamp AT TIME ZONE 'Europe/London')
  )
  (SELECT 'total'::text, 'all'::text, count(*), count(*) FILTER (WHERE r.o) FROM r)
  UNION ALL
  (SELECT 'zero_total'::text, 'all'::text, count(*), 0::bigint FROM r WHERE r.m = 0)
  UNION ALL
  (SELECT 'day'::text, r.d::text, count(*), count(*) FILTER (WHERE r.o) FROM r GROUP BY r.d)
  UNION ALL
  (SELECT 'top'::text, r.q, count(*), count(*) FILTER (WHERE r.o) FROM r GROUP BY r.q ORDER BY count(*) DESC, r.q LIMIT 25)
  UNION ALL
  (SELECT 'zero'::text, r.q, count(*), 0::bigint FROM r WHERE r.m = 0 GROUP BY r.q ORDER BY count(*) DESC, r.q LIMIT 25)
  UNION ALL
  (SELECT 'out_of_stock'::text, r.q, count(*), count(*) FILTER (WHERE r.o) FROM r WHERE r.m > 0 AND r.s = 0 GROUP BY r.q ORDER BY count(*) DESC, r.q LIMIT 25);
END $$;
REVOKE EXECUTE ON FUNCTION public.shop_search_report(date, date) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.shop_search_report(date, date) TO authenticated, service_role;