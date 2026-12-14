import { render, screen } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';
import { Boleta } from '../components/Boleta';
import { Checkout } from '../components/Checkout';
import { checkoutAVista } from '../services/PedidoService';

// Respuesta del backend para Marta: 2 Selva Negra + 1 Pie de Limón, 50 % por edad, despacho
const respuestaBackend = {
  pedidoId: 12,
  codigoSeguimiento: 'PED-0012',
  estado: 'PENDIENTE',
  fecha: '2026-12-14T10:00:00',
  tipoEntrega: 'DESPACHO',
  direccionDespacho: 'Los Aromos 45, Ñuñoa',
  metodoPago: 'TARJETA',
  subtotal: 64480,
  descuentoTorta: 0,
  porcentajeDescuento: 50,
  descuentoMonto: 32240,
  costoDespacho: 2500,
  total: 34740,
  lineas: [
    { productoId: 2, nombre: 'Torta Selva Negra', cantidad: 2, precioUnitario: 24990, subtotal: 49980 },
    { productoId: 3, nombre: 'Pie de Limón', cantidad: 1, precioUnitario: 14500, subtotal: 14500 },
  ],
};

const cliente = { nombre: 'Marta González', rut: '15.345.678-K', email: 'marta@gmail.com', telefono: '' };

describe('Boleta - total confirmado por el backend', () => {
  it('Debe mostrar el mismo total que devolvió el checkout del backend', () => {
    const pedido = checkoutAVista(respuestaBackend, cliente);

    render(<Boleta pedido={pedido} setVistaActual={vi.fn()} />);

    expect(screen.getByText('$34.740')).toBeInTheDocument();
    expect(screen.getByText('$64.480')).toBeInTheDocument();
    expect(screen.getByText('-$32.240')).toBeInTheDocument();
    expect(screen.getByText('Total confirmado por el servidor.')).toBeInTheDocument();
    expect(screen.getByText('PED-0012')).toBeInTheDocument();
  });

  it('Neto + IVA de la boleta debe sumar el total del backend', () => {
    const pedido = checkoutAVista(respuestaBackend, cliente);
    expect(pedido.montoNeto + pedido.iva).toBe(respuestaBackend.total);
  });

  it('Debe avisar si el servidor cobró distinto a lo estimado en el checkout', () => {
    // El navegador había estimado $1 (por ejemplo, con un descuento manipulado)
    const pedido = { ...checkoutAVista(respuestaBackend, cliente), totalEstimado: 1 };

    render(<Boleta pedido={pedido} setVistaActual={vi.fn()} />);

    expect(screen.getByRole('status')).toHaveTextContent(/El servidor ajustó el total/);
  });

  it('No debe mostrar aviso de ajuste si el checkout y el backend coinciden', () => {
    const pedido = { ...checkoutAVista(respuestaBackend, cliente), totalEstimado: 34740 };

    render(<Boleta pedido={pedido} setVistaActual={vi.fn()} />);

    expect(screen.queryByRole('status')).not.toBeInTheDocument();
  });

  it('Un pedido guardado solo en el navegador indica que no está confirmado', () => {
    const pedidoLocal = {
      cliente,
      items: [{ nombre: 'Pie de Limón', cantidad: 1, precio: 14500 }],
      subtotal: 14500,
      descuentoMonto: 0,
      costoDespacho: 0,
      montoNeto: 12185,
      iva: 2315,
      totalPagar: 14500,
      codigoSeguimiento: 'PMS-2026-1234',
      folio: 1,
      fecha: '2026-12-14T10:00:00',
    };

    render(<Boleta pedido={pedidoLocal} setVistaActual={vi.fn()} />);

    expect(screen.getByText(/Total no confirmado por el servidor/)).toBeInTheDocument();
  });
});

describe('Checkout - sin datos personales de ejemplo', () => {
  it('Los campos quedan vacíos si la cuenta no tiene esos datos', () => {
    const carrito = [{ id: 3, codigo: 'PAS-001', nombre: 'Pie de Limón', precio: 14500, cantidad: 1 }];

    render(<Checkout carrito={carrito} usuario={{ esInvitado: true }} onFinalizarPedido={vi.fn()} setVistaActual={vi.fn()} />);

    const html = document.body.innerHTML;
    expect(html).not.toMatch(/Magdalena Zúñiga|22\.163\.627-9|magd\.zuniga@duocuc\.cl|2882 1422/);
    expect(screen.getByText(/Total estimado/)).toBeInTheDocument();
  });
});
