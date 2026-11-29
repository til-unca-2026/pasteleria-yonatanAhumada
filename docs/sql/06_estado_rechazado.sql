-- =============================================================================
-- 06_estado_rechazado.sql
-- Agrega el estado 'Rechazado' y la columna 'motivo_rechazo' en pedidos,
-- diferenciando los rechazos manuales del taller de las expiraciones por TTL.
-- =============================================================================

-- 1. Columna para guardar el motivo del rechazo visible al cliente en /mis-pedidos
ALTER TABLE public.pedidos
ADD COLUMN IF NOT EXISTS motivo_rechazo text;

-- 2. Actualizar CHECK constraint de estado en pedidos (si existe)
DO $$
DECLARE
  v_constraint_name text;
BEGIN
  SELECT conname INTO v_constraint_name
  FROM pg_constraint
  WHERE conrelid = 'public.pedidos'::regclass
    AND contype = 'c'
    AND pg_get_constraintdef(oid) ILIKE '%estado%';

  IF v_constraint_name IS NOT NULL THEN
    EXECUTE format('ALTER TABLE public.pedidos DROP CONSTRAINT %I', v_constraint_name);
  END IF;
END $$;

ALTER TABLE public.pedidos
ADD CONSTRAINT pedidos_estado_check
CHECK (estado IN ('Pendiente', 'Expirado', 'Rechazado', 'Señado', 'En producción', 'Listo'));

-- 3. Actualizar función atómica para rechazar pedido con motivo opcional
CREATE OR REPLACE FUNCTION public.rechazar_pedido_atomico(
  p_pedido_id uuid,
  p_motivo text DEFAULT NULL
)
RETURNS public.pedidos
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_pedido public.pedidos%ROWTYPE;
  v_estado_anterior text;
BEGIN
  SELECT estado INTO v_estado_anterior
  FROM public.pedidos
  WHERE id = p_pedido_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'PEDIDO_NO_ENCONTRADO: No existe el pedido %', p_pedido_id;
  END IF;

  UPDATE public.pedidos
  SET estado = 'Rechazado',
      motivo_rechazo = NULLIF(TRIM(p_motivo), '')
  WHERE id = p_pedido_id
  RETURNING * INTO v_pedido;

  -- Solo decrementar cupo si el pedido aún estaba ocupando lugar
  IF v_estado_anterior NOT IN ('Expirado', 'Rechazado') THEN
    UPDATE public.cupos_diarios
    SET cupos_ocupados = GREATEST(0, cupos_ocupados - 1)
    WHERE fecha = v_pedido.fecha_entrega;
  END IF;

  RETURN v_pedido;
END;
$$;

GRANT EXECUTE ON FUNCTION public.rechazar_pedido_atomico(uuid, text) TO anon, authenticated, service_role;
