//Base de datos simulada de PEDIDOS (CRUD) usando localStorage
//Pastelería Mil Sabores
//
//Cada compra confirmada en el checkout se guarda aquí ("pedidos_mil_sabores").
//La usan: la boleta, el seguimiento y el historial de Mi Perfil.
import { normalizarEmail, limpiarRut, leerLista, guardarLista } from '../utils/storage';

const STORAGE_KEY = 'pedidos_mil_sabores';
const FOLIO_INICIAL = 4891;

// Etapas del seguimiento (las mismas 4 que muestra Seguimiento.jsx)
export const ETAPAS_PEDIDO = {
  1: 'Recibido 📝',
  2: 'En Preparación 👨‍🍳',
  3: 'En Camino 🚚',
  4: 'Entregado 🎁'
};

// Deja el código de seguimiento en mayúsculas y sin espacios
const limpiarCodigo = (codigo) => (codigo || '').trim().toUpperCase();

//Guarda la lista completa de pedidos en localStorage
const guardarPedidos = (pedidos) => guardarLista(STORAGE_KEY, pedidos);

// Indica si un pedido solo existe en este navegador y aún no fue confirmado
// por el backend. La interfaz usa esta marca para no mostrarlo como oficial.
export const esPedidoLocal = (pedido) => {
  if (
    pedido?.backend === true ||
    pedido?.origen === 'backend' ||
    pedido?.confirmadoEnServidor === true
  ) {
    return false;
  }
  return true;
};

//Genera un código de seguimiento que no esté repetido (PMS-2026-XXXX)
const generarCodigo = (pedidos) => {
  let codigo;
  do {
    codigo = `PMS-2026-${Math.floor(1000 + Math.random() * 9000)}`;
  } while (pedidos.some((p) => p.codigoSeguimiento === codigo));
  return codigo;
};

//Calcula el siguiente folio: el más alto + 1
//(así no se repite aunque se haya eliminado algún pedido)
const siguienteFolio = (pedidos) => {
  if (pedidos.length === 0) return FOLIO_INICIAL;
  return Math.max(...pedidos.map((p) => p.folio || 0)) + 1;
};

//=====================================================================
//READ (Leer)
//=====================================================================

//Devuelve todos los pedidos (del más nuevo al más antiguo)
export const obtenerPedidos = () => leerLista(STORAGE_KEY);

//Busca un pedido por su código de seguimiento. Devuelve el pedido o null
export const obtenerPedidoPorCodigo = (codigo) => {
  const codigoLimpio = limpiarCodigo(codigo);
  return obtenerPedidos().find((p) => p.codigoSeguimiento === codigoLimpio) || null;
};

//Busca un pedido por código de seguimiento o por RUT del cliente
//(lo usa el buscador de Seguimiento). Devuelve el pedido o null
export const buscarPedido = (texto) => {
  if (!texto || !texto.trim()) return null;

  const pedidos = obtenerPedidos();

  const porCodigo = pedidos.find((p) => p.codigoSeguimiento === limpiarCodigo(texto));
  if (porCodigo) return porCodigo;

  const rut = limpiarRut(texto);
  if (rut.length < 7) return null;
  return pedidos.find((p) => limpiarRut(p.cliente?.rut) === rut) || null;
};

//Devuelve los pedidos de un cliente según su correo (para Mi Perfil)
export const obtenerPedidosPorEmail = (email) => {
  const emailLimpio = normalizarEmail(email);
  if (!emailLimpio) return [];
  return obtenerPedidos().filter((p) => normalizarEmail(p.cliente?.email) === emailLimpio);
};

// Combina los pedidos confirmados del backend con los que solo existen en el
// navegador, sin repetir un pedido que ya fue sincronizado (mismo backendId o código).
export const combinarPedidos = (pedidosServidor = [], pedidosLocales = []) => {
  const clavesServidor = new Set();

  pedidosServidor.forEach((pedido) => {
    if (pedido?.backendId != null) clavesServidor.add(`backend:${pedido.backendId}`);
    if (pedido?.id != null) clavesServidor.add(`backend:${pedido.id}`);
    if (pedido?.codigoSeguimiento) {
      clavesServidor.add(`codigo:${limpiarCodigo(pedido.codigoSeguimiento)}`);
    }
  });

  const localesSinDuplicar = pedidosLocales.filter((pedido) => {
    if (!esPedidoLocal(pedido)) return false;
    if (pedido?.backendId != null && clavesServidor.has(`backend:${pedido.backendId}`)) {
      return false;
    }
    if (
      pedido?.codigoSeguimiento &&
      clavesServidor.has(`codigo:${limpiarCodigo(pedido.codigoSeguimiento)}`)
    ) {
      return false;
    }
    return true;
  });

  return [...pedidosServidor, ...localesSinDuplicar];
};

