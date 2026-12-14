import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import App from '../App';

// El catálogo se lee desde una API falsa en memoria para no depender de Spring Boot.
vi.mock('../services/ProductoService', async (importOriginal) => {
  const real = await importOriginal();
  const { usar } = await import('./apiProductosFalsa');
  return { ...real, ...usar(real) };
});

// Se controla el registro del pedido para simular un fallo de red.
const mocks = vi.hoisted(() => ({ crearPedidoDesdeCarrito: vi.fn() }));

vi.mock('../services/PedidoService', async (importOriginal) => {
  const real = await importOriginal();
  return {
    ...real,
    crearPedidoDesdeCarrito: mocks.crearPedidoDesdeCarrito,
  };
});

const usuarioConBackend = {
  id: 42,
  nombre: 'Cliente de Prueba',
  email: 'cliente.prueba@duocuc.cl',
  rut: '22.163.627-9',
  telefono: '+56 9 1111 2222',
  direccion: 'Av. Providencia 1234',
  esInvitado: false,
};

// Token de prueba vigente (1 hora). Sin él, la app pide login porque la sesión
// con ID del backend requiere un JWT válido al recargar
const crearTokenVigente = () => {
  const base64 = (obj) => btoa(JSON.stringify(obj)).replace(/=+$/, '');
  const payload = { sub: 'cliente.prueba@duocuc.cl', exp: Math.floor(Date.now() / 1000) + 3600 };
  return `${base64({ alg: 'HS256' })}.${base64(payload)}.firma`;
};

const carrito = [
  {
    id: 1,
    codigo: 'TC001',
    nombre: 'Torta Cuadrada de Chocolate',
    precio: 45000,
    cantidad: 1,
    dedicatoria: '',
  },
];

describe('Compra sin conexión con el backend', () => {
  beforeEach(() => {
    localStorage.clear();
    mocks.crearPedidoDesdeCarrito.mockReset();
  });

  it('Debe avisar el fallo de red y no emitir una boleta oficial confirmada', async () => {
    mocks.crearPedidoDesdeCarrito.mockRejectedValue(new Error('Network Error'));

    localStorage.setItem('usuario_mil_sabores', JSON.stringify(usuarioConBackend));
    localStorage.setItem('token_mil_sabores', crearTokenVigente());
    localStorage.setItem('carrito_mil_sabores', JSON.stringify(carrito));

    render(<App />);

    fireEvent.click(screen.getByTitle('Ver carrito de compras'));
    fireEvent.click(screen.getByRole('button', { name: /Ir a Pagar/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Confirmar y Pagar Pedido' }));

    // a) Se notifica el error de conexión al usuario.
    expect(
      await screen.findByText(/No se pudo registrar en el servidor/i)
    ).toBeInTheDocument();
    expect(screen.getByText(/error de conexión/i)).toBeInTheDocument();
    expect(screen.getByText(/no se envió a la base de datos/i)).toBeInTheDocument();

    // b) No se presenta como compra confirmada ni se emite la boleta oficial.
    expect(screen.queryByText('Comprobante Oficial de Compra')).not.toBeInTheDocument();
    expect(screen.getByText('Comprobante Pendiente de Confirmación')).toBeInTheDocument();
    expect(
      screen.getByText(/SIN VALIDEZ OFICIAL NI REGISTRO EN EL SERVIDOR/i)
    ).toBeInTheDocument();

    // El carrito se conserva para que el usuario pueda reintentar la compra.
    await waitFor(() => {
      expect(JSON.parse(localStorage.getItem('carrito_mil_sabores'))).toHaveLength(1);
    });

    // El pedido queda marcado como local y pendiente de sincronización.
    const pedidos = JSON.parse(localStorage.getItem('pedidos_mil_sabores'));
    expect(pedidos).toHaveLength(1);
    expect(pedidos[0]).toMatchObject({
      confirmadoEnServidor: false,
      origen: 'local',
      pendienteSincronizacion: true,
      estadoPedido: 'PENDIENTE_SIN_CONEXION',
    });
  });
});
