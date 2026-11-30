import { createClient } from "@/lib/supabase/client";
import { getCapacidadEstandar, limpiarReservasExpiradas } from "@/lib/services/cupos";

export type EstadoPedido =
  | "Pendiente"
  | "Expirado"
  | "Rechazado"
  | "Señado"
  | "En producción"
  | "Listo";

export interface EstadoBadgeConfig {
  bg: string;
  dot: string;
  labelAdmin: string;
  labelCliente: string;
  labelGrid: string;
}

export function getEstadoBadgeConfig(
  estado: EstadoPedido | string | undefined,
  hasReceipt: boolean
): EstadoBadgeConfig {
  if (estado === "Rechazado") {
    return {
      bg: "bg-rose-50 text-rose-800 border-rose-200",
      dot: "bg-rose-500",
      labelAdmin: "Rechazado",
      labelCliente: "PEDIDO RECHAZADO",
      labelGrid: "Rechazado",
    };
  }
  if (estado === "Expirado") {
    return {
      bg: "bg-slate-100 text-slate-600 border-slate-200",
      dot: "bg-slate-400",
      labelAdmin: "Expirado",
      labelCliente: "RESERVA EXPIRADA",
      labelGrid: "Expirado",
    };
  }
  if (estado === "Listo") {
    return {
      bg: "bg-emerald-50 text-emerald-800 border-emerald-200",
      dot: "bg-emerald-500",
      labelAdmin: "Listo para Retiro",
      labelCliente: "LISTO PARA RETIRO",
      labelGrid: "Listo",
    };
  }
  if (estado === "Señado" || estado === "En producción") {
    return {
      bg: "bg-indigo-50 text-indigo-800 border-indigo-200",
      dot: "bg-indigo-500",
      labelAdmin: "Para Elaborar",
      labelCliente: "EN ELABORACIÓN",
      labelGrid: "En Elaboración",
    };
  }
  if (hasReceipt) {
    return {
      bg: "bg-blue-50 text-blue-800 border-blue-200",
      dot: "bg-blue-500",
      labelAdmin: "En Revisión",
      labelCliente: "PAGO EN REVISIÓN",
      labelGrid: "En Revisión",
    };
  }
  return {
    bg: "bg-amber-50 text-amber-800 border-amber-200",
    dot: "bg-amber-500",
    labelAdmin: "Pago Pendiente",
    labelCliente: "PAGO PENDIENTE",
    labelGrid: "Pendiente",
  };
}

export interface PedidoConDetalles {
  id: string;
  cliente_nombre: string;
  cliente_telefono: string;
  fecha_entrega: string; // YYYY-MM-DD
  peso_kg: number;
  total_estimado: number;
  sena_requerida: number;
  estado: EstadoPedido;
  notas?: string | null;
  comprobante_url?: string | null;
  foto_referencia_url?: string | null;
  expiracion_reserva?: string | null;
  motivo_rechazo?: string | null;
  telegram_chat_id?: string | null;
  user_id?: string | null;
  created_at: string;
  detalles: {
    id: string;
    insumo: {
      id: string;
      tipo: string;
      nombre: string;
      recargo_extra: number;
    };
  }[];
}

export async function getPedidos(fecha?: string, estado?: string): Promise<PedidoConDetalles[]> {
  await limpiarReservasExpiradas();
  const supabase = createClient();
  let query = supabase
    .from("pedidos")
    .select(`
      *,
      detalles_pedido (
        id,
        insumo:insumos (
          id,
          tipo,
          nombre,
          recargo_extra
        )
      )
    `)
    .order("created_at", { ascending: false });

  if (fecha) {
    query = query.eq("fecha_entrega", fecha);
  }
  if (estado && estado !== "Todos") {
    query = query.eq("estado", estado);
  }

  const { data, error } = await query;
  if (error) {
    console.error("Error al obtener pedidos:", error);
    return [];
  }

  return (data || []).map((p: any) => ({
    ...p,
    detalles: (p.detalles_pedido || []).map((dp: any) => ({
      id: dp.id,
      insumo: dp.insumo,
    })),
  })) as PedidoConDetalles[];
}

