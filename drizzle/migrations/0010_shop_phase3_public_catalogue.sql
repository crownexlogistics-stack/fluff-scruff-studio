ALTER TABLE public.shop_products ADD COLUMN show_on_website boolean NOT NULL DEFAULT false;

CREATE FUNCTION public.shop_public_catalogue()
RETURNS TABLE(short_name text, name text, shelf_price numeric, in_stock boolean, photo_path text)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT p.short_name, p.name, p.shelf_price, public.shop_stock_of(p.id) > 0, p.photo_path
  FROM public.shop_products p
  WHERE p.show_on_website AND NOT p.is_archived
  ORDER BY p.short_name, p.id;
$$;

REVOKE ALL ON FUNCTION public.shop_public_catalogue() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.shop_public_catalogue() TO service_role;