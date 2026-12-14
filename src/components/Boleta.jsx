import React from 'react';

export const Boleta = ({ pedido, setVistaActual }) => {
  if (!pedido) return null;

  const {
    cliente = {}, items = [], totalPagar = 0, subtotal = 0, descuentoMonto = 0, descuentoTorta = 0,
    porcentajeDescuento = 0, costoDespacho = 0, montoNeto = 0, iva = 0, codigoSeguimiento, folio, fecha,
    totalEstimado
  } = pedido;

  // La boleta oficial solo se muestra si el backend confirmó el pedido.
  const confirmadoEnServidor =
    pedido.confirmadoEnServidor === true || pedido.backend === true;
  const esPendiente = !confirmadoEnServidor;

  // Si el servidor cobró distinto a lo que se estimó en el checkout, se avisa al cliente
  const huboAjuste =
    confirmadoEnServidor && typeof totalEstimado === 'number' && totalEstimado !== totalPagar;

  const handleImprimir = () => {
    window.print();
  };

  return (
    <section className="main-container no-print-padding">
      {pedido.avisoBackend && (
        <div
          className="no-print"
          role="alert"
          style={{
            maxWidth: '900px',
            margin: '0 auto 16px',
            padding: '12px 16px',
            borderRadius: '6px',
            border: '1px solid #f0c36d',
            backgroundColor: '#fcf8e3',
            color: '#7a5b00',
            fontSize: '13px'
          }}
        >
          <strong>Aviso:</strong> {pedido.avisoBackend}
        </div>
      )}

      {huboAjuste && (
        <div
          className="no-print"
          role="status"
          style={{
            maxWidth: '900px',
            margin: '0 auto 16px',
            padding: '12px 16px',
            borderRadius: '6px',
            border: '1px solid #9fcdea',
            backgroundColor: '#eef7fc',
            color: '#1d5878',
            fontSize: '13px'
          }}
        >
          El servidor ajustó el total: el checkout estimaba ${totalEstimado.toLocaleString('es-CL')} y
          el monto confirmado es ${totalPagar.toLocaleString('es-CL')}.
        </div>
      )}

      {/* ENCABEZADO SUPERIOR Y BOTONES DE ACCIÓN */}
      <div className="boleta-top-header">
        <div>
          <h2 className="titulo-boleta-script">
            {esPendiente ? 'Comprobante Pendiente de Confirmación' : 'Comprobante Oficial de Compra'}
          </h2>
          <p className="subtitulo-boleta">
            {esPendiente
              ? 'Este comprobante no tiene validez oficial: el pedido no fue registrado en el servidor.'
              : 'Tu pedido fue registrado en el taller de repostería. Puedes imprimir o guardar tu boleta.'}
          </p>
        </div>

        <div className="boleta-actions-btns no-print">
          <button className="btn-imprimir-boleta" onClick={handleImprimir}>
            Imprimir / Guardar en PDF
          </button>
          <button 
            className="btn-seguimiento-verde" 
            onClick={() => setVistaActual('seguimiento')}
          >
            Ver Seguimiento en Tiempo Real
          </button>
        </div>
      </div>

      {/* COMPROBANTE OFICIAL / BOLETA */}
      <div className="boleta-card-exact">

        {esPendiente && (
          <div
            role="alert"
            style={{
              border: '2px dashed #c0392b',
              backgroundColor: '#f8d7da',
              color: '#721c24',
              padding: '12px 16px',
              marginBottom: '18px',
              borderRadius: '6px',
              textAlign: 'center',
              fontWeight: 'bold',
              fontSize: '13px',
              letterSpacing: '0.3px'
            }}
          >
            ⚠️ COMPROBANTE PENDIENTE — SIN VALIDEZ OFICIAL NI REGISTRO EN EL SERVIDOR
          </div>
        )}

        {/* CABECERA DE LA EMPRESA Y DATOS SII */}
        <div className="boleta-company-row">
          <div className="boleta-company-info">
            <h1 className="company-logo-text">Pastelería Mil Sabores SpA</h1>
            <p className="company-subdetail">Giro: Elaboración y Venta de Productos de Repostería y Pastelería Fina</p>
            <p className="company-subdetail">Casa Matriz: Av. Providencia 1234, Providencia, Región Metropolitana</p>
            <p className="company-subdetail">Contacto: contacto@milsabores.cl | +56 2 2345 6789</p>
          </div>

          <div className="boleta-sii-box">
            <div>RUT: 76.543.210-K</div>
            <strong className="boleta-tipo-title">
              {esPendiente ? 'COMPROBANTE PENDIENTE' : 'BOLETA ELECTRÓNICA'}
            </strong>
            <div>
              {esPendiente ? 'N.º provisional ' : 'N.º '}
              {String(folio).padStart(6, '0')}
            </div>
            {!esPendiente && <div>SII - SANTIAGO ORIENTE</div>}
          </div>
        </div>

        {/* CAJA DE DATOS DEL CLIENTE Y ENVÍO */}
        <div className="boleta-info-box-gray">
          <div className="info-box-col">
            <h4 className="info-box-title">DATOS DEL CLIENTE</h4>
            <div><strong>{cliente.nombre}</strong></div>
            <div>RUN: {cliente.rut}</div>
            <div>Correo electrónico: {cliente.email}</div>
            <div>Teléfono: {cliente.telefono}</div>
          </div>

          <div className="info-box-col">
            <h4 className="info-box-title">DATOS DEL ENVÍO Y ENTREGA</h4>
            <div><strong>Código de Seguimiento:</strong> <span className="text-code-orange">{codigoSeguimiento}</span></div>
            <div><strong>Fecha de Compra:</strong> <span className="text-date-green">{new Date(fecha).toLocaleDateString('es-CL')}</span></div>
            <div><strong>Franja Horaria:</strong> Mañana (09:00 a 13:00 h)</div>
            <div><strong>Destino:</strong> {cliente.direccion || 'Providencia, Santiago'}</div>
          </div>
        </div>

        {/* TABLA DE PRODUCTOS */}
        <table className="boleta-items-table">
          <thead>
            <tr>
              <th style={{ textAlign: 'left' }}>Descripción del Producto</th>
              <th style={{ textAlign: 'center' }}>Cant.</th>
              <th style={{ textAlign: 'right' }}>Precio Unit.</th>
              <th style={{ textAlign: 'right' }}>Subtotal</th>
            </tr>
          </thead>
          <tbody>
            {items.map((item, idx) => (
              <tr key={idx}>
                <td style={{ textAlign: 'left', fontWeight: 'bold' }}>
                  {item.nombre}
                  {item.dedicatoria && <div style={{ fontWeight: 'normal', fontStyle: 'italic', fontSize: '0.85rem' }}>Dedicatoria: "{item.dedicatoria}"</div>}
                </td>
                <td style={{ textAlign: 'center' }}>{item.cantidad}</td>
                <td style={{ textAlign: 'right' }}>${item.precio.toLocaleString('es-CL')}</td>
                <td style={{ textAlign: 'right' }}>${(item.subtotal ?? item.precio * item.cantidad).toLocaleString('es-CL')}</td>
              </tr>
            ))}
          </tbody>
        </table>

        {/* DESGLOSE DE MONTOS Y TOTAL */}
        <div className="boleta-totals-section">
          <div className="total-row-item">
            <span>Subtotal Bruto:</span>
            <span>${subtotal.toLocaleString('es-CL')}</span>
          </div>

          {descuentoTorta > 0 && (
            <div className="total-row-item text-green">
              <span>Torta gratis Duoc UC:</span>
              <span>-${descuentoTorta.toLocaleString('es-CL')}</span>
            </div>
          )}

          <div className="total-row-item text-green">
            <span>Descuento Promocional{porcentajeDescuento > 0 ? ` (${porcentajeDescuento} %)` : ''}:</span>
            <span>-${descuentoMonto.toLocaleString('es-CL')}</span>
          </div>

          <div className="total-row-item">
            <span>Costo de Despacho:</span>
            <span>${costoDespacho.toLocaleString('es-CL')}</span>
          </div>

          <div className="total-row-item text-muted">
            <span>Monto Neto:</span>
            <span>${montoNeto.toLocaleString('es-CL')}</span>
          </div>

          <div className="total-row-item text-muted">
            <span>I.V.A. (19%):</span>
            <span>${iva.toLocaleString('es-CL')}</span>
          </div>

          <div className="total-row-item total-final-bold">
            <span>TOTAL:</span>
            <span>${totalPagar.toLocaleString('es-CL')}</span>
          </div>

          <p className="text-muted" style={{ fontSize: '12px', textAlign: 'right', margin: '6px 0 0' }}>
            {confirmadoEnServidor
              ? 'Total confirmado por el servidor.'
              : 'Total no confirmado por el servidor (pedido guardado en este navegador).'}
          </p>
        </div>

        {/* PIE Y TIMBRE ELECTRÓNICO S.I.I. */}
        <div className="boleta-sii-footer">
          <p className="sii-note-title">
            {esPendiente ? 'Comprobante sin validez oficial' : 'Timbre Electrónico S.I.I.'}
          </p>
          <p className="sii-note-desc">
            {esPendiente
              ? 'Documento generado localmente. No corresponde a una boleta electrónica ni a una compra confirmada en el servidor.'
              : 'Res. 99 de 2014 - Verifique documento en www.sii.cl'}
          </p>
          <p className="sii-note-desc">
            {esPendiente
              ? 'El pedido sigue pendiente de sincronización. Consérvalo solo como referencia hasta que el servidor lo confirme.'
              : 'La boleta electrónica constituye comprobante válido de compra y garantía de elaboración artesanal fresca.'}
          </p>

          <div className="barcode-mock-box">
            <div className="barcode-lines">||||| | |||| || ||||| |||</div>
            <div className="barcode-code-text">
              {esPendiente ? `SIN VALIDEZ - ${codigoSeguimiento}` : `${codigoSeguimiento}-VAL-SII`}
            </div>
          </div>
        </div>

      </div>
    </section>
  );
};