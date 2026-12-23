CREATE EXTENSION IF NOT EXISTS pg_cron;

ALTER TABLE public.print_history
    ADD COLUMN IF NOT EXISTS quantity INTEGER NOT NULL DEFAULT 1,
    ADD COLUMN IF NOT EXISTS output_type TEXT NOT NULL DEFAULT 'print',
    ADD COLUMN IF NOT EXISTS has_zpl BOOLEAN NOT NULL DEFAULT FALSE;

UPDATE public.print_history
SET has_zpl = (txt_content IS NOT NULL);

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1
        FROM pg_constraint
        WHERE conname = 'print_history_quantity_positive'
          AND conrelid = 'public.print_history'::regclass
    ) THEN
        ALTER TABLE public.print_history
            ADD CONSTRAINT print_history_quantity_positive CHECK (quantity > 0);
    END IF;

    IF NOT EXISTS (
        SELECT 1
        FROM pg_constraint
        WHERE conname = 'print_history_output_type_valid'
          AND conrelid = 'public.print_history'::regclass
    ) THEN
        ALTER TABLE public.print_history
            ADD CONSTRAINT print_history_output_type_valid
            CHECK (output_type IN ('print', 'pdf'));
    END IF;
END;
$$;

CREATE TABLE IF NOT EXISTS public.print_usage (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    profile_id UUID NOT NULL REFERENCES public.profiles(uid) ON DELETE CASCADE,
    quantity INTEGER NOT NULL CHECK (quantity > 0),
    output_type TEXT NOT NULL CHECK (output_type IN ('print', 'pdf')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_print_usage_profile_created
    ON public.print_usage(profile_id, created_at DESC);

ALTER TABLE public.print_usage ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.print_usage FROM anon, authenticated;

DROP POLICY IF EXISTS "Users can delete own prints" ON public.print_history;
CREATE POLICY "Users can delete own prints"
    ON public.print_history
    FOR DELETE
    TO authenticated
    USING (profile_id = (SELECT auth.uid()));

GRANT DELETE ON TABLE public.print_history TO authenticated;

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
    v_allowed_quantity INTEGER;
    v_remaining_quantity INTEGER;
    v_day_start TIMESTAMPTZ;
    v_history_id UUID;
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
    v_remaining_quantity := v_available_quantity;

    IF p_requested_quantity > v_available_quantity THEN
        RETURN QUERY
        SELECT 0, v_available_quantity, v_plan_name, v_history_enabled, NULL::UUID;
        RETURN;
    END IF;

    v_allowed_quantity := p_requested_quantity;
    v_remaining_quantity := v_available_quantity - v_allowed_quantity;

    INSERT INTO public.print_usage (profile_id, quantity, output_type)
    VALUES (v_user_id, v_allowed_quantity, p_output_type);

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
            v_allowed_quantity,
            p_output_type,
            v_history_enabled
        )
        RETURNING id INTO v_history_id;
    END IF;

    RETURN QUERY
    SELECT
        v_allowed_quantity,
        v_remaining_quantity,
        v_plan_name,
        v_history_enabled,
        v_history_id;
END;
$$;

REVOKE ALL ON FUNCTION public.reserve_print_job(TEXT, TEXT, INTEGER, TEXT, UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.reserve_print_job(TEXT, TEXT, INTEGER, TEXT, UUID) TO authenticated;

CREATE OR REPLACE FUNCTION public.complete_print_job(p_print_history_id UUID)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
    IF auth.uid() IS NULL THEN
        RAISE EXCEPTION 'Autenticação necessária' USING ERRCODE = '28000';
    END IF;

    UPDATE public.print_history
    SET status = 'completed'
    WHERE id = p_print_history_id
      AND profile_id = auth.uid()
      AND status = 'pending';

    RETURN FOUND;
END;
$$;

REVOKE ALL ON FUNCTION public.complete_print_job(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.complete_print_job(UUID) TO authenticated;

CREATE OR REPLACE FUNCTION public.cleanup_expired_print_data()
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
    DELETE FROM public.print_history
    WHERE created_at < NOW() - INTERVAL '5 days';

    DELETE FROM public.print_usage
    WHERE created_at < NOW() - INTERVAL '5 days';
END;
$$;

REVOKE ALL ON FUNCTION public.cleanup_expired_print_data() FROM PUBLIC, anon, authenticated;

DO $$
DECLARE
    v_job_id BIGINT;
BEGIN
    SELECT job.jobid
    INTO v_job_id
    FROM cron.job AS job
    WHERE job.jobname = 'delete-expired-print-data'
    LIMIT 1;

    IF v_job_id IS NOT NULL THEN
        PERFORM cron.unschedule(v_job_id);
    END IF;

    PERFORM cron.schedule(
        'delete-expired-print-data',
        '*/10 * * * *',
        'SELECT public.cleanup_expired_print_data()'
    );
END;
$$;
