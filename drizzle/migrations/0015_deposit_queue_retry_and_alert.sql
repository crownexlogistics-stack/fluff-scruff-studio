ALTER TABLE public.phone_booking_deposit_queue
  ADD COLUMN attempts integer NOT NULL DEFAULT 0,
  ADD COLUMN next_attempt_at timestamptz,
  ADD COLUMN alerted_at timestamptz;

-- At most one text in progress, sent or possibly sent per booking, even if two runs overlap.
CREATE UNIQUE INDEX uq_pbdq_one_text_per_booking
  ON public.phone_booking_deposit_queue (booking_id)
  WHERE status IN ('sending', 'sent', 'unconfirmed');

-- At most one failure alert per booking.
CREATE UNIQUE INDEX uq_pbdq_one_alert_per_booking
  ON public.phone_booking_deposit_queue (booking_id)
  WHERE alerted_at IS NOT NULL;