//=====================================================================
//CREATE (Crear)
//=====================================================================

//Guarda un pedido nuevo con su folio, fecha y etapa inicial
//Recibe los datos que arma Checkout.jsx y devuelve el pedido guardado
export const crearPedido = (datos) => {
  if (!datos || !datos.items || datos.items.length === 0) {
    return { ok: false, error: 'El pedido no tiene productos.' };
  }

  const pedidos = obtenerPedidos();

  // Usar el código que viene del checkout si no está repetido
  const codigoRecibido = limpiarCodigo(datos.codigoSeguimiento);
  const codigoLibre = codigoRecibido && !pedidos.some((p) => p.codigoSeguimiento === codigoRecibido);

  const confirmadoEnServidor = datos.confirmadoEnServidor === true;

  const nuevoPedido = {
    ...datos,
    // Un pedido creado con crearPedido() nace como local/pendiente salvo que
    // explícitamente se indique que ya fue confirmado por el backend.
    confirmadoEnServidor,
    origen: datos.origen || (confirmadoEnServidor ? 'backend' : 'local'),
    pendienteSincronizacion: datos.pendienteSincronizacion ?? !confirmadoEnServidor,
    codigoSeguimiento: codigoLibre ? codigoRecibido : generarCodigo(pedidos),
    folio: siguienteFolio(pedidos),
    fecha: new Date().toISOString(),
    etapa: 1,
    estadoNombre: ETAPAS_PEDIDO[1]
  };

  pedidos.unshift(nuevoPedido);
  if (!guardarPedidos(pedidos)) {
    return { ok: false, error: 'No se pudo guardar el pedido. Intente nuevamente.' };
  }

  return { ok: true, pedido: nuevoPedido };
};

//=====================================================================
//UPDATE (Actualizar)
//=====================================================================

//Cambia la etapa de un pedido (1 Recibido → 4 Entregado)
export const actualizarEstadoPedido = (codigo, etapa) => {
  const numEtapa = Number(etapa);
  if (!ETAPAS_PEDIDO[numEtapa]) {
    return { ok: false, error: 'La etapa debe ser un número entre 1 y 4.' };
  }

  const pedidos = obtenerPedidos();
  const indice = pedidos.findIndex((p) => p.codigoSeguimiento === limpiarCodigo(codigo));

  if (indice === -1) {
    return { ok: false, error: 'Pedido no encontrado.' };
  }

  pedidos[indice] = { ...pedidos[indice], etapa: numEtapa, estadoNombre: ETAPAS_PEDIDO[numEtapa] };
  guardarPedidos(pedidos);

  return { ok: true, pedido: pedidos[indice] };
};

// Marca un pedido local como confirmado por el backend antes de eliminarlo.
// Si por algún motivo no se puede borrar del navegador, deja de mostrarse como
// pendiente y no se duplica con el pedido real que ya existe en la API.
export const marcarPedidoSincronizado = (codigo, remoto = {}) => {
  const pedidos = obtenerPedidos();
  const indice = pedidos.findIndex((p) => p.codigoSeguimiento === limpiarCodigo(codigo));

  if (indice === -1) {
    return { ok: false, error: 'Pedido no encontrado.' };
  }

  pedidos[indice] = {
    ...pedidos[indice],
    confirmadoEnServidor: true,
    origen: 'backend',
    pendienteSincronizacion: false,
    backendId: remoto.id ?? pedidos[indice].backendId,
    folio: remoto.folio ?? pedidos[indice].folio,
  };

  if (!guardarPedidos(pedidos)) {
    return { ok: false, error: 'No se pudo actualizar el pedido local.' };
  }

  return { ok: true, pedido: pedidos[indice] };
};

//=====================================================================
//DELETE (Eliminar)
//=====================================================================

//Elimina un pedido por su código de seguimiento
export const eliminarPedido = (codigo) => {
  const pedidos = obtenerPedidos();
  const restantes = pedidos.filter((p) => p.codigoSeguimiento !== limpiarCodigo(codigo));

  if (restantes.length === pedidos.length) {
    return { ok: false, error: 'Pedido no encontrado.' };
  }

  guardarPedidos(restantes);
  return { ok: true };
};
