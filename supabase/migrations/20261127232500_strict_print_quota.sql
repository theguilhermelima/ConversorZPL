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
    v_day_start TIMESTAMPTZ;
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

    v_day_start :=
        date_trunc('day', NOW() AT TIME ZONE 'America/Sao_Paulo')
        AT TIME ZONE 'America/Sao_Paulo';

    SELECT COALESCE(SUM(daily_usage.quantity), 0)
    INTO v_used_quantity
    FROM public.print_usage AS daily_usage
    WHERE daily_usage.profile_id = v_user_id
      AND daily_usage.created_at >= v_day_start;

    v_available_quantity := GREATEST(v_print_limit - v_used_quantity, 0)::INTEGER;

    IF p_requested_quantity > v_available_quantity THEN
        RETURN QUERY
        SELECT 0, v_available_quantity, v_plan_name, v_history_enabled, NULL::UUID;
        RETURN;
    END IF;

    INSERT INTO public.print_usage (profile_id, quantity, output_type)
    VALUES (v_user_id, p_requested_quantity, p_output_type);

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

REVOKE ALL ON FUNCTION public.reserve_print_job(TEXT, TEXT, INTEGER, TEXT, UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.reserve_print_job(TEXT, TEXT, INTEGER, TEXT, UUID) TO authenticated;
