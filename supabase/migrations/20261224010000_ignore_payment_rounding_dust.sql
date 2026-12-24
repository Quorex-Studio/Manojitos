CREATE OR REPLACE FUNCTION public.recalculate_sale_group(p_sale_group_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
    v_total_paid NUMERIC;
    v_remaining NUMERIC;
    v_sale RECORD;
    v_to_pay NUMERIC;
BEGIN
    IF p_sale_group_id IS NULL THEN
        RETURN;
    END IF;

    -- 1. Lock group and get sum of VALID payments
    SELECT COALESCE(SUM(sp.amount_usd), 0) INTO v_total_paid
    FROM public.sale_payments sp
    WHERE (
        sp.sale_group_id = p_sale_group_id
        OR sp.sale_id IN (SELECT id FROM public.sales WHERE sale_group_id = p_sale_group_id)
    )
    AND sp.status = 'valid';

    v_remaining := v_total_paid;

    -- 2. Distribute FIFO across sales in the group, updating only derived values
    FOR v_sale IN
        SELECT id, total_usd
        FROM public.sales
        WHERE sale_group_id = p_sale_group_id
        ORDER BY created_at ASC
        FOR UPDATE
    LOOP
        IF v_remaining >= v_sale.total_usd OR (v_remaining > 0 AND v_sale.total_usd - v_remaining < 0.00000001) THEN
            v_to_pay := v_sale.total_usd;
        ELSIF v_remaining > 0 THEN
            v_to_pay := v_remaining;
        ELSE
            v_to_pay := 0;
        END IF;

        v_remaining := v_remaining - v_to_pay;

        UPDATE public.sales
        SET
            amount_paid = v_to_pay,
            payment_status = CASE
                WHEN v_to_pay >= total_usd THEN 'paid'
                WHEN v_to_pay > 0 THEN 'partial'
                ELSE 'pending'
            END
        WHERE id = v_sale.id;
    END LOOP;
END;
$function$
;
UPDATE public.sales s SET amount_paid=s.total_usd, payment_status='paid' WHERE s.payment_status='partial' and s.total_usd>s.amount_paid and s.total_usd-s.amount_paid < 0.00000001 and s.amount_paid>0 and s.status='confirmed' and s.sale_group_id is not null and abs((select sum(t.total_usd) from public.sales t where t.sale_group_id=s.sale_group_id)-(select sum(p.amount_usd) from public.sale_payments p where p.status='valid' and (p.sale_group_id=s.sale_group_id or p.sale_id in (select id from public.sales where sale_group_id=s.sale_group_id)))) < 0.00000001;