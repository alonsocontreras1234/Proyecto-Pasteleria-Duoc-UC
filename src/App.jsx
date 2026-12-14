import React, { useState, useEffect, useRef } from 'react'; // <-- Se agrega useEffect aquí
import { Navbar } from './components/Navbar';
import { NuestrosPasteles } from './components/NuestrosPasteles';
import { Historia } from './components/Historia';
import { Noticias } from './components/Noticias';
import { Catalogo } from './components/Catalogo';
import { Seguimiento } from './components/Seguimiento';
import { Perfil } from './components/Perfil';
import { Checkout } from './components/Checkout';
import { Boleta } from './components/Boleta';
import { Footer } from './components/Footer';
import { CarritoModal } from './components/CarritoModal';
import { AdminPanel } from './components/admin/AdminPanel';
import { crearPedido } from './data/pedidosDB';
import { crearPedidoDesdeCarrito, checkoutAVista, esErrorDeConexion } from './services/PedidoService';
import usuarioService from './services/UsuarioService';
import { actualizarUsuario } from './data/db';

const cargarUsuarioInicial = () => {
  const guardado = localStorage.getItem('usuario_mil_sabores');
  if (!guardado) return { usuario: null, aviso: '' };
  try {
    const parsed = JSON.parse(guardado);
    if (parsed?.esInvitado) return { usuario: parsed, aviso: '' };
    if (!usuarioService.tokenVigente()) {
      const tieneTokenGuardado = Boolean(localStorage.getItem('token_mil_sabores'));
      const requiereJwt = Boolean(parsed?.id) || tieneTokenGuardado;
      if (requiereJwt) {
        usuarioService.limpiarSesionLocal();
        return { usuario: null, aviso: 'Tu sesión expiró. Inicia sesión nuevamente.' };
      }
    }
    return { usuario: parsed, aviso: '' };
  } catch {
    usuarioService.limpiarSesionLocal();
    return { usuario: null, aviso: '' };
  }
};

