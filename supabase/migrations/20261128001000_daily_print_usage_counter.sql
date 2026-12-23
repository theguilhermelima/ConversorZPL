ALTER TABLE public.print_usage
    ADD COLUMN IF NOT EXISTS usage_date DATE;

UPDATE public.print_usage
SET usage_date = (created_at AT TIME ZONE 'America/Sao_Paulo')::DATE
WHERE usage_date IS NULL;

WITH daily_totals AS (
    SELECT
        profile_id,
        usage_date,
        SUM(quantity)::INTEGER AS quantity,
        (ARRAY_AGG(output_type ORDER BY created_at DESC, id))[1] AS output_type,
        MAX(created_at) AS created_at
    FROM public.print_usage
    GROUP BY profile_id, usage_date
),
daily_keepers AS (
    SELECT DISTINCT ON (profile_id, usage_date)
        id,
        profile_id,
        usage_date
    FROM public.print_usage
    ORDER BY profile_id, usage_date, created_at DESC, id
)
UPDATE public.print_usage AS daily_usage
SET
    quantity = totals.quantity,
    output_type = totals.output_type,
    created_at = totals.created_at
FROM daily_totals AS totals
JOIN daily_keepers AS keepers
    USING (profile_id, usage_date)
WHERE daily_usage.id = keepers.id;

WITH ranked_usage AS (
    SELECT
        id,
        ROW_NUMBER() OVER (
            PARTITION BY profile_id, usage_date
            ORDER BY created_at DESC, id
        ) AS row_number
    FROM public.print_usage
)
DELETE FROM public.print_usage AS daily_usage
USING ranked_usage
WHERE daily_usage.id = ranked_usage.id
  AND ranked_usage.row_number > 1;

DO $$
DECLARE
    quantity_check RECORD;
BEGIN
    FOR quantity_check IN
        SELECT conname
        FROM pg_constraint
        WHERE conrelid = 'public.print_usage'::REGCLASS
          AND contype = 'c'
          AND pg_get_constraintdef(oid) ~* 'quantity\s*>\s*0'
    LOOP
        EXECUTE format(
            'ALTER TABLE public.print_usage DROP CONSTRAINT %I',
            quantity_check.conname
        );
    END LOOP;
END;
$$;

ALTER TABLE public.print_usage
    ALTER COLUMN usage_date SET NOT NULL,
    DROP CONSTRAINT IF EXISTS print_usage_quantity_nonnegative,
    ADD CONSTRAINT print_usage_quantity_nonnegative CHECK (quantity >= 0);

CREATE UNIQUE INDEX IF NOT EXISTS idx_print_usage_profile_usage_date
    ON public.print_usage(profile_id, usage_date);

COMMENT ON COLUMN public.print_usage.quantity IS
    'Daily pages used; set to zero in Supabase to reset the account quota for that day.';

COMMENT ON COLUMN public.print_usage.usage_date IS
    'Usage day in the America/Sao_Paulo timezone.';

CREATE OR REPLACE FUNCTION public.reserve_print_job(
    p_file_name TEXT,
    p_zpl_content TEXT,
    p_requested_quantity INTEGER,
    p_output_type TEXT,
    p_source_history_id UUID
)
RETURNS TABLE (
    allowed_quantity INTEGER,
    remaining_quantity INTEGER,
    plan_name TEXT,
    print_history_enabled BOOLEAN,
    history_id UUID
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_user_id UUID := auth.uid();
    v_plan_id UUID;
    v_plan_name TEXT;
    v_print_limit INTEGER;
    v_history_enabled BOOLEAN;
    v_used_quantity BIGINT;
    v_available_quantity INTEGER;
    v_history_id UUID;
    v_usage_date DATE;
BEGIN
    IF v_user_id IS NULL THEN
        RAISE EXCEPTION 'Autenticação necessária' USING ERRCODE = '28000';
    END IF;

    IF p_file_name IS NULL OR length(p_file_name) = 0
       OR p_zpl_content IS NULL OR length(p_zpl_content) = 0
       OR p_requested_quantity IS NULL OR p_requested_quantity < 1
       OR p_output_type IS NULL OR p_output_type NOT IN ('print', 'pdf') THEN
        RAISE EXCEPTION 'Dados da impressão inválidos' USING ERRCODE = '22023';
    END IF;

    SELECT profile.current_plan
    INTO v_plan_id
    FROM public.profiles AS profile
    WHERE profile.uid = v_user_id
    FOR UPDATE;

    IF NOT FOUND OR v_plan_id IS NULL THEN
        RAISE EXCEPTION 'Nenhum plano ativo foi encontrado para esta conta' USING ERRCODE = '22023';
    END IF;

    SELECT plan.name, plan.print_limit, plan.print_history_status
    INTO v_plan_name, v_print_limit, v_history_enabled
    FROM public.plans AS plan
    WHERE plan.current_plan = v_plan_id;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'O plano da conta não foi encontrado' USING ERRCODE = '22023';
    END IF;

    IF p_source_history_id IS NOT NULL AND NOT EXISTS (
        SELECT 1
        FROM public.print_history AS history
        WHERE history.id = p_source_history_id
          AND history.profile_id = v_user_id
          AND history.txt_content IS NOT NULL
          AND history.created_at >= NOW() - INTERVAL '5 days'
    ) THEN
        RAISE EXCEPTION 'A etiqueta de origem não está mais disponível para revisão' USING ERRCODE = '22023';
    END IF;

    v_usage_date := (NOW() AT TIME ZONE 'America/Sao_Paulo')::DATE;

    SELECT daily_usage.quantity
    INTO v_used_quantity
    FROM public.print_usage AS daily_usage
    WHERE daily_usage.profile_id = v_user_id
      AND daily_usage.usage_date = v_usage_date
    FOR UPDATE;

    IF NOT FOUND THEN
        v_used_quantity := 0;
    END IF;

    v_available_quantity := GREATEST(v_print_limit - v_used_quantity, 0)::INTEGER;

    IF p_requested_quantity > v_available_quantity THEN
        RETURN QUERY
        SELECT 0, v_available_quantity, v_plan_name, v_history_enabled, NULL::UUID;
        RETURN;
    END IF;

    INSERT INTO public.print_usage AS current_usage (
        profile_id,
        usage_date,
        quantity,
        output_type,
        created_at
    )
    VALUES (
        v_user_id,
        v_usage_date,
        p_requested_quantity,
        p_output_type,
        NOW()
    )
    ON CONFLICT (profile_id, usage_date)
    DO UPDATE SET
        quantity = current_usage.quantity + EXCLUDED.quantity,
        output_type = EXCLUDED.output_type,
        created_at = NOW();

    v_history_id := NULL;

    IF p_source_history_id IS NULL THEN
        INSERT INTO public.print_history (
            profile_id,
            file_name,
            txt_content,
            status,
            quantity,
            output_type,
            has_zpl
        )
        VALUES (
            v_user_id,
            p_file_name,
            CASE WHEN v_history_enabled THEN p_zpl_content ELSE NULL END,
            'pending',
            p_requested_quantity,
            p_output_type,
            v_history_enabled
        )
        RETURNING id INTO v_history_id;
    END IF;

    RETURN QUERY
    SELECT
        p_requested_quantity,
        v_available_quantity - p_requested_quantity,
        v_plan_name,
        v_history_enabled,
        v_history_id;
END;
$$;

REVOKE ALL ON FUNCTION public.reserve_print_job(TEXT, TEXT, INTEGER, TEXT, UUID)
    FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.reserve_print_job(TEXT, TEXT, INTEGER, TEXT, UUID)
    TO authenticated;
