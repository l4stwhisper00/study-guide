-- Prevent visitors from attributing anonymous analytics events to another account.
-- The event-name and text-length constraints already bound the accepted payload.
DROP POLICY IF EXISTS "Visitors record analytics events" ON public.site_analytics_events;

CREATE POLICY "Visitors record analytics events"
ON public.site_analytics_events
FOR INSERT
TO anon, authenticated
WITH CHECK (
  user_id IS NULL
  OR user_id = (SELECT auth.uid())
);