export default function App() {
  // =========================================================
  // ESTADOS PRINCIPALES CON PERSISTENCIA EN LOCALSTORAGE
  // =========================================================
  const [sesionInicial] = useState(cargarUsuarioInicial);
  const [usuario, setUsuario] = useState(sesionInicial.usuario);
  const [avisoSesionExpirada, setAvisoSesionExpirada] = useState(sesionInicial.aviso);
  const sesionValidadaIdRef = useRef(null);

  const [carrito, setCarrito] = useState(() => {
    const guardado = localStorage.getItem('carrito_mil_sabores');
    return guardado ? JSON.parse(guardado) : [];
  });

  // Si al abrir la página ya hay un administrador o vendedor conectado, parte en su panel
  const [vistaActual, setVistaActual] = useState(() =>
    usuario?.rol === 'admin' || usuario?.rol === 'vendedor' ? 'admin' : 'inicio'
  );
  const [showCarritoModal, setShowCarritoModal] = useState(false);
  const [ultimoPedido, setUltimoPedido] = useState(null);

  // Guardar en localStorage cuando cambie la sesión del usuario
  useEffect(() => {
    if (usuario) {
      localStorage.setItem('usuario_mil_sabores', JSON.stringify(usuario));
    } else {
      localStorage.removeItem('usuario_mil_sabores');
    }
  }, [usuario]);

  // Validar y renovar token JWT contra el backend al restaurar sesión real
  useEffect(() => {
    if (!usuario?.id || usuario.esInvitado) {
      sesionValidadaIdRef.current = null;
      return;
    }
    if (sesionValidadaIdRef.current === usuario.id) return;
    sesionValidadaIdRef.current = usuario.id;

    let activo = true;
    usuarioService.renovarSesion().then((res) => {
      if (!activo) return;
      if (res.expirada) {
        setUsuario(null);
        setAvisoSesionExpirada(res.error);
        setVistaActual('inicio');
      } else if (res.ok && res.usuario) {
        setUsuario((prev) =>
          prev
            ? {
                ...res.usuario,
                beneficios: prev.beneficios,
                porcentajeDescuento: prev.porcentajeDescuento,
                tortaGratisDuoc: prev.tortaGratisDuoc,
                tortaCanjeadaAnio: prev.tortaCanjeadaAnio,
              }
            : res.usuario
        );
      }
    });

    return () => {
      activo = false;
    };
  }, [usuario?.id, usuario?.esInvitado]);

  // Escuchar expiración de JWT detectada por los interceptores de Axios
  useEffect(() => {
    const manejarExpiracion = (e) => {
      setUsuario(null);
      setAvisoSesionExpirada(e?.detail?.mensaje || 'Tu sesión expiró. Inicia sesión nuevamente.');
      setVistaActual('inicio');
    };
    window.addEventListener('sesion-expirada', manejarExpiracion);
    return () => window.removeEventListener('sesion-expirada', manejarExpiracion);
  }, []);

  // Guardar en localStorage cuando cambien los productos del carrito
  useEffect(() => {
    localStorage.setItem('carrito_mil_sabores', JSON.stringify(carrito));
  }, [carrito]);

  // =========================================================
  // MANEJADORES DE EVENTOS Y NAVEGACIÓN
  // =========================================================
  // Al iniciar sesión: el administrador o vendedor entra directo a su panel, el cliente al inicio
  const handleLogin = (datos) => {
    setAvisoSesionExpirada('');
    setUsuario(datos);
    setVistaActual(datos?.rol === 'admin' || datos?.rol === 'vendedor' ? 'admin' : 'inicio');
  };

  const handleInvitado = () => { 
    setUsuario({ esInvitado: true, nombre: 'Invitado' }); 
    setVistaActual('inicio'); 
  };

  const handleLogout = () => { 
    usuarioService.logout();
    setUsuario(null); 
    setCarrito([]); 
    setAvisoSesionExpirada('');
    localStorage.removeItem('carrito_mil_sabores');
  };

  // Un mismo producto con distinta dedicatoria se guarda como otra línea del carrito
  // (si es el mismo producto con la misma dedicatoria, solo se suma la cantidad)
  const mismaLinea = (item, producto) =>
    item.id === producto.id && (item.dedicatoria || '').trim() === (producto.dedicatoria || '').trim();

  const agregarAlCarrito = (producto) => {
    const cantidadAgregar = Number(producto.cantidad) || 1;
    const dedicatoria = (producto.dedicatoria || '').trim();

    setCarrito(prev => {
      const existe = prev.find(item => mismaLinea(item, producto));
      if (existe) {
        return prev.map(item =>
          mismaLinea(item, producto)
            ? { ...item, cantidad: (Number(item.cantidad) || 1) + cantidadAgregar }
            : item
        );
      }
      return [...prev, { ...producto, dedicatoria, cantidad: cantidadAgregar }];
    });
  };

  const handleFinalizarPedido = async (datosPedido) => {
    let pedido = null;
    let avisoBackend = '';
    let registradoEnBackend = false;

    // 1. Si hay una sesión real (no invitado), el backend registra la compra
    //    completa en una sola transacción y calcula los montos.
    if (usuario?.id && !usuario.esInvitado) {
      try {
        const respuesta = await crearPedidoDesdeCarrito({
          carrito: datosPedido.items,
          tipoEntrega: datosPedido.tipoEntrega,
          direccionDespacho: datosPedido.cliente.direccion,
          metodoPago: datosPedido.metodoPago || 'EFECTIVO',
          cupon: datosPedido.cupon,
          canjearTortaCumpleanos: datosPedido.canjearTorta,
        });

        registradoEnBackend = true;
        // La boleta usa los montos confirmados por el backend, no los del navegador
        pedido = {
          ...checkoutAVista(respuesta, datosPedido.cliente),
          totalEstimado: datosPedido.totalPagar,
        };
      } catch (error) {
        const status = error?.response?.status;

        // El servidor respondió con un error (sin stock, datos inválidos, sin permiso):
        // no se guarda nada y Checkout muestra el mensaje para que el cliente corrija.
        if (!esErrorDeConexion(error)) {
          const detalle = error?.response?.data;
          const mensajeServidor =
            (typeof detalle === 'string' && detalle) || detalle?.error || detalle?.message;

          if (status === 401) {
            throw new Error('Tu sesión expiró. Cierra sesión, vuelve a entrar y repite el pedido.', { cause: error });
          }
          if (status === 403) {
            throw new Error('El servidor rechazó el pedido porque la cuenta no tiene permiso.', { cause: error });
          }
          throw new Error(mensajeServidor || error?.message || 'No se pudo registrar el pedido.', { cause: error });
        }

        // Backend apagado o sin conexión: el pedido queda pendiente en este navegador
        avisoBackend =
          'No se pudo conectar con el servidor (error de conexión). Verifica que el backend esté disponible.';
      }
    }

    // 2. Invitado o sin conexión: el pedido queda pendiente y guardado solo en
    //    este navegador. Nunca se presenta como confirmado.
    if (!registradoEnBackend) {
      const res = crearPedido({
        ...datosPedido,
        confirmadoEnServidor: false,
        origen: 'local',
        pendienteSincronizacion: true,
        estadoPedido: 'PENDIENTE_SIN_CONEXION',
      });
      if (!res.ok) throw new Error(res.error);
      pedido = res.pedido;

      if (usuario?.esInvitado) {
        avisoBackend =
          'Estás comprando como invitado, por lo que el pedido no se registró en el servidor. Quedó guardado solo en este navegador y pendiente de confirmación. Tus productos siguen en el carrito.';
      } else if (!usuario?.id) {
        avisoBackend =
          'No se pudo registrar en el servidor porque tu sesión no tiene el ID del backend (puede ser una sesión antigua). El pedido quedó pendiente de confirmación y guardado solo en este navegador. Tus productos siguen en el carrito: cierra sesión, vuelve a entrar y repite la compra para confirmarlo.';
      } else if (avisoBackend) {
        avisoBackend = `No se pudo registrar en el servidor: ${avisoBackend} El pedido quedó pendiente de confirmación y guardado solo en este navegador; no se envió a la base de datos. Tus productos siguen en el carrito.`;
      } else {
        avisoBackend =
          'No se pudo conectar con el servidor. El pedido quedó pendiente de confirmación y guardado solo en este navegador; no se envió a la base de datos. Tus productos siguen en el carrito.';
      }

      pedido = {
        ...pedido,
        confirmadoEnServidor: false,
        origen: 'local',
        pendienteSincronizacion: true,
        estadoPedido: 'PENDIENTE_SIN_CONEXION',
      };
    }

    if (avisoBackend) pedido = { ...pedido, avisoBackend };

    setUltimoPedido(pedido);

    // Si canjeó la torta gratis Duoc, se anota el año para que no la pida otra vez
    if (pedido.descuentoTorta > 0 && usuario?.email) {
      const actualizado = actualizarUsuario(usuario.email, { tortaCanjeadaAnio: new Date().getFullYear() });
      if (actualizado.ok) setUsuario(actualizado.usuario);
    }
    // El carrito solo se vacía cuando el backend confirmó el pedido. Si quedó
    // pendiente, se conserva para que el usuario pueda reintentar la compra.
    if (registradoEnBackend) setCarrito([]);
    setVistaActual('boleta');
  };

  // Si no se ha seleccionado sesión ni modo invitado, se muestra el Login/Registro
  if (!usuario) {
    return (
      <div style={{ minHeight: '100vh', display: 'flex', flexDirection: 'column', backgroundColor: 'var(--bg-primary)' }}>
        <main style={{ flex: 1, padding: '20px 0' }}>
          <Perfil usuario={null} onLogin={handleLogin} onInvitado={handleInvitado} avisoSesion={avisoSesionExpirada} />
        </main>
        <Footer />
      </div>
    );
  }

  return (
    <div style={{ minHeight: '100vh', display: 'flex', flexDirection: 'column' }}>
      <Navbar
        usuario={usuario}
        carritoCount={carrito.reduce((acc, item) => acc + (Number(item.cantidad) || 1), 0)}
        onOpenCarrito={() => setShowCarritoModal(true)}
        vistaActual={vistaActual}
        setVistaActual={setVistaActual}
      />

      <main style={{ flex: 1 }}>
        {vistaActual === 'inicio' && (
          <>
            <NuestrosPasteles onAgregarAlCarrito={agregarAlCarrito} />
            <Historia />
            <Noticias />
          </>
        )}

        {vistaActual === 'catalogo' && (
          <Catalogo onAgregarAlCarrito={agregarAlCarrito} />
        )}

        {vistaActual === 'seguimiento' && (
          <Seguimiento ultimoPedido={ultimoPedido} />
        )}

        {vistaActual === 'perfil' && (
          <Perfil usuario={usuario} onLogin={handleLogin} onLogout={handleLogout} />
        )}

        {vistaActual === 'checkout' && (
          <Checkout 
            carrito={carrito} 
            usuario={usuario} 
            onFinalizarPedido={handleFinalizarPedido}
            setVistaActual={setVistaActual}
          />
        )}

        {/* Panel de Administración: para usuarios con rol "admin" o "vendedor" */}
        {vistaActual === 'admin' && (usuario?.rol === 'admin' || usuario?.rol === 'vendedor') && (
          <AdminPanel usuario={usuario} />
        )}

        {vistaActual === 'boleta' && (
          <Boleta 
            pedido={ultimoPedido} 
            setVistaActual={setVistaActual}
          />
        )}
      </main>

      <Footer />

      <CarritoModal
        show={showCarritoModal}
        onClose={() => setShowCarritoModal(false)}
        carrito={carrito}
        onQuitar={(producto) => setCarrito(prev => prev.filter(i => !mismaLinea(i, producto)))}
        onVaciar={() => setCarrito([])}
        setVistaActual={setVistaActual}
      />
    </div>
  );
}