import axios from 'axios';

/**
 * Servicio de comunicación HTTP cliente (Axios) para la API RESTful de Usuarios.
 * Conecta el frontend React con el backend Spring Boot en http://localhost:8080.
 * Conforme al estándar de la Guía 3.2.2 de DSY1104.
 */
const BASE_URL = `${import.meta.env.VITE_API_URL || 'http://localhost:8080'}/api/v1/usuarios`;
const TOKEN_KEY = 'token_mil_sabores';
const USUARIO_KEY = 'usuario_mil_sabores';

// Quita la contraseña antes de guardar o devolver el usuario al frontend
const sinPassword = (usuario) => {
  if (!usuario || typeof usuario !== 'object') return usuario;
  const copia = { ...usuario };
  delete copia.password;
  return copia;
};

// Interceptor para inyectar token JWT automáticamente
axios.interceptors?.request?.use((config) => {
  const token = localStorage.getItem(TOKEN_KEY);
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

// Interceptor para limpiar sesión local ante respuestas 401 con token vencido o rechazado
axios.interceptors?.response?.use(
  (response) => response,
  (error) => {
    const url = error?.config?.url || '';
    const esAuth = url.includes('/login') || url.includes('/registro');
    if (error?.response?.status === 401 && !esAuth && localStorage.getItem(TOKEN_KEY)) {
      localStorage.removeItem(TOKEN_KEY);
      localStorage.removeItem(USUARIO_KEY);
      if (typeof window !== 'undefined') {
        window.dispatchEvent(
          new CustomEvent('sesion-expirada', {
            detail: { mensaje: 'Tu sesión expiró. Inicia sesión nuevamente.' },
          })
        );
      }
    }
    return Promise.reject(error);
  }
);

class UsuarioService {
  async registrar(usuario) {
    try {
      const response = await axios.post(`${BASE_URL}/registro`, usuario);
      return { ok: true, usuario: sinPassword(response.data) };
    } catch (err) {
      return { ok: false, error: err.response?.data?.error || 'Error al registrar' };
    }
  }

  async login(email, password) {
    try {
      const response = await axios.post(`${BASE_URL}/login`, { email, password });
      const datos = response.data || {};
      const usuario = datos.usuario || datos;

      if (datos.token) {
        localStorage.setItem(TOKEN_KEY, datos.token);
      }
      // Normalizar rol a minúsculas para compatibilidad con código existente
      const usuarioNormalizado = {
        ...sinPassword(usuario),
        rol: (usuario.rol || 'CLIENTE').toLowerCase()
      };
      return { ok: true, usuario: usuarioNormalizado };
    } catch (err) {
      return { ok: false, error: err.response?.data?.error || 'Error en autenticación' };
    }
  }

  decodificarPayloadJwt(token) {
    if (!token || typeof token !== 'string') return null;
    const partes = token.split('.');
    if (partes.length < 2) return null;
    try {
      const base64 = partes[1].replace(/-/g, '+').replace(/_/g, '/');
      const relleno = base64.padEnd(base64.length + ((4 - (base64.length % 4)) % 4), '=');
      return JSON.parse(atob(relleno));
    } catch {
      return null;
    }
  }

  tokenVigente(token = localStorage.getItem(TOKEN_KEY)) {
    const payload = this.decodificarPayloadJwt(token);
    return Boolean(payload && typeof payload.exp === 'number' && payload.exp * 1000 > Date.now());
  }

  limpiarSesionLocal() {
    localStorage.removeItem(TOKEN_KEY);
    localStorage.removeItem(USUARIO_KEY);
  }

  async renovarSesion() {
    const token = localStorage.getItem(TOKEN_KEY);
    if (!token || !this.tokenVigente(token)) {
      this.limpiarSesionLocal();
      return { ok: false, expirada: true, error: 'Tu sesión expiró. Inicia sesión nuevamente.' };
    }

    try {
      const response = await axios.post(`${BASE_URL}/refresh`);
      const datos = response.data || {};
      const usuario = datos.usuario || datos;

      if (datos.token) {
        localStorage.setItem(TOKEN_KEY, datos.token);
      }

      const usuarioNormalizado = {
        ...sinPassword(usuario),
        rol: (usuario.rol || 'CLIENTE').toLowerCase()
      };
      return { ok: true, usuario: usuarioNormalizado };
    } catch (err) {
      const status = err?.response?.status;
      if (status === 401 || status === 403) {
        this.limpiarSesionLocal();
        return { ok: false, expirada: true, error: 'Tu sesión expiró o dejó de ser válida. Inicia sesión nuevamente.' };
      }
      if (!err?.response) {
        return { ok: true, offline: true };
      }
      return { ok: false, error: err.response?.data?.error || 'No se pudo validar la sesión' };
    }
  }

  logout() {
    this.limpiarSesionLocal();
  }

  async obtenerTodos() {
    try {
      const response = await axios.get(BASE_URL);
      return response.data;
    } catch (err) {
      return [];
    }
  }

  async obtenerPorId(id) {
    try {
      const response = await axios.get(`${BASE_URL}/${id}`);
      return response.data;
    } catch (err) {
      return null;
    }
  }

  async obtenerBeneficios(id, cupon = '') {
    try {
      const url = cupon ? `${BASE_URL}/${id}/beneficios?cupon=${encodeURIComponent(cupon)}` : `${BASE_URL}/${id}/beneficios`;
      const response = await axios.get(url);
      return response.data;
    } catch (err) {
      return null;
    }
  }

  async actualizar(id, datos) {
    try {
      const response = await axios.put(`${BASE_URL}/${id}`, datos);
      return { ok: true, usuario: response.data };
    } catch (err) {
      return { ok: false, error: err.response?.data?.error || 'Error al actualizar' };
    }
  }

  async eliminar(id) {
    try {
      await axios.delete(`${BASE_URL}/${id}`);
      return { ok: true };
    } catch (err) {
      return { ok: false, error: 'Error al eliminar' };
    }
  }
}

export default new UsuarioService();
