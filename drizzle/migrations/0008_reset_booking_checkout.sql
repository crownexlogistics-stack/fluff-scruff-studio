CREATE OR REPLACE FUNCTION public.reset_booking_checkout(_booking_id uuid)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  _prev_status text;
  _prev_final numeric;
  _removed integer := 0;
BEGIN
  IF auth.uid() IS NULL OR NOT (public.has_role(auth.uid(),'manager') OR public.has_role(auth.uid(),'director')) THEN
    RAISE EXCEPTION 'Only managers and directors can reset a checkout';
  END IF;

  SELECT status, COALESCE(final_charge, 0) INTO _prev_status, _prev_final
  FROM public.bookings WHERE id = _booking_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Booking not found'; END IF;

  UPDATE public.bookings
  SET status = 'Confirmed', final_charge = NULL, cash_collected = NULL,
      card_collected = NULL, payment_method = NULL
  WHERE id = _booking_id;

  DELETE FROM public.commission_records WHERE booking_id = _booking_id;
  GET DIAGNOSTICS _removed = ROW_COUNT;

  INSERT INTO public.booking_audit_log (booking_id, event_type, performed_by, note)
  VALUES (_booking_id, 'status_changed', 'Admin',
    'Checkout reset (was ' || _prev_status || ', final charge £' || to_char(_prev_final, 'FM999990.00') || '). '
    || _removed || ' income record(s) removed so the appointment can be checked out again.');

  RETURN _removed;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.reset_booking_checkout(uuid) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.reset_booking_checkout(uuid) TO authenticated, service_role;

-- One income record per appointment and kind. Starts today: two older appointments
-- (31 Oct, 5 Nov) still hold a duplicate inside periods that were already paid out.
CREATE UNIQUE INDEX commission_records_one_per_booking
  ON public.commission_records (booking_id, commission_type)
  WHERE booking_id IS NOT NULL AND created_at >= '2026-12-17 00:00:00+00';
CREATE UNIQUE INDEX commission_records_one_per_migrated_booking
  ON public.commission_records (migrated_booking_id, commission_type)
  WHERE migrated_booking_id IS NOT NULL AND created_at >= '2026-12-17 00:00:00+00';