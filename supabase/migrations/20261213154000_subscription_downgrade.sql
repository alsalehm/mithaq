BEGIN;

CREATE EXTENSION IF NOT EXISTS pg_cron;

CREATE OR REPLACE FUNCTION public.downgrade_cancelled_subscriptions()
RETURNS integer
LANGUAGE plpgsql
SET search_path TO ''
AS $function$
DECLARE
    v_updated_count integer;
BEGIN
    UPDATE public.subscriptions AS s
    SET
        plan_id = (
            SELECT id
            FROM public.plans
            WHERE slug = 'free'
        ),
        status = 'free',
        cancel_at_period_end = false,
        current_period_start = NULL,
        current_period_end = NULL,
        updated_at = NOW()
    WHERE s.user_id <> '41b23df0-aedb-4d67-a2b1-0ca75c960c59'
    AND s.plan_id IN (
        SELECT id
        FROM public.plans
        WHERE slug = 'pro'
    )
    AND s.status = 'active'
    AND s.cancel_at_period_end = true
    AND s.current_period_end IS NOT NULL
    AND s.current_period_end <= NOW()
    AND s.provider IS NULL
    AND s.provider_subscription_id IS NULL
    AND s.provider_customer_id IS NULL;

    GET DIAGNOSTICS v_updated_count = ROW_COUNT;

    RETURN v_updated_count;
END;
$function$;

REVOKE ALL ON FUNCTION
    public.downgrade_cancelled_subscriptions()
FROM PUBLIC, anon, authenticated, service_role;

SELECT cron.schedule(
    'mithaq-subscription-downgrade',
    '* * * * *',
    $$SELECT public.downgrade_cancelled_subscriptions();$$
);

COMMIT;