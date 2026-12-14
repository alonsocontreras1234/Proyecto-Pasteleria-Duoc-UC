import { describe, it, expect, vi, beforeEach } from 'vitest';
import axios from 'axios';
import usuarioService from '../services/UsuarioService';

vi.mock('axios');

describe('Pruebas Unitarias - Servicio HTTP de Usuarios (Axios)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('Debe registrar un usuario enviando un POST a /api/usuarios/registro', async () => {
    const usuarioMock = {
      id: 1,
      rut: '20.123.456-7',
      nombre: 'Fernando',
      apellido: 'Barra',
      email: 'f.barra@alumnos.duoc.cl'
    };

    axios.post.mockResolvedValueOnce({ data: usuarioMock });

    const resultado = await usuarioService.registrar(usuarioMock);

    expect(axios.post).toHaveBeenCalledWith('http://localhost:8080/api/v1/usuarios/registro', expect.objectContaining({
      nombre: 'Fernando',
      email: 'f.barra@alumnos.duoc.cl'
    }));
    expect(resultado).toEqual({ ok: true, usuario: usuarioMock });
  });

  it('Debe iniciar sesión enviando un POST a /api/v1/usuarios/login con email y password', async () => {
    const credencialesMock = { email: 'f.barra@alumnos.duoc.cl', password: 'password123' };
    const respuestaMock = { token: 'jwt.token.valido', usuario: { id: 1, email: credencialesMock.email, nombre: 'Fernando', rol: 'cliente' } };

    axios.post.mockResolvedValueOnce({ data: respuestaMock });

    const resultado = await usuarioService.login(credencialesMock.email, credencialesMock.password);

    expect(axios.post).toHaveBeenCalledWith('http://localhost:8080/api/v1/usuarios/login', credencialesMock);
    expect(resultado.usuario.nombre).toEqual('Fernando');
  });

  it('Debe consultar beneficios comerciales en /api/v1/usuarios/:id/beneficios', async () => {
    const beneficiosMock = {
      usuarioId: 1,
      descuentoPorcentaje: 50,
      motivoDescuento: 'Beneficio 50 aniversario: Cliente con 50 años o más'
    };

    axios.get.mockResolvedValueOnce({ data: beneficiosMock });

    const resultado = await usuarioService.obtenerBeneficios(1, 'FELICES50');

    expect(axios.get).toHaveBeenCalledWith('http://localhost:8080/api/v1/usuarios/1/beneficios?cupon=FELICES50');
    expect(resultado.descuentoPorcentaje).toBe(50);
  });

  const crearJwtPrueba = (expSegundos) => {
    const header = btoa(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
    const payload = btoa(JSON.stringify({ sub: 'f.barra@alumnos.duoc.cl', id: 1, rol: 'CLIENTE', exp: expSegundos }))
      .replace(/\+/g, '-')
      .replace(/\//g, '_')
      .replace(/=+$/, '');
    return `${header}.${payload}.firma`;
  };

  it('tokenVigente retorna true con exp futuro y false con token expirado o malformado', () => {
    const futuro = Math.floor(Date.now() / 1000) + 3600;
    const pasado = Math.floor(Date.now() / 1000) - 60;

    expect(usuarioService.tokenVigente(crearJwtPrueba(futuro))).toBe(true);
    expect(usuarioService.tokenVigente(crearJwtPrueba(pasado))).toBe(false);
    expect(usuarioService.tokenVigente('token-invalido')).toBe(false);
  });

  it('renovarSesion con JWT expirado limpia localStorage y no llama al servidor', async () => {
    const pasado = Math.floor(Date.now() / 1000) - 60;
    localStorage.setItem('token_mil_sabores', crearJwtPrueba(pasado));
    localStorage.setItem('usuario_mil_sabores', JSON.stringify({ id: 1, nombre: 'Fernando' }));

    const resultado = await usuarioService.renovarSesion();

    expect(axios.post).not.toHaveBeenCalled();
    expect(resultado.ok).toBe(false);
    expect(resultado.expirada).toBe(true);
    expect(localStorage.getItem('token_mil_sabores')).toBeNull();
    expect(localStorage.getItem('usuario_mil_sabores')).toBeNull();
  });

  it('renovarSesion con JWT vigente llama a /refresh, guarda el nuevo token y normaliza al usuario', async () => {
    const futuro = Math.floor(Date.now() / 1000) + 3600;
    const nuevoToken = crearJwtPrueba(futuro + 3600);
    localStorage.setItem('token_mil_sabores', crearJwtPrueba(futuro));

    axios.post.mockResolvedValueOnce({
      data: {
        token: nuevoToken,
        usuario: { id: 1, nombre: 'Fernando', rol: 'ADMIN', password: 'secreto' }
      }
    });

    const resultado = await usuarioService.renovarSesion();

    expect(axios.post).toHaveBeenCalledWith('http://localhost:8080/api/v1/usuarios/refresh');
    expect(resultado.ok).toBe(true);
    expect(resultado.usuario.rol).toBe('admin');
    expect(resultado.usuario.password).toBeUndefined();
    expect(localStorage.getItem('token_mil_sabores')).toBe(nuevoToken);
  });

  it('renovarSesion limpia localStorage cuando el servidor responde 401', async () => {
    const futuro = Math.floor(Date.now() / 1000) + 3600;
    localStorage.setItem('token_mil_sabores', crearJwtPrueba(futuro));
    localStorage.setItem('usuario_mil_sabores', JSON.stringify({ id: 1, nombre: 'Fernando' }));

    axios.post.mockRejectedValueOnce({ response: { status: 401 } });

    const resultado = await usuarioService.renovarSesion();

    expect(resultado.ok).toBe(false);
    expect(resultado.expirada).toBe(true);
    expect(localStorage.getItem('token_mil_sabores')).toBeNull();
    expect(localStorage.getItem('usuario_mil_sabores')).toBeNull();
  });
});
