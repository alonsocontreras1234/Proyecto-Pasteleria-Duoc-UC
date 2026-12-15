import { useEffect, useState } from 'react';
import usuarioService from '../services/UsuarioService';
import { actualizarUsuario } from '../data/db';
import {
  obtenerPedidosPorEmail,
  eliminarPedido,
  combinarPedidos,
  esPedidoLocal,
  marcarPedidoSincronizado,
} from '../data/pedidosDB';
import { listarPedidosDeUsuarioConDetalles, crearPedidoDesdeCarrito } from '../services/PedidoService';
import { calcularBeneficios } from '../utils/validations';

export const Perfil = ({ usuario, onLogin, onLogout, onInvitado, avisoSesion = '' }) => {
  const [modo, setModo] = useState(avisoSesion ? 'login' : 'registro'); // 'registro' | 'login'
  const [ultimoAvisoSesion, setUltimoAvisoSesion] = useState(avisoSesion);
  const [pestana, setPestana] = useState('datos'); // 'datos' | 'pedidos' | 'historial'

  if (avisoSesion !== ultimoAvisoSesion) {
    setUltimoAvisoSesion(avisoSesion);
    if (avisoSesion) setModo('login');
  }

  // Estados para Registro e Iniciar Sesión
  const [rut, setRut] = useState('');
  const [nombre, setNombre] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [fechaNacimiento, setFechaNacimiento] = useState('');
  const [codigoPromo, setCodigoPromo] = useState('');

  // Mensajes de retroalimentación
  const [errorMensaje, setErrorMensaje] = useState('');
  const [mensajeExito, setMensajeExito] = useState('');

  // Estados para Edición de Información Personal
  const [editNombre, setEditNombre] = useState(usuario?.nombre || '');
  const [editTelefono, setEditTelefono] = useState(usuario?.telefono || '');
  const [editDireccion, setEditDireccion] = useState(usuario?.direccion || '');
  const [passActual, setPassActual] = useState('');
  const [passNueva, setPassNueva] = useState('');

  // Pedidos del usuario obtenidos desde el backend Spring Boot
  const [pedidosServidor, setPedidosServidor] = useState([]);

  // Sincronización manual de pedidos guardados solo en el navegador
  const [sincronizando, setSincronizando] = useState('');
  const [avisoSync, setAvisoSync] = useState(null);

  useEffect(() => {
    let activo = true;

    if (!usuario?.id || usuario.esInvitado) {
      return undefined;
    }

    const cargarPedidos = async () => {
      try {
        const pedidos = await listarPedidosDeUsuarioConDetalles(usuario.id);
        if (activo) setPedidosServidor(pedidos);
      } catch {
        // Si el backend no está disponible se muestran solo los pedidos locales.
      }
    };

    cargarPedidos();
    return () => {
      activo = false;
    };
  }, [usuario?.id, usuario?.esInvitado]);

  // Sube al backend un pedido que quedó guardado solo en este navegador.
  const handleSincronizar = async (pedidoLocal) => {
    if (!usuario?.id || sincronizando) return;

    setSincronizando(pedidoLocal.codigoSeguimiento);
    setAvisoSync(null);

    try {
      // El backend recalcula precios y descuentos; solo se envía lo que compró
      const remoto = await crearPedidoDesdeCarrito({
        carrito: pedidoLocal.items || [],
        tipoEntrega: pedidoLocal.tipoEntrega || 'despacho',
        direccionDespacho: pedidoLocal.cliente?.direccion || 'Sin dirección registrada',
        metodoPago: pedidoLocal.metodoPago || 'EFECTIVO',
        cupon: pedidoLocal.cupon || '',
      });

      // Se marca como confirmado antes de borrar el respaldo local. Si el
      // borrado fallara, combinarPedidos ya no lo mostrará como pendiente ni
      // lo duplicará con el pedido real de la API.
      marcarPedidoSincronizado(pedidoLocal.codigoSeguimiento, { id: remoto.pedidoId, folio: remoto.pedidoId });
      eliminarPedido(pedidoLocal.codigoSeguimiento);
      const actualizados = await listarPedidosDeUsuarioConDetalles(usuario.id);
      setPedidosServidor(actualizados);
      setAvisoSync({
        tipo: 'ok',
        texto: `Pedido enviado al servidor como ${remoto.codigoSeguimiento}.`,
      });
    } catch (err) {
      const detalle = err?.response?.data;
      setAvisoSync({
        tipo: 'error',
        texto:
          detalle?.error ||
          detalle?.message ||
          err?.message ||
          'No se pudo enviar el pedido al servidor.',
      });
    } finally {
      setSincronizando('');
    }
  };

  const enriquecerConBeneficios = async (usuarioBase, cuponOpcional = '') => {
    const local = calcularBeneficios({
      fechaNacimiento: usuarioBase?.fechaNacimiento || fechaNacimiento,
      email: usuarioBase?.email || email,
      codigoPromo: cuponOpcional
    });

    if (usuarioBase?.id) {
      const remoto = await usuarioService.obtenerBeneficios(usuarioBase.id, cuponOpcional);
      if (remoto) {
        const porcentajeDescuento = remoto.descuentoPorcentaje ?? local.porcentajeDescuento;
        const tortaGratisDuoc =
          typeof remoto.beneficioDuocCumpleanos === 'string' &&
          remoto.beneficioDuocCumpleanos.toLowerCase().includes('gratis');
        const beneficios = [];
        if (porcentajeDescuento > 0 && remoto.motivoDescuento) {
          beneficios.push(remoto.motivoDescuento);
        }
        if (tortaGratisDuoc) {
          beneficios.push(remoto.beneficioDuocCumpleanos);
        }
        return {
          ...usuarioBase,
          rol: (usuarioBase.rol || 'cliente').toLowerCase(),
          porcentajeDescuento,
          tortaGratisDuoc,
          beneficios
        };
      }
    }

    return {
      ...usuarioBase,
      rol: (usuarioBase?.rol || 'cliente').toLowerCase(),
      porcentajeDescuento: usuarioBase?.porcentajeDescuento ?? local.porcentajeDescuento,
      tortaGratisDuoc: usuarioBase?.tortaGratisDuoc ?? local.tortaGratisDuoc,
      beneficios: usuarioBase?.beneficios ?? local.detalles
    };
  };

  const handleSubmitAuth = async (e) => {
    e.preventDefault();
    setErrorMensaje('');
    setMensajeExito('');

    if (modo === 'registro') {
      const partesNombre = nombre.trim().split(' ');
      const primerNombre = partesNombre[0] || 'Usuario';
      const apellidoIngresado = partesNombre.slice(1).join(' ') || 'SinApellido';

      const res = await usuarioService.registrar({
        rut,
        nombre: primerNombre,
        apellido: apellidoIngresado,
        email,
        password,
        fechaNacimiento,
        telefono: '+56900000000'
      });

      if (!res.ok) {
        setErrorMensaje(res.error);
        return;
      }

      // Emitir sesión con token JWT si el backend está disponible
      const loginAuto = await usuarioService.login(email, password);
      const usuarioBase = loginAuto.ok ? loginAuto.usuario : res.usuario;
      const usuarioFinal = await enriquecerConBeneficios(usuarioBase, codigoPromo);
      onLogin(usuarioFinal);
    } else {
      const res = await usuarioService.login(email, password);
      if (!res.ok) {
        setErrorMensaje(res.error);
        return;
      }
      const usuarioFinal = await enriquecerConBeneficios(res.usuario, '');
      onLogin(usuarioFinal);
    }
  };

  const handleGuardarDatos = async (e) => {
    e.preventDefault();
    setErrorMensaje('');
    setMensajeExito('');

    const partesNombre = editNombre.trim().split(' ');
    const primerNombre = partesNombre[0] || usuario?.nombre || 'Usuario';
    const apellidoEditado =
      partesNombre.length > 1 ? partesNombre.slice(1).join(' ') : (usuario?.apellido || 'SinApellido');

    const cambios = {
      nombre: primerNombre,
      apellido: apellidoEditado,
      telefono: editTelefono,
      direccion: editDireccion
    };

    if (passNueva) {
      if (passNueva.length < 6) {
        setErrorMensaje('La nueva contraseña debe tener al menos 6 caracteres.');
        return;
      }
      cambios.password = passNueva;
    }

    if (usuario?.id) {
      const res = await usuarioService.actualizar(usuario.id, cambios);
      if (!res.ok) {
        setErrorMensaje(res.error);
        return;
      }
      setMensajeExito('Datos actualizados correctamente.');
      onLogin({ ...usuario, ...res.usuario, direccion: editDireccion, rol: (res.usuario.rol || usuario.rol || 'cliente').toLowerCase() });
    } else {
      const res = actualizarUsuario(usuario.email, { ...cambios, nombre: editNombre });
      if (!res.ok) {
        setErrorMensaje(res.error);
        return;
      }
      setMensajeExito('Datos actualizados correctamente.');
      onLogin(res.usuario);
    }

    setPassActual('');
    setPassNueva('');
  };

  // VISTA DE PERFIL AUTENTICADO (CUANDO TIENE UNA CUENTA REGISTRADA)
  if (usuario && !usuario.esInvitado) {
    // Pedidos confirmados por el backend + pedidos que solo existen en el
    // navegador. combinarPedidos evita duplicados si ya fueron sincronizados.
    const pedidosLocales = obtenerPedidosPorEmail(usuario.email).filter(esPedidoLocal);
    const misPedidos = combinarPedidos(pedidosServidor, pedidosLocales);
    const pedidosEnCamino = misPedidos.filter(p => p.etapa < 4 && p.estado !== 'CANCELADO');

    // Tarjeta de un pedido (se usa en "Pedidos en Camino" y en "Historial")
    const tarjetaPedido = (p) => (
      <div
        key={p.backendId ?? p.id ?? p.codigoSeguimiento}
        className="box-vacio-perfil"
        style={{ textAlign: 'left', marginBottom: '12px' }}
      >
        <strong>Boleta N.º {String(p.folio).padStart(6, '0')}</strong> · Código: <strong>{p.codigoSeguimiento}</strong>
        <div>Fecha: {new Date(p.fecha).toLocaleDateString('es-CL')} · Estado: {p.estadoNombre}</div>
        <div>Productos: {p.items.length > 0 ? p.items.map(it => `${it.cantidad}x ${it.nombre}`).join(', ') : 'Sin detalle registrado'}</div>
        <div>Total pagado: <strong>${p.totalPagar.toLocaleString('es-CL')}</strong></div>
        {esPedidoLocal(p) && (
          <div style={{ marginTop: '10px', display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
            <span
              style={{
                fontSize: '11px',
                backgroundColor: '#fcf8e3',
                border: '1px solid #f0c36d',
                color: '#7a5b00',
                padding: '2px 8px',
                borderRadius: '10px',
                fontWeight: 'bold'
              }}
            >
              Pendiente de sincronización / Local
            </span>
            <button
              type="button"
              className="btn-rastrear-exact"
              style={{ padding: '4px 12px', fontSize: '11px' }}
              onClick={() => handleSincronizar(p)}
              disabled={sincronizando === p.codigoSeguimiento}
            >
              {sincronizando === p.codigoSeguimiento ? 'Enviando...' : 'Enviar al servidor'}
            </button>
          </div>
        )}
      </div>
    );

    return (
      <section className="main-container">
        {/* ENCABEZADO PRINCIPAL DE LA SECCIÓN */}
        <div className="perfil-header-exact">
          <h2 className="titulo-perfil-script">Mi Cuenta y Compras</h2>
          <p className="subtitulo-perfil">
            Gestiona tu información personal, revisa tu carrito activo, haz seguimiento a tus envíos en tránsito y consulta tu historial.
          </p>
        </div>

        {/* LAYOUT DE 2 COLUMNAS (SIDEBAR + CONTENIDO) */}
        <div className="perfil-dashboard-grid">
          
          {/* COLUMNA IZQUIERDA: TARJETA DE PERFIL Y PESTAÑAS */}
          <div className="card-perfil-sidebar">
            <div className="avatar-circle-exact">👤</div>
            <h3 className="user-nombre-script">{usuario.nombre}</h3>
            <span className="badge-cliente-aniversario">Cliente Aniversario</span>
            <p className="user-email-text">{usuario.email}</p>
            <p style={{ fontSize: '12px', color: '#777', margin: '4px 0' }}>RUT: {usuario.rut}</p>

            {/* Listado de Beneficios y Descuentos Activos */}
            {usuario.beneficios && usuario.beneficios.length > 0 && (
              <div style={{ marginTop: '12px', padding: '10px', backgroundColor: '#eafaf1', borderRadius: '6px', textAlign: 'left', border: '1px solid #c3e6cb' }}>
                <strong style={{ color: '#1e8449', fontSize: '12px', display: 'block', marginBottom: '4px' }}>
                  🎉 Beneficios Activos:
                </strong>
                <ul style={{ margin: 0, paddingLeft: '16px', fontSize: '11px', color: '#155724' }}>
                  {usuario.beneficios.map((b, i) => (
                    <li key={i}>{b}</li>
                  ))}
                </ul>
              </div>
            )}

            <nav className="perfil-tabs-list" style={{ marginTop: '16px' }}>
              <button
                type="button"
                className={`btn-perfil-tab ${pestana === 'datos' ? 'active' : ''}`}
                onClick={() => setPestana('datos')}
              >
                📄 Datos Personales
              </button>

              <button
                type="button"
                className={`btn-perfil-tab ${pestana === 'pedidos' ? 'active' : ''}`}
                onClick={() => setPestana('pedidos')}
              >
                <span>🚚 Pedidos en Camino</span>
                <span className="badge-tab-num">{pedidosEnCamino.length}</span>
              </button>

              <button
                type="button"
                className={`btn-perfil-tab ${pestana === 'historial' ? 'active' : ''}`}
                onClick={() => setPestana('historial')}
              >
                📜 Historial de Compras
              </button>
            </nav>

            <hr className="divider-sidebar-dotted" />

            <button
              type="button"
              className="btn-cerrar-sesion-link"
              onClick={() => {
                usuarioService.logout();
                onLogout();
              }}
            >
              🚪 Cerrar Sesión
            </button>
          </div>

          {/* COLUMNA DERECHA: PANEL PRINCIPAL CON EL FORMULARIO */}
          <div className="card-perfil-main">
            {pestana === 'datos' && (
              <div>
                <h3 className="subtitulo-seccion-serif">Información Personal</h3>
                <p className="desc-seccion-text">
                  Actualiza tus datos de contacto y clave de acceso.
                </p>

                {errorMensaje && (
                  <div style={{ color: '#721c24', backgroundColor: '#f8d7da', padding: '10px', borderRadius: '4px', marginBottom: '14px', border: '1px solid #f5c6cb' }}>
                    ⚠️ {errorMensaje}
                  </div>
                )}

                {mensajeExito && (
                  <div style={{ color: '#155724', backgroundColor: '#d4edda', padding: '10px', borderRadius: '4px', marginBottom: '14px', border: '1px solid #c3e6cb' }}>
                    ✅ {mensajeExito}
                  </div>
                )}

                <form className="form-info-personal" onSubmit={handleGuardarDatos}>
                  <div className="form-row-2col">
                    <div className="form-group-exact">
                      <label>Nombre Completo *</label>
                      <input
                        type="text"
                        value={editNombre}
                        onChange={(e) => setEditNombre(e.target.value)}
                        required
                      />
                    </div>

                    <div className="form-group-exact">
                      <label>Teléfono de Contacto</label>
                      <input
                        type="tel"
                        value={editTelefono}
                        onChange={(e) => setEditTelefono(e.target.value)}
                      />
                    </div>
                  </div>

                  <div className="form-group-exact">
                    <label>Correo Electrónico (Identificador Único)</label>
                    <input
                      type="email"
                      value={usuario.email}
                      readOnly
                      className="input-readonly"
                    />
                    <span className="form-hint-sub">
                      El correo no se puede modificar por motivos de seguridad.
                    </span>
                  </div>

                  <div className="form-group-exact">
                    <label>Dirección Predeterminada de Despacho</label>
                    <input
                      type="text"
                      placeholder="Ej. Av. Providencia 1234, Depto 502"
                      value={editDireccion}
                      onChange={(e) => setEditDireccion(e.target.value)}
                    />
                  </div>

                  <hr className="divider-modal-soft" style={{ margin: '25px 0' }} />

                  <h3 className="titulo-cambiar-pass-script">Cambiar Contraseña</h3>

                  <div className="form-row-2col">
                    <div className="form-group-exact">
                      <label>Contraseña Actual</label>
                      <input
                        type="password"
                        placeholder="••••••••"
                        value={passActual}
                        onChange={(e) => setPassActual(e.target.value)}
                      />
                    </div>

                    <div className="form-group-exact">
                      <label>Nueva Contraseña</label>
                      <input
                        type="password"
                        placeholder="••••••••"
                        value={passNueva}
                        onChange={(e) => setPassNueva(e.target.value)}
                      />
                    </div>
                  </div>

                  <button type="submit" className="btn-crear-cuenta" style={{ marginTop: '18px', maxWidth: '220px' }}>
                    Guardar Cambios
                  </button>
                </form>
              </div>
            )}

            {pestana === 'pedidos' && (
              <div>
                <h3 className="subtitulo-seccion-serif">Pedidos en Camino</h3>
                <p className="desc-seccion-text">Aquí verás los pedidos que actualmente están siendo preparados o enviados.</p>
                {pedidosEnCamino.length === 0 ? (
                  <div className="box-vacio-perfil">
                    No tienes pedidos activos en tránsito en este momento.
                  </div>
                ) : (
                  pedidosEnCamino.map(tarjetaPedido)
                )}
              </div>
            )}

            {pestana === 'historial' && (
              <div>
                <h3 className="subtitulo-seccion-serif">Historial de Compras</h3>
                <p className="desc-seccion-text">Revisa las compras y boletas que has realizado previamente.</p>
                {avisoSync && (
                  <div
                    style={{
                      color: avisoSync.tipo === 'error' ? '#721c24' : '#155724',
                      backgroundColor: avisoSync.tipo === 'error' ? '#f8d7da' : '#d4edda',
                      padding: '10px',
                      borderRadius: '4px',
                      marginBottom: '14px',
                      border: `1px solid ${avisoSync.tipo === 'error' ? '#f5c6cb' : '#c3e6cb'}`
                    }}
                  >
                    {avisoSync.tipo === 'error' ? '⚠️ ' : '✅ '}
                    {avisoSync.texto}
                  </div>
                )}
                {misPedidos.length === 0 ? (
                  <div className="box-vacio-perfil">
                    Aún no registras compras pasadas en tu cuenta.
                  </div>
                ) : (
                  misPedidos.map(tarjetaPedido)
                )}
              </div>
            )}
          </div>

        </div>
      </section>
    );
  }

  // =============================================================
  // VISTA FORMULARIO DE ACCESO / REGISTRO (SI ES INVITADO O NO AUTENTICADO)
  // =============================================================
  return (
    <div className="main-container">
      <div className="form-card-exact">
        <div className="form-header-exact">
          <h2 className="title-crea-cuenta">
            {modo === 'registro' ? 'CREA TU CUENTA EN' : 'INICIA SESIÓN EN'}
          </h2>
          <div className="title-mil-sabores">Mil Sabores</div>
          <p className="subtitle-50">
            {modo === 'registro' 
              ? 'Forma parte del 50° Aniversario y accede a promociones exclusivas'
              : 'Accede a tu cuenta para hacer tu proceso de compra más rápido'}
          </p>
        </div>

        {avisoSesion && !errorMensaje && (
          <div style={{ color: '#856404', backgroundColor: '#fff3cd', padding: '10px 14px', borderRadius: '4px', marginBottom: '16px', border: '1px solid #ffeeba', fontSize: '13px' }}>
            ⚠️ {avisoSesion}
          </div>
        )}

        {errorMensaje && (
          <div style={{ color: '#721c24', backgroundColor: '#f8d7da', padding: '10px 14px', borderRadius: '4px', marginBottom: '16px', border: '1px solid #f5c6cb', fontSize: '13px' }}>
            ⚠️ {errorMensaje}
          </div>
        )}

        <form className="auth-form-exact" onSubmit={handleSubmitAuth}>
          {modo === 'registro' && (
            <>
              <div className="form-group-exact">
                <label>RUT (Con o sin puntos y guión) *</label>
                <input 
                  type="text" 
                  placeholder="Ej: 22.163.627-9 o 19876543-0" 
                  value={rut}
                  onChange={(e) => setRut(e.target.value)}
                  required 
                />
              </div>

              <div className="form-group-exact">
                <label>NOMBRE COMPLETO *</label>
                <input 
                  type="text" 
                  placeholder="Tu nombre y apellido" 
                  value={nombre}
                  onChange={(e) => setNombre(e.target.value)}
                  required 
                />
              </div>
            </>
          )}

          <div className="form-group-exact">
            <label>E-MAIL *</label>
            <input 
              type="email" 
              placeholder="ejemplo@duocuc.cl" 
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required 
            />
          </div>

          <div className="form-group-exact">
            <label>CONTRASEÑA *</label>
            <input 
              type="password" 
              placeholder="••••••••" 
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required 
            />
          </div>

          {modo === 'registro' && (
            <>
              <div className="form-group-exact">
                <label>FECHA DE NACIMIENTO *</label>
                <input 
                  type="date" 
                  value={fechaNacimiento}
                  onChange={(e) => setFechaNacimiento(e.target.value)}
                  required 
                />
              </div>

              <div className="form-group-exact">
                <label>CÓDIGO PROMOCIONAL (OPCIONAL)</label>
                <input 
                  type="text" 
                  placeholder="Ej: FELICES50" 
                  value={codigoPromo}
                  onChange={(e) => setCodigoPromo(e.target.value)}
                />
                <span className="form-hint-sub">
                  Ingresa "FELICES50" para obtener un 10 % de descuento vitalicio.
                </span>
              </div>
            </>
          )}

          <button type="submit" className="btn-crear-cuenta">
            {modo === 'registro' ? 'CREAR CUENTA' : 'INICIAR SESIÓN'}
          </button>
        </form>

        <hr className="divider-exact" />

        <div className="switch-section-exact">
          <h3 className="title-ya-tienes">
            {modo === 'registro' ? '¿ya tienes cuenta?' : '¿no tienes cuenta?'}
          </h3>
          <p className="subtitle-switch">
            {modo === 'registro' 
              ? 'Inicia sesión para hacer tu proceso de compra más rápido.'
              : 'Crea tu cuenta para acceder a ofertas y beneficios.'}
          </p>
          <button
            type="button"
            className="btn-iniciar-sesion-outline"
            onClick={() => {
              setModo(modo === 'registro' ? 'login' : 'registro');
              setErrorMensaje('');
            }}
          >
            {modo === 'registro' ? 'INICIAR SESIÓN' : 'CREAR CUENTA'}
          </button>
        </div>

        {/* SECCIÓN CONTINUAR COMO INVITADO */}
        {onInvitado && (
          <div className="invitado-section-exact">
            <p className="subtitle-invitado">
              ¿Solo quieres mirar? Puedes comprar sin crear cuenta.
            </p>
            <button
              type="button"
              className="btn-invitado-beige"
              onClick={onInvitado}
            >
              CONTINUAR COMO INVITADO
            </button>
          </div>
        )}

      </div>
    </div>
  );
};