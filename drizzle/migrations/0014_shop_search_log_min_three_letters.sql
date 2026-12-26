ALTER TABLE public.shop_search_log DROP CONSTRAINT IF EXISTS shop_search_log_query_check;
ALTER TABLE public.shop_search_log DROP CONSTRAINT IF EXISTS shop_search_log_query_clean_check;
ALTER TABLE public.shop_search_log ADD CONSTRAINT shop_search_log_query_check CHECK (length(query) BETWEEN 3 AND 60);
ALTER TABLE public.shop_search_log ADD CONSTRAINT shop_search_log_query_clean_check CHECK (length(query_clean) BETWEEN 3 AND 60);