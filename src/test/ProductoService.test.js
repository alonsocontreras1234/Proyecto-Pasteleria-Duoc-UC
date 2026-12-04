import { describe, it, expect, vi, beforeEach } from 'vitest';
import http from '../services/http';
import { listarProductos, obtenerProductos } from '../services/ProductoService';

vi.mock('../services/http', () => ({
  default: {
    get: vi.fn(),
  },
}));

describe('ProductoService - ruta /api/v1 y origen de los datos', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
  });

  it('Debe consultar el catálogo en /api/v1/productos y marcar origen backend', async () => {
    http.get.mockResolvedValueOnce({
      data: [
        {
          id: 1,
          codigo: 'TC001',
          nombre: 'Torta Cuadrada de Chocolate',
          precio: 45000,
          stock: 10,
          categoria: 'cuadradas',
        },
      ],
    });

    const productos = await listarProductos();

    expect(http.get).toHaveBeenCalledWith('/api/v1/productos');
    expect(productos).toHaveLength(1);
    expect(productos[0].origen).toBe('backend');
  });

  it('Debe marcar origen local cuando la API falla y se usa el respaldo', async () => {
    http.get.mockRejectedValueOnce(new Error('Network Error'));

    const productos = await obtenerProductos();

    expect(productos.length).toBeGreaterThan(0);
    expect(productos.every((producto) => producto.origen === 'local')).toBe(true);
  });
});
