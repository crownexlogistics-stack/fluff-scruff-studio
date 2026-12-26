-- Role helpers (reuse the existing has_role unchanged)
CREATE FUNCTION public.shop_is_admin() RETURNS boolean LANGUAGE sql STABLE SET search_path = public AS $$
  SELECT public.has_role(auth.uid(),'manager') OR public.has_role(auth.uid(),'director')
$$;
CREATE FUNCTION public.shop_is_staff() RETURNS boolean LANGUAGE sql STABLE SET search_path = public AS $$
  SELECT public.has_role(auth.uid(),'groomer') OR public.has_role(auth.uid(),'manager') OR public.has_role(auth.uid(),'director')
$$;
REVOKE EXECUTE ON FUNCTION public.shop_is_admin(), public.shop_is_staff() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.shop_is_admin(), public.shop_is_staff() TO authenticated, service_role;

-- Products (no cost here)
CREATE TABLE public.shop_products (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL CHECK (length(btrim(name)) BETWEEN 1 AND 120),
  short_name text NOT NULL CHECK (length(btrim(short_name)) BETWEEN 1 AND 40),
  shelf_price numeric(10,2) NOT NULL CHECK (shelf_price >= 0),
  low_stock_threshold integer NOT NULL DEFAULT 2 CHECK (low_stock_threshold >= 0),
  photo_path text,
  is_archived boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, UPDATE ON public.shop_products TO authenticated;
GRANT ALL ON public.shop_products TO service_role;
ALTER TABLE public.shop_products ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Shop staff read products" ON public.shop_products FOR SELECT TO authenticated
  USING ((SELECT public.shop_is_admin()) OR ((SELECT public.shop_is_staff()) AND NOT is_archived));
CREATE POLICY "Shop admins edit products" ON public.shop_products FOR UPDATE TO authenticated
  USING ((SELECT public.shop_is_admin())) WITH CHECK ((SELECT public.shop_is_admin()));
CREATE TRIGGER trg_shop_products_updated_at BEFORE UPDATE ON public.shop_products
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

-- Cost price: separate table, admins only
CREATE TABLE public.shop_product_costs (
  product_id uuid PRIMARY KEY REFERENCES public.shop_products(id) ON DELETE CASCADE,
  cost_price numeric(10,2) NOT NULL CHECK (cost_price >= 0),
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT ON public.shop_product_costs TO authenticated;
GRANT ALL ON public.shop_product_costs TO service_role;
ALTER TABLE public.shop_product_costs ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Shop admins read costs" ON public.shop_product_costs FOR SELECT TO authenticated
  USING ((SELECT public.shop_is_admin()));

-- Restocks (deliveries)
CREATE TABLE public.shop_restocks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  product_id uuid NOT NULL REFERENCES public.shop_products(id),
  quantity integer NOT NULL CHECK (quantity > 0),
  restock_date date NOT NULL DEFAULT CURRENT_DATE,
  note text CHECK (note IS NULL OR length(note) <= 300),
  created_by uuid,
  created_by_name text NOT NULL DEFAULT 'Admin',
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX shop_restocks_product_idx ON public.shop_restocks (product_id);
GRANT SELECT ON public.shop_restocks TO authenticated;
GRANT ALL ON public.shop_restocks TO service_role;
ALTER TABLE public.shop_restocks ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Shop admins read restocks" ON public.shop_restocks FOR SELECT TO authenticated
  USING ((SELECT public.shop_is_admin()));

-- Stock adjustments (up or down, with a reason)
CREATE TABLE public.shop_stock_adjustments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  product_id uuid NOT NULL REFERENCES public.shop_products(id),
  quantity_change integer NOT NULL CHECK (quantity_change <> 0),
  reason text NOT NULL CHECK (reason IN ('breakage','damaged','stocktake','other')),
  note text CHECK (note IS NULL OR length(note) <= 300),
  created_by uuid,
  created_by_name text NOT NULL DEFAULT 'Admin',
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX shop_stock_adjustments_product_idx ON public.shop_stock_adjustments (product_id);
GRANT SELECT ON public.shop_stock_adjustments TO authenticated;
GRANT ALL ON public.shop_stock_adjustments TO service_role;
ALTER TABLE public.shop_stock_adjustments ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Shop admins read adjustments" ON public.shop_stock_adjustments FOR SELECT TO authenticated
  USING ((SELECT public.shop_is_admin()));

-- Sales
CREATE TABLE public.shop_sales (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  product_id uuid NOT NULL REFERENCES public.shop_products(id),
  quantity integer NOT NULL CHECK (quantity >= 0),
  original_quantity integer NOT NULL CHECK (original_quantity > 0),
  unit_price numeric(10,2) NOT NULL,
  unit_cost numeric(10,2) NOT NULL DEFAULT 0,
  sold_by_staff_id uuid REFERENCES public.staff(id) ON DELETE SET NULL,
  sold_by_name text NOT NULL,
  recorded_by uuid,
  sold_at timestamptz NOT NULL DEFAULT now(),
  voided_at timestamptz,
  corrected_by uuid,
  corrected_by_name text,
  corrected_at timestamptz,
  correction_note text CHECK (correction_note IS NULL OR length(correction_note) <= 300)
);
CREATE INDEX shop_sales_product_idx ON public.shop_sales (product_id);
CREATE INDEX shop_sales_staff_idx ON public.shop_sales (sold_by_staff_id, sold_at DESC);
CREATE INDEX shop_sales_sold_at_idx ON public.shop_sales (sold_at DESC);
GRANT SELECT ON public.shop_sales TO authenticated;
GRANT ALL ON public.shop_sales TO service_role;
ALTER TABLE public.shop_sales ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Shop admins read sales" ON public.shop_sales FOR SELECT TO authenticated
  USING ((SELECT public.shop_is_admin()));

-- Internal helpers (not callable from the browser)
CREATE FUNCTION public.shop_stock_of(_product uuid) RETURNS integer LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT (COALESCE((SELECT sum(quantity) FROM public.shop_restocks WHERE product_id = _product),0)
        + COALESCE((SELECT sum(quantity_change) FROM public.shop_stock_adjustments WHERE product_id = _product),0)
        - COALESCE((SELECT sum(quantity) FROM public.shop_sales WHERE product_id = _product AND voided_at IS NULL),0))::integer
$$;
CREATE FUNCTION public.shop_actor_name() RETURNS text LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT COALESCE(
    (SELECT NULLIF(btrim(s.name),'') FROM public.staff s WHERE s.auth_user_id = auth.uid() LIMIT 1),
    (SELECT NULLIF(btrim(p.full_name),'') FROM public.profiles p WHERE p.id = auth.uid()),
    'Admin')
$$;
REVOKE EXECUTE ON FUNCTION public.shop_stock_of(uuid), public.shop_actor_name() FROM PUBLIC, anon, authenticated;

-- Stock for every product (staff)
CREATE FUNCTION public.shop_stock_levels() RETURNS TABLE(product_id uuid, stock integer)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF auth.uid() IS NULL OR NOT public.shop_is_staff() THEN RAISE EXCEPTION 'Staff access required'; END IF;
  RETURN QUERY SELECT p.id, public.shop_stock_of(p.id) FROM public.shop_products p
    WHERE public.shop_is_admin() OR NOT p.is_archived;
END $$;

-- Storefront list (staff, no cost)
CREATE FUNCTION public.shop_storefront() RETURNS TABLE(id uuid, name text, short_name text, shelf_price numeric, photo_path text, stock integer)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF auth.uid() IS NULL OR NOT public.shop_is_staff() THEN RAISE EXCEPTION 'Staff access required'; END IF;
  RETURN QUERY SELECT p.id, p.name, p.short_name, p.shelf_price, p.photo_path, public.shop_stock_of(p.id)
    FROM public.shop_products p WHERE NOT p.is_archived ORDER BY lower(p.short_name), p.id;
END $$;

-- Create or edit a product with its cost (admins)
CREATE FUNCTION public.shop_save_product(_id uuid, _name text, _short_name text, _shelf_price numeric, _cost_price numeric, _low_stock_threshold integer, _opening_stock integer DEFAULT 0)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE pid uuid := _id;
BEGIN
  IF auth.uid() IS NULL OR NOT public.shop_is_admin() THEN RAISE EXCEPTION 'Only managers and directors can edit shop products'; END IF;
  IF COALESCE(btrim(_name),'') = '' OR COALESCE(btrim(_short_name),'') = '' THEN RAISE EXCEPTION 'Name and short name are required'; END IF;
  IF _shelf_price IS NULL OR _shelf_price < 0 OR _cost_price IS NULL OR _cost_price < 0 THEN RAISE EXCEPTION 'Enter a valid price and cost'; END IF;
  IF COALESCE(_low_stock_threshold,0) < 0 OR COALESCE(_opening_stock,0) < 0 THEN RAISE EXCEPTION 'Stock numbers cannot be negative'; END IF;
  IF pid IS NULL THEN
    INSERT INTO public.shop_products(name, short_name, shelf_price, low_stock_threshold)
    VALUES (btrim(_name), btrim(_short_name), round(_shelf_price,2), COALESCE(_low_stock_threshold,2)) RETURNING id INTO pid;
    IF COALESCE(_opening_stock,0) > 0 THEN
      INSERT INTO public.shop_restocks(product_id, quantity, note, created_by, created_by_name)
      VALUES (pid, _opening_stock, 'Opening stock', auth.uid(), public.shop_actor_name());
    END IF;
  ELSE
    UPDATE public.shop_products SET name = btrim(_name), short_name = btrim(_short_name),
      shelf_price = round(_shelf_price,2), low_stock_threshold = COALESCE(_low_stock_threshold,2) WHERE id = pid;
    IF NOT FOUND THEN RAISE EXCEPTION 'Product not found'; END IF;
  END IF;
  INSERT INTO public.shop_product_costs(product_id, cost_price) VALUES (pid, round(_cost_price,2))
  ON CONFLICT (product_id) DO UPDATE SET cost_price = EXCLUDED.cost_price, updated_at = now();
  RETURN pid;
END $$;

-- Delivery arrived (admins)
CREATE FUNCTION public.shop_add_stock(_product uuid, _quantity integer, _date date DEFAULT CURRENT_DATE, _note text DEFAULT NULL)
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF auth.uid() IS NULL OR NOT public.shop_is_admin() THEN RAISE EXCEPTION 'Only managers and directors can add stock'; END IF;
  IF _quantity IS NULL OR _quantity < 1 OR _quantity > 100000 THEN RAISE EXCEPTION 'Enter a quantity of 1 or more'; END IF;
  PERFORM 1 FROM public.shop_products WHERE id = _product FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Product not found'; END IF;
  INSERT INTO public.shop_restocks(product_id, quantity, restock_date, note, created_by, created_by_name)
  VALUES (_product, _quantity, COALESCE(_date, CURRENT_DATE), NULLIF(btrim(_note),''), auth.uid(), public.shop_actor_name());
  RETURN public.shop_stock_of(_product);
END $$;

-- Adjust stock up or down with a reason (admins)
CREATE FUNCTION public.shop_adjust_stock(_product uuid, _change integer, _reason text, _note text DEFAULT NULL)
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE cur integer;
BEGIN
  IF auth.uid() IS NULL OR NOT public.shop_is_admin() THEN RAISE EXCEPTION 'Only managers and directors can adjust stock'; END IF;
  IF _change IS NULL OR _change = 0 OR abs(_change) > 100000 THEN RAISE EXCEPTION 'Enter how many to add or remove'; END IF;
  IF _reason IS NULL OR _reason NOT IN ('breakage','damaged','stocktake','other') THEN RAISE EXCEPTION 'Please choose a reason'; END IF;
  IF _reason = 'other' AND COALESCE(btrim(_note),'') = '' THEN RAISE EXCEPTION 'Please describe the reason'; END IF;
  PERFORM 1 FROM public.shop_products WHERE id = _product FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Product not found'; END IF;
  cur := public.shop_stock_of(_product);
  IF cur + _change < 0 THEN RAISE EXCEPTION 'Only % in stock, so you cannot remove %', cur, abs(_change); END IF;
  INSERT INTO public.shop_stock_adjustments(product_id, quantity_change, reason, note, created_by, created_by_name)
  VALUES (_product, _change, _reason, NULLIF(btrim(_note),''), auth.uid(), public.shop_actor_name());
  RETURN cur + _change;
END $$;

-- Record a sale (staff). Price, cost, seller and time are set here, never by the browser.
CREATE FUNCTION public.shop_record_sale(_product uuid, _quantity integer DEFAULT 1, _sold_by uuid DEFAULT NULL)
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE p public.shop_products; cur integer; seller uuid; seller_name text; cost numeric;
BEGIN
  IF auth.uid() IS NULL OR NOT public.shop_is_staff() THEN RAISE EXCEPTION 'Staff access required'; END IF;
  IF public.shop_is_admin() THEN
    seller := COALESCE(_sold_by, public.current_staff_id());
  ELSE
    seller := public.current_staff_id();
    IF seller IS NULL THEN RAISE EXCEPTION 'Your account is not linked to a staff record'; END IF;
    IF _sold_by IS NOT NULL AND _sold_by <> seller THEN RAISE EXCEPTION 'You can only record your own sales'; END IF;
  END IF;
  IF seller IS NOT NULL THEN
    SELECT NULLIF(btrim(s.name),'') INTO seller_name FROM public.staff s WHERE s.id = seller;
    IF NOT FOUND THEN RAISE EXCEPTION 'Staff member not found'; END IF;
  END IF;
  seller_name := COALESCE(seller_name, public.shop_actor_name());
  SELECT * INTO p FROM public.shop_products WHERE id = _product FOR UPDATE;
  IF NOT FOUND OR p.is_archived THEN RAISE EXCEPTION 'This product is not available'; END IF;
  IF _quantity IS NULL OR _quantity < 1 THEN RAISE EXCEPTION 'Enter a quantity of 1 or more'; END IF;
  cur := public.shop_stock_of(_product);
  IF _quantity > cur THEN RAISE EXCEPTION 'Only % left in stock', cur; END IF;
  SELECT COALESCE(c.cost_price,0) INTO cost FROM public.shop_product_costs c WHERE c.product_id = _product;
  INSERT INTO public.shop_sales(product_id, quantity, original_quantity, unit_price, unit_cost, sold_by_staff_id, sold_by_name, recorded_by)
  VALUES (_product, _quantity, _quantity, p.shelf_price, COALESCE(cost,0), seller, seller_name, auth.uid());
  RETURN cur - _quantity;
END $$;

-- Undo (0) or change the quantity of a sale, note required (admins)
CREATE FUNCTION public.shop_correct_sale(_sale uuid, _new_quantity integer, _note text)
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE s public.shop_sales; cur integer; counted integer;
BEGIN
  IF auth.uid() IS NULL OR NOT public.shop_is_admin() THEN RAISE EXCEPTION 'Only managers and directors can correct a sale'; END IF;
  IF COALESCE(btrim(_note),'') = '' THEN RAISE EXCEPTION 'Please add a note explaining the correction'; END IF;
  IF _new_quantity IS NULL OR _new_quantity < 0 THEN RAISE EXCEPTION 'Quantity cannot be negative'; END IF;
  SELECT product_id INTO s.product_id FROM public.shop_sales WHERE id = _sale;
  IF NOT FOUND THEN RAISE EXCEPTION 'Sale not found'; END IF;
  PERFORM 1 FROM public.shop_products WHERE id = s.product_id FOR UPDATE;
  SELECT * INTO s FROM public.shop_sales WHERE id = _sale FOR UPDATE;
  counted := CASE WHEN s.voided_at IS NULL THEN s.quantity ELSE 0 END;
  cur := public.shop_stock_of(s.product_id);
  IF _new_quantity = counted THEN RAISE EXCEPTION 'That is already the quantity on this sale'; END IF;
  IF _new_quantity - counted > cur THEN RAISE EXCEPTION 'Only % left in stock', cur; END IF;
  UPDATE public.shop_sales SET quantity = _new_quantity,
    voided_at = CASE WHEN _new_quantity = 0 THEN now() ELSE NULL END,
    corrected_by = auth.uid(), corrected_by_name = public.shop_actor_name(), corrected_at = now(), correction_note = btrim(_note)
  WHERE id = _sale;
  RETURN cur - (_new_quantity - counted);
END $$;

-- A staff member's own recent sales, without cost
CREATE FUNCTION public.shop_my_recent_sales() RETURNS TABLE(id uuid, product_id uuid, product_name text, quantity integer, unit_price numeric, sold_at timestamptz, voided_at timestamptz)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF auth.uid() IS NULL OR NOT public.shop_is_staff() THEN RAISE EXCEPTION 'Staff access required'; END IF;
  RETURN QUERY SELECT s.id, s.product_id, p.short_name, s.quantity, s.unit_price, s.sold_at, s.voided_at
    FROM public.shop_sales s JOIN public.shop_products p ON p.id = s.product_id
    WHERE s.sold_by_staff_id = public.current_staff_id() ORDER BY s.sold_at DESC, s.id LIMIT 30;
END $$;

-- Totals per product and per groomer for a date range (admins)
CREATE FUNCTION public.shop_sales_report(_from date, _to date) RETURNS TABLE(kind text, key text, label text, units bigint, revenue numeric, profit numeric)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF auth.uid() IS NULL OR NOT public.shop_is_admin() THEN RAISE EXCEPTION 'Only managers and directors can see shop reports'; END IF;
  RETURN QUERY
  WITH s AS (
    SELECT x.* FROM public.shop_sales x
    WHERE x.voided_at IS NULL AND x.quantity > 0
      AND (x.sold_at AT TIME ZONE 'Europe/London')::date BETWEEN _from AND _to
  )
  SELECT 'product'::text, p.id::text, p.name, sum(s.quantity)::bigint, sum(s.quantity * s.unit_price), sum(s.quantity * (s.unit_price - s.unit_cost))
    FROM s JOIN public.shop_products p ON p.id = s.product_id GROUP BY p.id, p.name
  UNION ALL
  SELECT 'groomer'::text, COALESCE(s.sold_by_staff_id::text, s.sold_by_name), max(s.sold_by_name), sum(s.quantity)::bigint, sum(s.quantity * s.unit_price), sum(s.quantity * (s.unit_price - s.unit_cost))
    FROM s GROUP BY COALESCE(s.sold_by_staff_id::text, s.sold_by_name);
END $$;

REVOKE EXECUTE ON FUNCTION public.shop_stock_levels(), public.shop_storefront(),
  public.shop_save_product(uuid,text,text,numeric,numeric,integer,integer),
  public.shop_add_stock(uuid,integer,date,text), public.shop_adjust_stock(uuid,integer,text,text),
  public.shop_record_sale(uuid,integer,uuid), public.shop_correct_sale(uuid,integer,text),
  public.shop_my_recent_sales(), public.shop_sales_report(date,date) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.shop_stock_levels(), public.shop_storefront(),
  public.shop_save_product(uuid,text,text,numeric,numeric,integer,integer),
  public.shop_add_stock(uuid,integer,date,text), public.shop_adjust_stock(uuid,integer,text,text),
  public.shop_record_sale(uuid,integer,uuid), public.shop_correct_sale(uuid,integer,text),
  public.shop_my_recent_sales(), public.shop_sales_report(date,date) TO authenticated, service_role;

-- Shop photos: only this storage area
CREATE POLICY "Shop staff view product photos" ON storage.objects FOR SELECT TO authenticated
  USING (bucket_id = 'shop-products' AND (SELECT public.shop_is_staff()));
CREATE POLICY "Shop admins upload product photos" ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'shop-products' AND (SELECT public.shop_is_admin()));
CREATE POLICY "Shop admins replace product photos" ON storage.objects FOR UPDATE TO authenticated
  USING (bucket_id = 'shop-products' AND (SELECT public.shop_is_admin()))
  WITH CHECK (bucket_id = 'shop-products' AND (SELECT public.shop_is_admin()));
CREATE POLICY "Shop admins remove product photos" ON storage.objects FOR DELETE TO authenticated
  USING (bucket_id = 'shop-products' AND (SELECT public.shop_is_admin()));