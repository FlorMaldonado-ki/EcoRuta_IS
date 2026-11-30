'use strict';
/**
 * Correcciones de pendientes del Sprint 3:
 *   1. Vehículos con "Otro" (marca/modelo/año fuera del catálogo).
 *   2. Geocodificación para el registro de rutas (/api/geo, proveedor simulado).
 *   3. Enlaces nuevos para ver documentos (no se usan URLs vencidas).
 */
const { omitir } = require('../helpers/entorno');
const test = require('node:test');
const assert = require('node:assert/strict');

test('pendientes del Sprint 3', { skip: omitir }, async (t) => {
  const { crearContexto, pool } = require('../helpers/fixtures');
  const { iniciarServidor } = require('../helpers/http');
  const geo = require('../../src/shared/geo');
  const storage = require('../../src/shared/storage');
  const ctx = crearContexto();
  const api = await iniciarServidor();
  const modeloCatalogo = `Catalogado ${Date.now().toString(36)}`;
  t.after(async () => {
    process.env.GEO_PROVIDER = 'off';
    await ctx.limpiar();
    await pool.query('DELETE FROM catalogo_vehiculo WHERE modelo = $1', [modeloCatalogo]);
    await api.cerrar();
    await pool.end();
  });

  const ana = await ctx.usuario({ nombre: 'Ana Pendientes' });
  const beto = await ctx.usuario({ nombre: 'Beto Pendientes' });
  const admin = await ctx.usuario({ nombre: 'Admin Pendientes', rol: 'admin' });
  const placas = () => `M${Math.random().toString(36).slice(2, 8).toUpperCase()}`;
  const base = { type: 'automovil', color: 'Rojo', capacity: 5, licenseAndInsuranceDeclared: true };

  await t.test('vehículo "Otro": se registra fuera del catálogo y queda marcado', async () => {
    const r = await api.pedir('POST', '/api/vehiculos', {
      token: ana.token,
      body: { ...base, brand: '  Peugeot ', model: '208   Allure', year: '2019', plates: placas(), catalogSource: 'manual' },
    });
    assert.equal(r.status, 201, JSON.stringify(r.body));
    assert.equal(r.body.brand, 'Peugeot');
    assert.equal(r.body.model, '208 Allure');
    assert.equal(r.body.year, 2019);
    assert.equal(r.body.outOfCatalog, true);
  });

  await t.test('sin "Otro", lo que no está en el catálogo se sigue rechazando', async () => {
    const r = await api.pedir('POST', '/api/vehiculos', {
      token: ana.token, body: { ...base, brand: 'Peugeot', model: '208', year: 2019, plates: placas() },
    });
    assert.equal(r.status, 422);
    assert.ok(r.body.fields.model);
  });

  await t.test('"Otro" valida textos y año', async () => {
    const r = await api.pedir('POST', '/api/vehiculos', {
      token: ana.token, body: { ...base, brand: ' ', model: 'x', year: '19a9', plates: placas(), catalogSource: 'manual' },
    });
    assert.equal(r.status, 422);
    assert.ok(r.body.fields.brand && r.body.fields.model && r.body.fields.year);
    const viejo = await api.pedir('POST', '/api/vehiculos', {
      token: ana.token, body: { ...base, brand: 'Ford', model: 'Model T', year: 1925, plates: placas(), catalogSource: 'manual' },
    });
    assert.ok(viejo.body.fields.year, 'fuera del rango 1980 – año siguiente');
    const raro = await api.pedir('POST', '/api/vehiculos', {
      token: ana.token, body: { ...base, brand: 'Marca', model: '???', year: 2020, plates: placas(), catalogSource: 'otro' },
    });
    assert.ok(raro.body.fields.catalogSource);
  });

  await t.test('"Otro" que sí existe en el catálogo se guarda con la escritura oficial y sin marca', async () => {
    await pool.query(`INSERT INTO catalogo_vehiculo (tipo, marca, modelo, anio) VALUES ('automovil', 'Nissan', $1, 2021)`, [modeloCatalogo]);
    const r = await api.pedir('POST', '/api/vehiculos', {
      token: ana.token,
      body: { ...base, brand: 'NISSAN', model: modeloCatalogo.toUpperCase(), year: 2021, plates: placas(), catalogSource: 'manual' },
    });
    assert.equal(r.status, 201);
    assert.equal(r.body.model, modeloCatalogo);
    assert.equal(r.body.outOfCatalog, false);
  });

  await t.test('geocodificación: busca en la zona de Morelia, cachea y respeta el proveedor', async () => {
    const llamadas = [];
    geo.configurar({
      fetch: async (url, opts) => {
        llamadas.push({ url: String(url), ua: opts.headers['User-Agent'] });
        if (String(url).includes('/reverse')) {
          return new Response(JSON.stringify({ lat: '19.7', lon: '-101.19', display_name: 'Av. Madero Pte 100, Centro, Morelia, Michoacán, México', address: { road: 'Avenida Madero Poniente', house_number: '100', neighbourhood: 'Centro', city: 'Morelia' } }));
        }
        return new Response(JSON.stringify([
          { lat: '19.7031', lon: '-101.1925', name: 'Plaza Las Américas', display_name: 'Plaza Las Américas, Camelinas, Morelia, Michoacán, México', address: { road: 'Avenida Camelinas', suburb: 'Félix Ireta', city: 'Morelia' } },
        ]));
      },
    });
    process.env.GEO_PROVIDER = 'nominatim';
    assert.equal((await api.pedir('GET', '/api/geo/buscar?q=ab', { token: ana.token })).status, 422);
    assert.equal((await api.pedir('GET', '/api/geo/buscar?q=plaza')).status, 401);

    const r = await api.pedir('GET', '/api/geo/buscar?q=Plaza%20Las%20Americas', { token: ana.token });
    assert.equal(r.status, 200);
    assert.equal(r.body.results[0].text, 'Plaza Las Américas, Avenida Camelinas, Félix Ireta, Morelia');
    assert.deepEqual([r.body.results[0].lat, r.body.results[0].lng], [19.7031, -101.1925]);
    assert.match(llamadas[0].url, /bounded=1/);
    assert.match(llamadas[0].url, /viewbox=/);
    assert.match(llamadas[0].ua, /^EcoRutaEscolar/);
    await api.pedir('GET', '/api/geo/buscar?q=plaza%20las%20americas', { token: beto.token });
    assert.equal(llamadas.length, 1, 'la misma búsqueda sale de la caché');

    const inv = await api.pedir('GET', '/api/geo/inversa?lat=19.7&lng=-101.19', { token: ana.token });
    assert.equal(inv.body.inServiceArea, true);
    assert.equal(inv.body.place.text, 'Avenida Madero Poniente 100, Centro, Morelia');
    const lejos = await api.pedir('GET', '/api/geo/inversa?lat=19.43&lng=-99.13', { token: ana.token });
    assert.deepEqual(lejos.body, { place: null, inServiceArea: false });
    assert.equal((await api.pedir('GET', '/api/geo/inversa?lat=abc&lng=1', { token: ana.token })).status, 422);

    geo.configurar({ fetch: async () => new Response('caído', { status: 503 }) });
    const caido = await api.pedir('GET', '/api/geo/buscar?q=Catedral', { token: ana.token });
    assert.equal(caido.status, 503);
    assert.equal(caido.body.error, 'GEO_NO_DISPONIBLE');
  });

  await t.test('documentos: enlace nuevo al abrir, para el dueño y el administrador', async () => {
    const pdf = Buffer.from('%PDF-1.4\n% prueba\n');
    const key = await storage.guardar(pdf, { carpeta: 'documentos', mime: 'application/pdf' });
    const { rows } = await pool.query(
      `INSERT INTO documento_usuario (usuario_id, tipo, nombre_archivo, mime_type, tamano_bytes, storage_key)
       VALUES ($1, 'reticula_academica', 'reticula.pdf', 'application/pdf', $2, $3) RETURNING id`, [ana.id, pdf.length, key]);
    const id = rows[0].id;
    t.after(() => storage.eliminar(key));

    const mio = await api.pedir('GET', `/api/me/documentos/${id}/enlace`, { token: ana.token });
    assert.equal(mio.status, 200);
    assert.match(mio.body.downloadUrl, /&download=1$/);
    assert.ok(new Date(mio.body.expiresAt) > new Date());
    const archivo = await fetch(mio.body.url.replace(/^https?:\/\/[^/]+/, api.base));
    assert.equal(archivo.status, 200);
    assert.equal((await api.pedir('GET', `/api/me/documentos/${id}/enlace`, { token: beto.token })).status, 404, 'solo el dueño');

    const adm = await api.pedir('GET', `/api/admin/documentos/${id}/enlace`, { token: admin.token });
    assert.equal(adm.status, 200);
    assert.equal(adm.body.fileName, 'reticula.pdf');
    assert.equal((await api.pedir('GET', `/api/admin/documentos/${id}/enlace`, { token: beto.token })).status, 403);

    // Un enlace vencido ya no sirve; por eso la app pide uno nuevo cada vez que abre el documento.
    const { urlDocumento } = require('../../src/shared/archivos');
    const vencido = urlDocumento(id, key, Date.now() - 11 * 60_000).url;
    assert.equal((await fetch(vencido.replace(/^https?:\/\/[^/]+/, api.base))).status, 404);
  });
});