export async function getPedidoById(id: string): Promise<PedidoConDetalles | null> {
  const supabase = createClient();
  const { data, error } = await supabase
    .from("pedidos")
    .select(`
      *,
      detalles_pedido (
        id,
        insumo:insumos (
          id,
          tipo,
          nombre,
          recargo_extra
        )
      )
    `)
    .eq("id", id)
    .maybeSingle();

  if (error || !data) return null;

  return {
    ...data,
    detalles: (data.detalles_pedido || []).map((dp: any) => ({
      id: dp.id,
      insumo: dp.insumo,
    })),
  } as PedidoConDetalles;
}

export async function getPedidosPorIds(ids: string[]): Promise<PedidoConDetalles[]> {
  if (!ids || ids.length === 0) return [];
  const supabase = createClient();
  const { data, error } = await supabase
    .from("pedidos")
    .select(`
      *,
      detalles_pedido (
        id,
        insumo:insumos (
          id,
          tipo,
          nombre,
          recargo_extra
        )
      )
    `)
    .in("id", ids.slice(0, 20))
    .order("created_at", { ascending: false });

  if (error || !data) {
    console.error("Error al obtener pedidos por IDs:", error);
    return [];
  }

  return (data || []).map((p: any) => ({
    ...p,
    detalles: (p.detalles_pedido || []).map((dp: any) => ({
      id: dp.id,
      insumo: dp.insumo,
    })),
  })) as PedidoConDetalles[];
}

export async function getPedidosPorUsuario(userId: string): Promise<PedidoConDetalles[]> {
  if (!userId) return [];
  const supabase = createClient();
  const { data, error } = await supabase
    .from("pedidos")
    .select(`
      *,
      detalles_pedido (
        id,
        insumo:insumos (
          id,
          tipo,
          nombre,
          recargo_extra
        )
      )
    `)
    .eq("user_id", userId)
    .order("created_at", { ascending: false })
    .limit(20);

  if (error || !data) {
    // Si la columna user_id aún no existe en Supabase, no bloquear
    if (error && error.code !== "42703" && error.code !== "PGRST204") {
      console.error("Error al obtener pedidos por usuario:", error);
    }
    return [];
  }

  return (data || []).map((p: any) => ({
    ...p,
    detalles: (p.detalles_pedido || []).map((dp: any) => ({
      id: dp.id,
      insumo: dp.insumo,
    })),
  })) as PedidoConDetalles[];
}

export async function getPedidosPorTelefono(telefono: string): Promise<PedidoConDetalles[]> {
  const supabase = createClient();
  const cleanPhone = telefono.replace(/[^0-9]/g, "");
  if (cleanPhone.length < 4) return [];

  const selectQuery = `
      *,
      detalles_pedido (
        id,
        insumo:insumos (
          id,
          tipo,
          nombre,
          recargo_extra
        )
      )
    `;

  let { data, error } = await supabase
    .from("pedidos")
    .select(selectQuery)
    .ilike("cliente_telefono", `%${cleanPhone.slice(-8)}%`)
    .is("user_id", null)
    .order("created_at", { ascending: false });

  // Compatibilidad si aún no se ejecutó 03_pedidos_user_id.sql
  if (error && (error.code === "42703" || error.code === "PGRST204")) {
    const fallback = await supabase
      .from("pedidos")
      .select(selectQuery)
      .ilike("cliente_telefono", `%${cleanPhone.slice(-8)}%`)
      .order("created_at", { ascending: false });
    data = fallback.data;
    error = fallback.error;
  }

  if (error) {
    console.error("Error al buscar pedidos por teléfono:", error);
    return [];
  }

  return (data || []).map((p: any) => ({
    ...p,
    detalles: (p.detalles_pedido || []).map((dp: any) => ({
      id: dp.id,
      insumo: dp.insumo,
    })),
  })) as PedidoConDetalles[];
}

