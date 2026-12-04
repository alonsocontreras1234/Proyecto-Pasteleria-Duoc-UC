import http from './http';
import { productos as PRODUCTOS_LOCALES } from '../data/productos';
import { obtenerProductos as obtenerLocales } from '../data/productosDB';

/**
 * Servicio de comunicación con la API de Productos del backend Spring Boot.
 * Endpoints utilizados (versión estándar /api/v1):
 *   GET    /api/v1/productos
 *   POST   /api/v1/productos       (ADMIN o VENDEDOR)
 *   PUT    /api/v1/productos/{id}  (ADMIN o VENDEDOR)
 *   DELETE /api/v1/productos/{id}  (ADMIN o VENDEDOR)
 */

const PRODUCTOS = '/api/v1/productos';

// Nombre visible de cada categoría. En la base de datos se guarda el id (ej: "cuadradas").
export const CATEGORIAS = [
  { id: 'cuadradas', nombre: 'Tortas Cuadradas' },
  { id: 'circulares', nombre: 'Tortas Circulares' },
  { id: 'postres', nombre: 'Postres' },
  { id: 'sin-azucar', nombre: 'Sin Azúcar' },
  { id: 'tradicional', nombre: 'Tradicional' },
  { id: 'sin-gluten', nombre: 'Sin Gluten' },
  { id: 'vegana', nombre: 'Veganas' },
  { id: 'especiales', nombre: 'Especiales' },
];

const nombreCategoria = (id) => CATEGORIAS.find((c) => c.id === id)?.nombre || id || '';

// Busca el mismo producto en data/productos.js para reutilizar su imagen y receta
const productoLocal = (codigo) =>
  PRODUCTOS_LOCALES.find(
    (p) => p.codigo.toUpperCase() === String(codigo || '').toUpperCase()
  );

/**
 * Convierte un producto del backend al formato que usan las pantallas.
 * Soporta tanto "imagen" (@JsonProperty en Producto.java) como "imagenUrl".
 */
export const productoAVista = (producto) => {
  const local = productoLocal(producto?.codigo);
  return {
    id: producto?.id,
    codigo: producto?.codigo || '',
    nombre: producto?.nombre || '',
    descripcion: producto?.descripcion || '',
    precio: Number(producto?.precio) || 0,
    stock: Number(producto?.stock) || 0,
    categoria: producto?.categoria || '',
    categoriaNombre: nombreCategoria(producto?.categoria),
    imagen: producto?.imagen || producto?.imagenUrl || local?.imagen || '',
    receta: local?.receta,
  };
};

/**
 * Convierte los datos del formulario al formato que espera el backend.
 */
export const vistaAProducto = (datos) => ({
  codigo: String(datos.codigo || '').trim().toUpperCase(),
  nombre: String(datos.nombre || '').trim(),
  descripcion: String(datos.descripcion || '').trim(),
  precio: Number(datos.precio),
  stock: Number(datos.stock),
  categoria: datos.categoria,
  imagenUrl: String(datos.imagen || '').trim(),
});

// Saca el mensaje de error que envía el backend (texto plano o { error })
export const mensajeDeError = (error, porDefecto) => {
  const data = error?.response?.data;
  if (typeof data === 'string' && data.trim()) return data;
  if (data?.error) return data.error;
  if (error?.response?.status === 401 || error?.response?.status === 403) {
    return 'No tienes permiso para esta acción. Inicia sesión con una cuenta autorizada.';
  }
  if (!error?.response) {
    return 'No se pudo conectar con el backend. Verifica que Spring Boot esté corriendo.';
  }
  return porDefecto;
};

// ---------------------------------------------------------------------------
// Llamadas a la API
// ---------------------------------------------------------------------------

/**
 * Marca el origen de cada producto para que la interfaz pueda distinguir
 * datos reales del servidor ("backend") de un respaldo local ("local").
 */
export const conOrigen = (lista, origen) =>
  (lista || []).map((producto) => ({ ...producto, origen }));

export const listarProductos = async () =>
  conOrigen((await http.get(PRODUCTOS)).data.map(productoAVista), 'backend');

// Consulta el catálogo desde el backend con respaldo local si el servidor está apagado.
// El respaldo se marca con origen: 'local' para que nunca se confunda con datos del servidor.
export const obtenerProductos = async () => {
  try {
    return await listarProductos();
  } catch {
    console.warn('Usando datos locales (Backend apagado o en test)');
    return conOrigen(obtenerLocales(), 'local');
  }
};

export const crearProducto = async (datos) =>
  productoAVista((await http.post(PRODUCTOS, vistaAProducto(datos))).data);

export const actualizarProducto = async (id, datos) =>
  productoAVista((await http.put(`${PRODUCTOS}/${id}`, vistaAProducto(datos))).data);

export const eliminarProducto = async (id) => {
  await http.delete(`${PRODUCTOS}/${id}`);
};
