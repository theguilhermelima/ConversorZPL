CREATE OR REPLACE FUNCTION public.get_print_usage()
RETURNS TABLE (
    plan_name TEXT,
    print_limit INTEGER,
    used_quantity INTEGER,
    remaining_quantity INTEGER,
    usage_date DATE,
    print_history_enabled BOOLEAN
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
    v_used_quantity INTEGER;
    v_usage_date DATE;
BEGIN
    IF v_user_id IS NULL THEN
        RAISE EXCEPTION 'Autenticação necessária' USING ERRCODE = '28000';
    END IF;

    SELECT profile.current_plan
    INTO v_plan_id
    FROM public.profiles AS profile
    WHERE profile.uid = v_user_id;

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

    v_usage_date := (NOW() AT TIME ZONE 'America/Sao_Paulo')::DATE;

    SELECT daily_usage.quantity
    INTO v_used_quantity
    FROM public.print_usage AS daily_usage
    WHERE daily_usage.profile_id = v_user_id
      AND daily_usage.usage_date = v_usage_date;

    IF NOT FOUND THEN
        v_used_quantity := 0;
    END IF;

    RETURN QUERY
    SELECT
        v_plan_name,
        v_print_limit,
        v_used_quantity,
        GREATEST(v_print_limit - v_used_quantity, 0),
        v_usage_date,
        v_history_enabled;
END;
$$;

REVOKE ALL ON FUNCTION public.get_print_usage() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_print_usage() TO authenticated;