export async function buscarPedidos(termino: string): Promise<PedidoConDetalles[]> {
  const raw = termino.trim();
  if (!raw) return [];

  const cleanCode = raw.replace(/^#/, "").trim().toLowerCase();
  const isFullUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(cleanCode);
  const isHexPrefix = /^[0-9a-f]{4,8}$/.test(cleanCode) && (raw.startsWith("#") || /[a-f]/.test(cleanCode));

  if (isFullUuid || isHexPrefix) {
    const supabase = createClient();
    let query = supabase
      .from("pedidos")
      .select(`
        *,
        detalles_pedido (
          id,
          insumo:insumos (
            id,
            tipo,
            nombre,
            recargo_extra
          )
        )
      `)
      .order("created_at", { ascending: false });

    if (isFullUuid) {
      query = query.eq("id", cleanCode);
    } else {
      const minUuid = `${cleanCode.padEnd(8, "0")}-0000-0000-0000-000000000000`;
      const maxUuid = `${cleanCode.padEnd(8, "f")}-ffff-ffff-ffff-ffffffffffff`;
      query = query.gte("id", minUuid).lte("id", maxUuid);
    }

    const { data, error } = await query;
    if (!error && data && data.length > 0) {
      return data.map((p: any) => ({
        ...p,
        detalles: (p.detalles_pedido || []).map((dp: any) => ({
          id: dp.id,
          insumo: dp.insumo,
        })),
      })) as PedidoConDetalles[];
    }
  }

  return getPedidosPorTelefono(raw);
}

export async function getPedidosDeCliente(params: {
  telefono?: string | null;
  nombre?: string | null;
}): Promise<PedidoConDetalles[]> {
  const supabase = createClient();
  let query = supabase
    .from("pedidos")
    .select(`
      *,
      detalles_pedido (
        id,
        insumo:insumos (
          id,
          tipo,
          nombre,
          recargo_extra
        )
      )
    `)
    .order("created_at", { ascending: false });

  if (params.telefono && params.telefono.trim()) {
    const cleanPhone = params.telefono.replace(/[^0-9]/g, "");
    if (cleanPhone.length >= 4) {
      query = query.ilike("cliente_telefono", `%${cleanPhone.slice(-8)}%`);
    } else {
      query = query.ilike("cliente_telefono", `%${cleanPhone}%`);
    }
  } else if (params.nombre && params.nombre.trim()) {
    query = query.ilike("cliente_nombre", `%${params.nombre.trim()}%`);
  } else {
    return [];
  }

  const { data, error } = await query;
  if (error) {
    console.error("Error al buscar pedidos del cliente:", error);
    return [];
  }

  return (data || []).map((p: any) => ({
    ...p,
    detalles: (p.detalles_pedido || []).map((dp: any) => ({
      id: dp.id,
      insumo: dp.insumo,
    })),
  })) as PedidoConDetalles[];
}

export async function updatePedidoEstado(id: string, nuevoEstado: EstadoPedido) {
  const supabase = createClient();
  const { data, error } = await supabase
    .from("pedidos")
    .update({ estado: nuevoEstado })
    .eq("id", id)
    .select()
    .single();

  if (error) {
    console.error("Error al actualizar estado del pedido:", error);
    throw error;
  }
  return data;
}

export async function rechazarPedido(id: string, fechaEntrega?: string, motivo?: string) {
  const supabase = createClient();
  const cleanMotivo = motivo?.trim() || null;

  const { data: rpcData, error: rpcError } = await supabase.rpc("rechazar_pedido_atomico", {
    p_pedido_id: id,
    p_motivo: cleanMotivo,
  });

  if (!rpcError && rpcData) {
    return rpcData;
  }

  // Fallback si la función RPC aún no fue actualizada en Supabase
  if (rpcError && rpcError.code !== "PGRST202" && rpcError.code !== "42883") {
    console.error("Error en rechazar_pedido_atomico:", rpcError);
    throw rpcError;
  }

  let { data, error } = await supabase
    .from("pedidos")
    .update({ estado: "Rechazado", motivo_rechazo: cleanMotivo })
    .eq("id", id)
    .select()
    .single();

  // Compatibilidad si aún no se ejecutó 06_estado_rechazado.sql en Supabase
  if (error && (error.code === "42703" || error.code === "23514")) {
    const fallbackRes = await supabase
      .from("pedidos")
      .update({ estado: "Expirado" })
      .eq("id", id)
      .select()
      .single();
    data = fallbackRes.data;
    error = fallbackRes.error;
  }

  if (error) {
    console.error("Error al rechazar pedido:", error);
    throw error;
  }

  if (fechaEntrega) {
    try {
      const { data: cupo } = await supabase
        .from("cupos_diarios")
        .select("cupos_ocupados")
        .eq("fecha", fechaEntrega)
        .maybeSingle();

      if (cupo && cupo.cupos_ocupados > 0) {
        await supabase
          .from("cupos_diarios")
          .update({ cupos_ocupados: Math.max(0, cupo.cupos_ocupados - 1) })
          .eq("fecha", fechaEntrega);
      }
    } catch (err) {
      console.warn("Aviso liberando cupo tras rechazo:", err);
    }
  }

  return data;
}

export async function uploadComprobante(file: File): Promise<string> {
  const supabase = createClient();
  const ext = file.name.split(".").pop();
  const fileName = `comp_${Date.now()}_${Math.random().toString(36).substring(2, 8)}.${ext}`;
  const path = `comprobantes/${fileName}`;

  const { error } = await supabase.storage
    .from("comprobantes")
    .upload(path, file, { cacheControl: "3600", upsert: false });

  if (error) {
    console.error("Error subiendo comprobante a Storage:", error);
    throw error;
  }

  const { data } = supabase.storage.from("comprobantes").getPublicUrl(path);
  return data.publicUrl;
}

export async function adjuntarComprobanteAPedido(pedidoId: string, file: File) {
  const comprobanteUrl = await uploadComprobante(file);
  const supabase = createClient();
  const { data, error } = await supabase
    .from("pedidos")
    .update({ comprobante_url: comprobanteUrl })
    .eq("id", pedidoId)
    .select()
    .single();

  if (error) {
    console.error("Error adjuntando comprobante:", error);
    throw error;
  }
  return data;
}

export async function createNuevoPedido(params: {
  cliente_nombre: string;
  cliente_telefono: string;
  fecha_entrega: string;
  peso_kg: number;
  total_estimado: number;
  sena_requerida: number;
  insumosIds: string[];
  notas?: string | null;
  comprobanteFile?: File | null;
  fotoReferenciaFile?: File | null;
}) {
  const supabase = createClient();

  // 1. Subir archivos si existen
  let comprobante_url: string | null = null;
  let foto_referencia_url: string | null = null;

  if (params.comprobanteFile) {
    comprobante_url = await uploadComprobante(params.comprobanteFile);
  }
  if (params.fotoReferenciaFile) {
    foto_referencia_url = await uploadComprobante(params.fotoReferenciaFile);
  }

  // 2. Transacción atómica en Supabase (bloqueo de fila FOR UPDATE + TTL de 60 minutos)
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) {
    throw new Error("Debes iniciar sesión para realizar un pedido.");
  }
  const baseRpcParams = {
    p_cliente_nombre: params.cliente_nombre,
    p_cliente_telefono: params.cliente_telefono,
    p_fecha_entrega: params.fecha_entrega,
    p_peso_kg: params.peso_kg,
    p_total_estimado: params.total_estimado,
    p_sena_requerida: params.sena_requerida,
    p_notas: params.notas || null,
    p_comprobante_url: comprobante_url,
    p_foto_referencia_url: foto_referencia_url,
    p_insumos_ids: params.insumosIds,
    p_ttl_minutos: 60,
  };

  let { data: rpcPedido, error: rpcError } = await supabase.rpc(
    "reservar_cupo_y_crear_pedido",
    {
      ...baseRpcParams,
      p_user_id: user?.id || null,
    }
  );

  // Compatibilidad si aún no se ejecutó 03_pedidos_user_id.sql
  if (rpcError && rpcError.code === "PGRST202") {
    const retryRpc = await supabase.rpc("reservar_cupo_y_crear_pedido", baseRpcParams);
    rpcPedido = retryRpc.data;
    rpcError = retryRpc.error;
  }

  if (!rpcError && rpcPedido) {
    return rpcPedido;
  }

  if (rpcError && rpcError.code !== "PGRST202" && rpcError.code !== "42883") {
    const cleanMsg = rpcError.message.replace(/^(FECHA_BLOQUEADA|SIN_CUPOS|NO_AUTENTICADO):\s*/i, "");
    throw new Error(cleanMsg || "Error al reservar cupo y crear el pedido.");
  }

  // Fallback si la función RPC aún no fue ejecutada en Supabase
  await limpiarReservasExpiradas();

  const { data: cupoExistente } = await supabase
    .from("cupos_diarios")
    .select("fecha, capacidad_maxima, cupos_ocupados, bloqueado_manual")
    .eq("fecha", params.fecha_entrega)
    .maybeSingle();

  const estandarCap = await getCapacidadEstandar();
  const maxCap = cupoExistente ? cupoExistente.capacidad_maxima : estandarCap;
  const occupied = cupoExistente ? cupoExistente.cupos_ocupados : 0;
  const isBlocked = cupoExistente ? cupoExistente.bloqueado_manual : false;

  if (isBlocked) {
    throw new Error(`La fecha seleccionada (${params.fecha_entrega}) se encuentra bloqueada para pedidos.`);
  }
  if (occupied >= maxCap) {
    throw new Error(`Los cupos para la fecha ${params.fecha_entrega} se encuentran completos (${occupied}/${maxCap}). Por favor seleccioná otra fecha.`);
  }

  if (!cupoExistente) {
    const { error: insertCupoError } = await supabase.from("cupos_diarios").insert([
      {
        fecha: params.fecha_entrega,
        capacidad_maxima: estandarCap,
        cupos_ocupados: 1,
        bloqueado_manual: false,
      },
    ]);
    if (insertCupoError) {
      console.warn("Aviso al registrar cupo en cupos_diarios (posible RLS):", insertCupoError.message);
    }
  } else {
    const { error: updateCupoError } = await supabase
      .from("cupos_diarios")
      .update({ cupos_ocupados: cupoExistente.cupos_ocupados + 1 })
      .eq("fecha", params.fecha_entrega);
    if (updateCupoError) {
      console.warn("Aviso al actualizar cupos_diarios (posible RLS):", updateCupoError.message);
    }
  }

  // 3. Crear el pedido (60 minutos de reserva temporal)
  const expiracion = new Date();
  expiracion.setMinutes(expiracion.getMinutes() + 60);

  const insertPayload: Record<string, any> = {
    cliente_nombre: params.cliente_nombre,
    cliente_telefono: params.cliente_telefono,
    fecha_entrega: params.fecha_entrega,
    peso_kg: params.peso_kg,
    total_estimado: params.total_estimado,
    sena_requerida: params.sena_requerida,
    estado: "Pendiente",
    comprobante_url,
    foto_referencia_url,
    expiracion_reserva: expiracion.toISOString(),
  };

  if (params.notas) {
    insertPayload.notas = params.notas;
  }
  if (user?.id) {
    insertPayload.user_id = user.id;
  }

  let { data: pedido, error: errorPedido } = await supabase
    .from("pedidos")
    .insert([insertPayload])
    .select()
    .single();

  // Si falló porque alguna columna opcional no existe aún en Supabase (PGRST204), reintentar sin ella
  if (errorPedido && errorPedido.code === "PGRST204") {
    delete insertPayload.notas;
    delete insertPayload.user_id;
    const retry = await supabase
      .from("pedidos")
      .insert([insertPayload])
      .select()
      .single();
    pedido = retry.data;
    errorPedido = retry.error;
  }

  if (errorPedido) {
    const errorMsg = errorPedido.message || errorPedido.details || JSON.stringify(errorPedido);
    console.error("Error al crear pedido en Supabase:", errorMsg, errorPedido);
    throw new Error(errorMsg || "Error al crear pedido en Supabase");
  }

  // 4. Insertar detalles del pedido (insumos)
  if (params.insumosIds.length > 0) {
    const detallesData = params.insumosIds.map((insumo_id) => ({
      pedido_id: pedido.id,
      insumo_id,
    }));
    await supabase.from("detalles_pedido").insert(detallesData);
  }

  return pedido;
}
