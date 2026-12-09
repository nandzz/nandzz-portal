-- Free plan includes online booking, capped at 20 customer bookings per month.
--
-- Reuses the monthly cap from 20261126120000: the limit counts bookings made by
-- CUSTOMERS (public page, embed) in the current UTC month. The owner's own
-- dashboard bookings and owner-approved agent bookings are never capped.
-- Once reached, the public link shows the WhatsApp contact card and the
-- widget_bookings trigger rejects further customer bookings.
--
-- The limit stays editable from nandzz-admin → Plans.

update public.subscription_plans
   set has_widgets = true,
       monthly_booking_limit = 20
 where slug = 'free';
