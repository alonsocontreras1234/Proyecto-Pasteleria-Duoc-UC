import { describe, it, expect, vi, beforeEach } from 'vitest';
import http from '../services/http';
import {
  listarPedidos,
  cambiarEstado,
  buscarPedidoEnBackend,
  crearPedidoDesdeCarrito,
  checkoutAVista,
  esErrorDeConexion,
  pedidoAVista,
} from '../services/PedidoService';

vi.mock('../services/http', () => ({
  default: {
    get: vi.fn(),
    post: vi.fn(),
    patch: vi.fn(),
    delete: vi.fn(),
  },
}));

describe('PedidoService - conexión con la API de pedidos', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('Debe listar los pedidos desde GET /api/pedidos', async () => {
    http.get.mockResolvedValueOnce({ data: [{ id: 1 }] });

    const resultado = await listarPedidos();

    expect(http.get).toHaveBeenCalledWith('/api/pedidos');
    expect(resultado).toEqual([{ id: 1 }]);
  });

  it('Debe cambiar el estado con PATCH enviando el estado como query param', async () => {
    http.patch.mockResolvedValueOnce({ data: { id: 1, estado: 'ENTREGADO' } });

    await cambiarEstado(1, 'ENTREGADO');

    expect(http.patch).toHaveBeenCalledWith(
      '/api/pedidos/1/estado',
      null,
      { params: { estado: 'ENTREGADO' } }
    );
  });

  it('Debe adaptar la respuesta del backend al formato de las pantallas', () => {
    const vista = pedidoAVista(
      {
        id: 7,
        estado: 'LISTO_PARA_ENTREGA',
        total: 40500,
        descuentoAplicado: 10,
        direccionDespacho: 'Av. Providencia 1234',
        metodoPago: 'EFECTIVO',
        fechaPedido: '2026-11-16T10:00:00',
        usuario: {
          nombre: 'Marta',
          apellido: 'González',
          rut: '15.345.678-5',
          email: 'marta@correo.cl',
        },
      },
      [
        {
          producto: { nombre: 'Torta Mil Hojas Manjar' },
          dedicatoria: 'Feliz cumpleaños',
          cantidad: 2,
          precioUnitario: 22500,
          subtotal: 45000,
        },
      ]
    );

    expect(vista.codigoSeguimiento).toBe('PED-0007');
    expect(vista.etapa).toBe(3);
    expect(vista.cliente.nombre).toBe('Marta González');
    expect(vista.totalPagar).toBe(40500);
    expect(vista.items[0]).toEqual({
      nombre: 'Torta Mil Hojas Manjar',
      dedicatoria: 'Feliz cumpleaños',
      cantidad: 2,
      precio: 22500,
      subtotal: 45000,
    });
  });

  it('Debe buscar un pedido por ID numérico o por código PED-0007', async () => {
    http.get
      .mockResolvedValueOnce({ data: { id: 7 } })
      .mockResolvedValueOnce({ data: [] });

    const resultado = await buscarPedidoEnBackend('PED-0007');

    expect(http.get).toHaveBeenNthCalledWith(1, '/api/pedidos/7');
    expect(resultado.codigoSeguimiento).toBe('PED-0007');
  });

  it('No debe consultar el backend si el texto no es un ID', async () => {
    const resultado = await buscarPedidoEnBackend('PMS-2026-1234');

    expect(resultado).toBeNull();
    expect(http.get).not.toHaveBeenCalled();
  });

  it('Debe enviar todo el carrito al checkout atómico /api/v1/pedidos/checkout', async () => {
    http.get.mockResolvedValueOnce({
      data: [
        { id: 5, nombre: 'Torta Cuadrada de Chocolate', stock: 10 },
        { id: 9, nombre: 'Empanada de Manzana', stock: 10 },
      ],
    });
    http.post.mockResolvedValueOnce({ data: { pedidoId: 21, total: 93000 } });

    const resultado = await crearPedidoDesdeCarrito({
      carrito: [
        { nombre: 'torta cuadrada de chocolate', cantidad: 2, dedicatoria: ' Feliz cumpleaños ' },
        { nombre: 'EMPANADA DE MANZANA', cantidad: 1 },
      ],
      tipoEntrega: 'despacho',
      direccionDespacho: 'Av. Siempre Viva 123',
      metodoPago: 'efectivo',
      cupon: 'FELICES50',
    });

    expect(http.get).toHaveBeenNthCalledWith(1, '/api/v1/productos');
    // Una sola llamada: cabecera, líneas y stock se guardan juntos en el backend
    expect(http.post).toHaveBeenCalledTimes(1);
    expect(http.post).toHaveBeenCalledWith('/api/v1/pedidos/checkout', {
      tipoEntrega: 'DESPACHO',
      direccionDespacho: 'Av. Siempre Viva 123',
      metodoPago: 'EFECTIVO',
      cupon: 'FELICES50',
      canjearTortaCumpleanos: false,
      items: [
        { productoId: 5, cantidad: 2, dedicatoria: 'Feliz cumpleaños' },
        { productoId: 9, cantidad: 1, dedicatoria: null },
      ],
    });
    expect(resultado.total).toBe(93000);
  });

  it('No debe enviar precios, porcentajes ni totales aunque el navegador los tenga', async () => {
    http.get.mockResolvedValueOnce({
      data: [{ id: 5, codigo: 'TC001', nombre: 'Torta Cuadrada de Chocolate', stock: 10 }],
    });
    http.post.mockResolvedValueOnce({ data: { pedidoId: 22 } });

    // Datos manipulados: precio $1, 90 % de descuento y total $1
    await crearPedidoDesdeCarrito({
      carrito: [{ codigo: 'TC001', nombre: 'x', cantidad: 1, precio: 1, subtotal: 1 }],
      tipoEntrega: 'retiro',
      metodoPago: 'TARJETA',
      descuentoAplicado: 90,
      porcentajeDescuento: 90,
      totalPagar: 1,
    });

    const enviado = http.post.mock.calls[0][1];
    const texto = JSON.stringify(enviado);
    expect(texto).not.toMatch(/precio|descuento|total|subtotal|porcentaje/i);
    expect(enviado.tipoEntrega).toBe('RETIRO');
    expect(enviado.direccionDespacho).toBeNull();
  });

  it('Debe avisar qué productos del carrito faltan en el catálogo del backend', async () => {
    http.get.mockResolvedValueOnce({
      data: [{ id: 1, nombre: 'Torta Mil Hojas Manjar' }],
    });

    const promesa = crearPedidoDesdeCarrito({
      carrito: [{ nombre: 'Torta Cuadrada de Chocolate', cantidad: 1 }],
      direccionDespacho: 'Av. Providencia 1234',
      metodoPago: 'EFECTIVO',
    });

    await expect(promesa).rejects.toThrow(/Torta Cuadrada de Chocolate/);
    // Es un error de datos, no de conexión: no se guarda como pedido offline
    await expect(promesa.catch((e) => esErrorDeConexion(e))).resolves.toBe(false);
    expect(http.post).not.toHaveBeenCalled();
  });

  it('Debe priorizar el código del producto sobre el nombre', async () => {
    http.get.mockResolvedValueOnce({
      data: [
        { id: 5, codigo: 'TC001', nombre: 'Torta Cuadrada de Chocolate', stock: 10 },
        { id: 8, codigo: 'TC009', nombre: 'Torta Cuadrada de Chocolate', stock: 10 },
      ],
    });
    http.post.mockResolvedValueOnce({ data: { pedidoId: 30 } });

    await crearPedidoDesdeCarrito({
      carrito: [{ codigo: 'tc001', nombre: 'otro nombre', cantidad: 1 }],
      direccionDespacho: 'Av. Providencia 1234',
      metodoPago: 'EFECTIVO',
    });

    expect(http.post.mock.calls[0][1].items).toEqual([
      { productoId: 5, cantidad: 1, dedicatoria: null },
    ]);
  });

  it('No debe llamar al checkout si el catálogo muestra stock insuficiente', async () => {
    http.get.mockResolvedValueOnce({
      data: [{ id: 5, codigo: 'TC001', nombre: 'Torta Cuadrada de Chocolate', stock: 1 }],
    });

    await expect(
      crearPedidoDesdeCarrito({
        carrito: [{ codigo: 'TC001', nombre: 'Torta Cuadrada de Chocolate', cantidad: 2 }],
        direccionDespacho: 'Av. Providencia 1234',
        metodoPago: 'EFECTIVO',
      })
    ).rejects.toThrow(/Sin stock/);

    expect(http.post).not.toHaveBeenCalled();
  });

  it('Debe propagar el 409 del servidor cuando el stock cambió (no queda nada que borrar)', async () => {
    http.get.mockResolvedValueOnce({
      data: [{ id: 5, codigo: 'TC001', nombre: 'Torta Cuadrada de Chocolate', stock: 10 }],
    });
    const error409 = { response: { status: 409, data: { error: 'Stock insuficiente de Torta' } } };
    http.post.mockRejectedValueOnce(error409);

    await expect(
      crearPedidoDesdeCarrito({
        carrito: [{ codigo: 'TC001', nombre: 'Torta Cuadrada de Chocolate', cantidad: 1 }],
        direccionDespacho: 'Av. Providencia 1234',
        metodoPago: 'EFECTIVO',
      })
    ).rejects.toMatchObject({ response: { status: 409 } });

    expect(esErrorDeConexion(error409)).toBe(false);
    // El backend hace rollback: el frontend ya no borra cabeceras a mano
    expect(http.delete).not.toHaveBeenCalled();
  });

  it('Solo un error sin respuesta del servidor cuenta como error de conexión', () => {
    expect(esErrorDeConexion({ message: 'Network Error' })).toBe(true);
    expect(esErrorDeConexion({ response: { status: 400 } })).toBe(false);
  });

  it('checkoutAVista usa los montos del backend y deriva neto + IVA = total', () => {
    const vista = checkoutAVista(
      {
        pedidoId: 12,
        codigoSeguimiento: 'PED-0012',
        estado: 'PENDIENTE',
        tipoEntrega: 'DESPACHO',
        direccionDespacho: 'Los Aromos 45',
        subtotal: 64480,
        porcentajeDescuento: 50,
        descuentoMonto: 32240,
        descuentoTorta: 0,
        costoDespacho: 2500,
        total: 34740,
        lineas: [{ productoId: 2, nombre: 'Selva Negra', cantidad: 2, precioUnitario: 24990, subtotal: 49980 }],
      },
      { nombre: 'Marta', rut: '15.345.678-K' }
    );

    expect(vista.confirmadoEnServidor).toBe(true);
    expect(vista.totalPagar).toBe(34740);
    expect(vista.montoNeto + vista.iva).toBe(34740);
    expect(vista.folio).toBe(12);
    expect(vista.cliente).toMatchObject({ nombre: 'Marta', direccion: 'Los Aromos 45' });
    expect(vista.items[0]).toMatchObject({ nombre: 'Selva Negra', precio: 24990, subtotal: 49980 });
  });
});
