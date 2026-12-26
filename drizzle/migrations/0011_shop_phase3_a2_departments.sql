CREATE TABLE public.shop_departments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL CHECK (length(btrim(name)) BETWEEN 1 AND 40),
  sort_order integer NOT NULL DEFAULT 0,
  is_hidden boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX shop_departments_name_key ON public.shop_departments (lower(btrim(name)));

GRANT SELECT, INSERT, UPDATE ON public.shop_departments TO authenticated;
GRANT ALL ON public.shop_departments TO service_role;
ALTER TABLE public.shop_departments ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Shop staff read departments" ON public.shop_departments FOR SELECT TO authenticated
  USING ((SELECT public.shop_is_staff()) OR (SELECT public.shop_is_admin()));
CREATE POLICY "Shop admins add departments" ON public.shop_departments FOR INSERT TO authenticated
  WITH CHECK ((SELECT public.shop_is_admin()));
CREATE POLICY "Shop admins edit departments" ON public.shop_departments FOR UPDATE TO authenticated
  USING ((SELECT public.shop_is_admin())) WITH CHECK ((SELECT public.shop_is_admin()));

CREATE TRIGGER trg_shop_departments_updated_at BEFORE UPDATE ON public.shop_departments
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

INSERT INTO public.shop_departments (name, sort_order) VALUES
  ('Brushes and Combs', 1), ('Dematting', 2), ('Paw and Home', 3), ('Coat Care', 4);

ALTER TABLE public.shop_products
  ADD COLUMN department_id uuid REFERENCES public.shop_departments(id),
  ADD COLUMN description text CHECK (description IS NULL OR length(description) <= 600),
  ADD COLUMN keywords text CHECK (keywords IS NULL OR length(keywords) <= 300);
CREATE INDEX shop_products_department_id_idx ON public.shop_products (department_id);

CREATE FUNCTION public.shop_public_catalogue_v2()
RETURNS TABLE(short_name text, name text, description text, keywords text, department text, department_order integer, shelf_price numeric, in_stock boolean, photo_path text)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT p.short_name, p.name, p.description, p.keywords, d.name, d.sort_order,
         p.shelf_price, public.shop_stock_of(p.id) > 0, p.photo_path
  FROM public.shop_products p
  LEFT JOIN public.shop_departments d ON d.id = p.department_id AND NOT d.is_hidden
  WHERE p.show_on_website AND NOT p.is_archived
  ORDER BY p.short_name, p.id;
$$;

REVOKE ALL ON FUNCTION public.shop_public_catalogue_v2() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.shop_public_catalogue_v2() TO service_role;