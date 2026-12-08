-- Datos demo: SOLO para ramas de desarrollo de Neon. Contraseña de todas las cuentas: Demo1234
BEGIN;
-- =============================================================================
-- EcoRuta Escolar · Seed de DEMOSTRACIÓN (solo desarrollo y pruebas, SU-3)
-- -----------------------------------------------------------------------------
-- Contraseña de TODAS las cuentas demo: Demo1234   (bcrypt, coste 10)
-- Correos ficticios del dominio institucional con prefijo "demo.".
-- Re-ejecutable: borra primero los datos demo (solo cuentas demo.*).
--
-- Cuentas:
--   demo.admin     administrador
--   demo.ana       conductora (estudiante)   · Nissan Versa
--   demo.luis      conductor  (docente)      · Volkswagen Jetta
--   demo.valeria   conductora (estudiante)   · Mazda Mazda3
--   demo.jorge     conductor  (docente)      · Kia Rio
--   demo.carla, demo.mario, demo.fernanda, demo.ricardo, demo.paola  pasajeros
--   demo.sofia     pasajera con documento PENDIENTE de revisión (para el admin)
--
-- Viajes (relativos al día de carga, en hora de Morelia):
--   3 finalizados (con CO2 y calificaciones), 1 cancelado y 8 publicados en los
--   próximos 4 días: con lugares, con solicitudes pendientes y uno LLENO con
--   lista de espera.
--
-- Documentos: `npm run db:seed` sube db/seeds/documento-demo.pdf una vez por
-- cuenta (storage_key es único) y actualiza la clave. Si este SQL se ejecuta a
-- mano (SQL Editor de Neon), los documentos demo quedan sin archivo.
-- =============================================================================

-- Permite borrar calificaciones demo (la puntuación es definitiva fuera de pruebas).
SET LOCAL ecoruta.limpieza_pruebas = 'on';

-- Limpieza (orden inverso a las FK) -------------------------------------------
CREATE TEMP TABLE _demo_u ON COMMIT DROP AS SELECT id FROM usuario WHERE correo LIKE 'demo.%@morelia.tecnm.mx';
CREATE TEMP TABLE _demo_v ON COMMIT DROP AS SELECT id FROM viaje WHERE conductor_id IN (SELECT id FROM _demo_u);

DELETE FROM calificacion  WHERE viaje_id IN (SELECT id FROM _demo_v)
                             OR evaluador_id IN (SELECT id FROM _demo_u) OR evaluado_id IN (SELECT id FROM _demo_u);
DELETE FROM impacto_viaje WHERE viaje_id IN (SELECT id FROM _demo_v);
DELETE FROM reserva       WHERE viaje_id IN (SELECT id FROM _demo_v) OR pasajero_id IN (SELECT id FROM _demo_u);
DELETE FROM reporte       WHERE reportante_id IN (SELECT id FROM _demo_u) OR usuario_reportado_id IN (SELECT id FROM _demo_u);
DELETE FROM viaje         WHERE id IN (SELECT id FROM _demo_v);
DELETE FROM vehiculo      WHERE usuario_id IN (SELECT id FROM _demo_u);
DELETE FROM usuario       WHERE id IN (SELECT id FROM _demo_u);   -- documentos, tokens, avisos, ruta habitual y contacto caen en cascada

-- Usuarios ----------------------------------------------------------------------
INSERT INTO usuario (institucion_id, nombre_completo, correo, hash_contrasena, tipo, carrera, departamento,
                     telefono, rol, estado, acepto_terminos_en, verificado_en)
SELECT i.id, u.nombre, u.correo,
       '$2a$10$Vj61nEcdPneqdvpPJjVn2udeFPyWmxW3wCxPlBYkGa7faW1kwEqFu',
       u.tipo, u.carrera, u.departamento, u.telefono, u.rol, 'activo', now() - interval '10 days', now() - interval '10 days'
FROM institucion i
CROSS JOIN (VALUES
  ('Admin Demo',          'demo.admin@morelia.tecnm.mx',    'docente',    NULL, 'Departamento de Sistemas y Computación', NULL,         'admin'),
  ('Ana Conductora',      'demo.ana@morelia.tecnm.mx',      'estudiante', 'Ingeniería en Sistemas Computacionales', NULL, '4431234567', 'usuario'),
  ('Luis Conductor',      'demo.luis@morelia.tecnm.mx',     'docente',    NULL, 'Departamento de Ciencias Básicas',       '4437654321', 'usuario'),
  ('Valeria Conductora',  'demo.valeria@morelia.tecnm.mx',  'estudiante', 'Ingeniería Mecatrónica',                 NULL, '4432223344', 'usuario'),
  ('Jorge Conductor',     'demo.jorge@morelia.tecnm.mx',    'docente',    NULL, 'Departamento de Metal Mecánica',         '4435556677', 'usuario'),
  ('Carla Pasajera',      'demo.carla@morelia.tecnm.mx',    'estudiante', 'Ingeniería Industrial',                  NULL, '4431112233', 'usuario'),
  ('Mario Pasajero',      'demo.mario@morelia.tecnm.mx',    'estudiante', 'Ingeniería Mecatrónica',                 NULL, NULL,         'usuario'),
  ('Fernanda Pasajera',   'demo.fernanda@morelia.tecnm.mx', 'estudiante', 'Ingeniería en Tecnologías de la Información y Comunicaciones', NULL, '4438889900', 'usuario'),
  ('Ricardo Pasajero',    'demo.ricardo@morelia.tecnm.mx',  'estudiante', 'Ingeniería Eléctrica',                   NULL, NULL,         'usuario'),
  ('Paola Pasajera',      'demo.paola@morelia.tecnm.mx',    'estudiante', 'Ingeniería Bioquímica',                  NULL, '4434445566', 'usuario'),
  ('Sofía Pasajera',      'demo.sofia@morelia.tecnm.mx',    'estudiante', 'Ingeniería en Gestión Empresarial',      NULL, NULL,         'usuario')
) AS u(nombre, correo, tipo, carrera, departamento, telefono, rol)
WHERE i.nombre = 'TecNM Campus Morelia';

-- Documentos de registro (clave provisional; ver encabezado).
INSERT INTO documento_usuario (usuario_id, tipo, nombre_archivo, mime_type, tamano_bytes, storage_key,
                               estado, revisado_por, revisado_en)
SELECT u.id,
       CASE u.tipo WHEN 'estudiante' THEN 'reticula_academica' ELSE 'carga_horaria' END,
       CASE u.tipo WHEN 'estudiante' THEN 'reticula-demo.pdf' ELSE 'horario-demo.pdf' END,
       'application/pdf', 2048,
       'demo/' || split_part(u.correo, '@', 1) || '.pdf',   -- npm run db:seed sube el PDF y actualiza la clave
       CASE WHEN u.correo = 'demo.sofia@morelia.tecnm.mx' THEN 'pendiente' ELSE 'aprobado' END,
       CASE WHEN u.correo = 'demo.sofia@morelia.tecnm.mx' THEN NULL
            ELSE (SELECT id FROM usuario WHERE correo = 'demo.admin@morelia.tecnm.mx') END,
       CASE WHEN u.correo = 'demo.sofia@morelia.tecnm.mx' THEN NULL ELSE now() - interval '9 days' END
FROM usuario u
WHERE u.correo LIKE 'demo.%@morelia.tecnm.mx' AND u.rol = 'usuario';

-- Vehículos -------------------------------------------------------------------
INSERT INTO vehiculo (usuario_id, tipo, marca, modelo, anio, color, placas, capacidad, declaracion_licencia_seguro)
SELECT u.id, 'automovil', x.marca, x.modelo, x.anio, x.color, x.placas, 5, true
FROM usuario u
JOIN (VALUES
  ('demo.ana@morelia.tecnm.mx',     'Nissan',     'Versa',  2021, 'Gris',   'PTX1234'),
  ('demo.luis@morelia.tecnm.mx',    'Volkswagen', 'Jetta',  2019, 'Blanco', 'PRB5678'),
  ('demo.valeria@morelia.tecnm.mx', 'Mazda',      'Mazda3', 2022, 'Rojo',   'PSM9012'),
  ('demo.jorge@morelia.tecnm.mx',   'Kia',        'Rio',    2020, 'Azul',   'PKR3456')
) AS x(correo, marca, modelo, anio, color, placas) ON x.correo = u.correo;

-- Viajes ----------------------------------------------------------------------
-- clave: referencia interna del seed (va en una tabla temporal, no en la BD).
CREATE TEMP TABLE _demo_viaje (
  clave TEXT PRIMARY KEY, correo TEXT, sentido TEXT, punto_campus TEXT,
  o_txt TEXT, o_lat FLOAT8, o_lng FLOAT8, d_txt TEXT, d_lat FLOAT8, d_lng FLOAT8,
  salida TIMESTAMPTZ, asientos INT, km NUMERIC, mins INT, notas TEXT, puntos JSONB
) ON COMMIT DROP;

INSERT INTO _demo_viaje VALUES
  -- Pasados (se finalizan más abajo)
  ('ana_ayer', 'demo.ana@morelia.tecnm.mx', 'hacia_campus', 'campus_1',
   'Plaza Las Américas', 19.703900, -101.192400, 'Campus 1 (Central - Av. Tecnológico)', 19.721700, -101.185800,
   (date_trunc('day', now() AT TIME ZONE 'America/Mexico_City') AT TIME ZONE 'America/Mexico_City') - interval '1 day' + interval '7 hours', 3, 4.10, 14, 'Frente a la entrada de Liverpool',
   '[{"id":"p1","nombre":"Entrada de Liverpool","descripcion":"Junto a la parada de taxis","lat":19.7036,"lng":-101.1921,"orden":1}]'),
  ('luis_antier', 'demo.luis@morelia.tecnm.mx', 'desde_campus', 'campus_1',
   'Campus 1 (Central - Av. Tecnológico)', 19.721700, -101.185800, 'Altozano', 19.672000, -101.165000,
   (date_trunc('day', now() AT TIME ZONE 'America/Mexico_City') AT TIME ZONE 'America/Mexico_City') - interval '2 days' + interval '14 hours', 3, 7.80, 22, 'Salgo del estacionamiento de docentes', '[]'),
  ('valeria_hace3', 'demo.valeria@morelia.tecnm.mx', 'hacia_campus', 'campus_1',
   'Villas del Pedregal', 19.738000, -101.238000, 'Campus 1 (Central - Av. Tecnológico)', 19.721700, -101.185800,
   (date_trunc('day', now() AT TIME ZONE 'America/Mexico_City') AT TIME ZONE 'America/Mexico_City') - interval '3 days' + interval '7 hours', 3, 6.40, 19, NULL, '[]'),
  -- Cancelado
  ('jorge_cancelado', 'demo.jorge@morelia.tecnm.mx', 'desde_campus', 'campus_2',
   'Campus 2', 19.688500, -101.240500, 'Centro Histórico (Catedral)', 19.702400, -101.192200,
   (date_trunc('day', now() AT TIME ZONE 'America/Mexico_City') AT TIME ZONE 'America/Mexico_City') + interval '2 days 13 hours', 3, 6.10, 20, 'Se canceló por junta de academia', '[]'),
  -- Próximos
  ('ana_manana', 'demo.ana@morelia.tecnm.mx', 'hacia_campus', 'campus_1',
   'Centro Histórico (Catedral)', 19.702400, -101.192200, 'Campus 1 (Central - Av. Tecnológico)', 19.721700, -101.185800,
   (date_trunc('day', now() AT TIME ZONE 'America/Mexico_City') AT TIME ZONE 'America/Mexico_City') + interval '1 day 7 hours', 3, 4.60, 18, 'Esquina Madero y Abasolo',
   '[{"id":"p1","nombre":"Madero y Abasolo","descripcion":"Frente al Oxxo","lat":19.7027,"lng":-101.1945,"orden":1},{"id":"p2","nombre":"Acueducto y Ventura Puente","descripcion":"Bajo el arco","lat":19.6996,"lng":-101.1810,"orden":2}]'),
  ('luis_manana', 'demo.luis@morelia.tecnm.mx', 'desde_campus', 'campus_1',
   'Campus 1 (Central - Av. Tecnológico)', 19.721700, -101.185800, 'Altozano', 19.672000, -101.165000,
   (date_trunc('day', now() AT TIME ZONE 'America/Mexico_City') AT TIME ZONE 'America/Mexico_City') + interval '1 day 15 hours', 3, 7.80, 22, NULL, '[]'),
  ('valeria_lleno', 'demo.valeria@morelia.tecnm.mx', 'hacia_campus', 'campus_1',
   'Villas del Pedregal', 19.738000, -101.238000, 'Campus 1 (Central - Av. Tecnológico)', 19.721700, -101.185800,
   (date_trunc('day', now() AT TIME ZONE 'America/Mexico_City') AT TIME ZONE 'America/Mexico_City') + interval '1 day 8 hours', 2, 6.40, 19, 'Paso por la glorieta de Av. Siervo de la Nación',
   '[{"id":"p1","nombre":"Glorieta Siervo de la Nación","descripcion":"Del lado de la gasolinera","lat":19.7310,"lng":-101.2190,"orden":1}]'),
  ('jorge_pasado_manana', 'demo.jorge@morelia.tecnm.mx', 'desde_campus', 'campus_2',
   'Campus 2', 19.688500, -101.240500, 'Plaza Las Américas', 19.703900, -101.192400,
   (date_trunc('day', now() AT TIME ZONE 'America/Mexico_City') AT TIME ZONE 'America/Mexico_City') + interval '2 days 14 hours', 3, 5.70, 17, NULL, '[]'),
  ('ana_regreso', 'demo.ana@morelia.tecnm.mx', 'desde_campus', 'campus_1',
   'Campus 1 (Central - Av. Tecnológico)', 19.721700, -101.185800, 'Plaza Las Américas', 19.703900, -101.192400,
   (date_trunc('day', now() AT TIME ZONE 'America/Mexico_City') AT TIME ZONE 'America/Mexico_City') + interval '2 days 14 hours', 3, 4.10, 14, 'Salgo por la puerta de Av. Tecnológico', '[]'),
  ('jorge_metalurgia', 'demo.jorge@morelia.tecnm.mx', 'hacia_campus', 'metalurgia',
   'Santa María de Guido', 19.684500, -101.182500, 'Metalurgia (Unidad Morelia)', 19.724000, -101.187000,
   (date_trunc('day', now() AT TIME ZONE 'America/Mexico_City') AT TIME ZONE 'America/Mexico_City') + interval '3 days 7 hours', 4, 5.20, 18, NULL, '[]'),
  ('valeria_tarde', 'demo.valeria@morelia.tecnm.mx', 'desde_campus', 'campus_1',
   'Campus 1 (Central - Av. Tecnológico)', 19.721700, -101.185800, 'Villas del Pedregal', 19.738000, -101.238000,
   (date_trunc('day', now() AT TIME ZONE 'America/Mexico_City') AT TIME ZONE 'America/Mexico_City') + interval '3 days 16 hours', 3, 6.40, 20, NULL, '[]'),
  ('luis_jueves', 'demo.luis@morelia.tecnm.mx', 'hacia_campus', 'campus_1',
   'Tres Marías', 19.670500, -101.152500, 'Campus 1 (Central - Av. Tecnológico)', 19.721700, -101.185800,
   (date_trunc('day', now() AT TIME ZONE 'America/Mexico_City') AT TIME ZONE 'America/Mexico_City') + interval '4 days 7 hours', 3, 8.30, 24, 'Paso por la caseta de Tres Marías', '[]');

INSERT INTO viaje (conductor_id, vehiculo_id, sentido, punto_campus,
                   origen_texto, origen_lat, origen_lng, destino_texto, destino_lat, destino_lng,
                   salida_en, asientos_totales, distancia_km, duracion_min, notas, puntos_encuentro)
SELECT u.id, v.id, x.sentido, x.punto_campus, x.o_txt, x.o_lat, x.o_lng, x.d_txt, x.d_lat, x.d_lng,
       x.salida, x.asientos, x.km, x.mins, x.notas, x.puntos
FROM _demo_viaje x
JOIN usuario u ON u.correo = x.correo
JOIN vehiculo v ON v.usuario_id = u.id;

-- id de cada viaje demo por clave (mismo conductor + salida).
CREATE TEMP TABLE _demo_id ON COMMIT DROP AS
SELECT x.clave, vj.id
FROM _demo_viaje x
JOIN usuario u ON u.correo = x.correo
JOIN viaje vj ON vj.conductor_id = u.id AND vj.salida_en = x.salida;

-- Reservas: se insertan como "solicitada" con el viaje publicado (lo exige el trigger)
-- y luego se aceptan las que corresponda (el trigger descuenta asientos).
CREATE TEMP TABLE _demo_reserva (clave TEXT, pasajero TEXT, aceptar BOOLEAN, punto JSONB) ON COMMIT DROP;
INSERT INTO _demo_reserva VALUES
  ('ana_ayer',      'demo.carla@morelia.tecnm.mx',    true,  '{"tipo":"conductor","punto_id":"p1","nombre":"Entrada de Liverpool","lat":19.7036,"lng":-101.1921}'),
  ('ana_ayer',      'demo.mario@morelia.tecnm.mx',    true,  NULL),
  ('luis_antier',   'demo.fernanda@morelia.tecnm.mx', true,  NULL),
  ('luis_antier',   'demo.ricardo@morelia.tecnm.mx',  true,  NULL),
  ('luis_antier',   'demo.paola@morelia.tecnm.mx',    true,  NULL),
  ('valeria_hace3', 'demo.carla@morelia.tecnm.mx',    true,  NULL),
  ('valeria_hace3', 'demo.paola@morelia.tecnm.mx',    true,  NULL),
  ('ana_manana',    'demo.carla@morelia.tecnm.mx',    true,  '{"tipo":"conductor","punto_id":"p2","nombre":"Acueducto y Ventura Puente","lat":19.6996,"lng":-101.1810}'),
  ('ana_manana',    'demo.mario@morelia.tecnm.mx',    false, '{"tipo":"propuesto","nombre":"Av. Madero y Morelos","lat":19.7025,"lng":-101.1960,"nota":"Estoy en la esquina del banco"}'),
  ('luis_manana',   'demo.sofia@morelia.tecnm.mx',    false, NULL),
  ('luis_manana',   'demo.fernanda@morelia.tecnm.mx', true,  NULL),
  ('valeria_lleno', 'demo.fernanda@morelia.tecnm.mx', true,  '{"tipo":"conductor","punto_id":"p1","nombre":"Glorieta Siervo de la Nación","lat":19.7310,"lng":-101.2190}'),
  ('valeria_lleno', 'demo.ricardo@morelia.tecnm.mx',  true,  NULL),
  ('valeria_lleno', 'demo.paola@morelia.tecnm.mx',    false, NULL),   -- lista de espera
  ('ana_regreso',   'demo.mario@morelia.tecnm.mx',    true,  NULL),
  ('ana_regreso',   'demo.ricardo@morelia.tecnm.mx',  false, NULL),
  ('luis_jueves',   'demo.paola@morelia.tecnm.mx',    true,  NULL);

INSERT INTO reserva (viaje_id, pasajero_id, punto_union, creada_en)
SELECT d.id, p.id, r.punto, now() - interval '1 day'
FROM _demo_reserva r
JOIN _demo_id d ON d.clave = r.clave
JOIN usuario p ON p.correo = r.pasajero;

UPDATE reserva rs SET estado = 'aceptada', respondida_en = now() - interval '20 hours'
FROM _demo_reserva r
JOIN _demo_id d ON d.clave = r.clave
JOIN usuario p ON p.correo = r.pasajero
WHERE rs.viaje_id = d.id AND rs.pasajero_id = p.id AND r.aceptar;

-- Finalizar los viajes pasados y registrar su impacto (RF-19, RF-21).
UPDATE viaje SET estado = 'finalizado', finalizado_en = salida_en + (duracion_min + 5) * interval '1 minute'
WHERE id IN (SELECT id FROM _demo_id WHERE clave IN ('ana_ayer', 'luis_antier', 'valeria_hace3'));

INSERT INTO impacto_viaje (viaje_id, pasajeros, distancia_km, factor_emision)
SELECT vj.id,
       (SELECT count(*) FROM reserva r WHERE r.viaje_id = vj.id AND r.estado = 'aceptada'),
       vj.distancia_km,
       (SELECT (valor #>> '{}')::numeric FROM parametro WHERE clave = 'factor_emision_kg_km')
FROM viaje vj
WHERE vj.id IN (SELECT id FROM _demo_id) AND vj.estado = 'finalizado';

-- Cancelar el viaje de Jorge.
UPDATE viaje SET estado = 'cancelado', cancelado_en = now() - interval '2 hours'
WHERE id = (SELECT id FROM _demo_id WHERE clave = 'jorge_cancelado');

-- Calificaciones de los viajes finalizados (pasajeros → conductor y conductor → pasajero).
INSERT INTO calificacion (viaje_id, evaluador_id, evaluado_id, puntaje, comentario, comentario_en)
SELECT d.id, ev.id, ed.id, x.puntaje, x.comentario, CASE WHEN x.comentario IS NULL THEN NULL ELSE now() - interval '12 hours' END
FROM (VALUES
  ('ana_ayer',      'demo.carla@morelia.tecnm.mx',    'demo.ana@morelia.tecnm.mx',      5, 'Muy puntual y maneja con cuidado'),
  ('ana_ayer',      'demo.mario@morelia.tecnm.mx',    'demo.ana@morelia.tecnm.mx',      4, NULL),
  ('ana_ayer',      'demo.ana@morelia.tecnm.mx',      'demo.carla@morelia.tecnm.mx',    5, 'Llegó a tiempo al punto'),
  ('luis_antier',   'demo.fernanda@morelia.tecnm.mx', 'demo.luis@morelia.tecnm.mx',     5, 'Excelente trato'),
  ('luis_antier',   'demo.ricardo@morelia.tecnm.mx',  'demo.luis@morelia.tecnm.mx',     4, 'Buena ruta, un poco de tráfico'),
  ('valeria_hace3', 'demo.paola@morelia.tecnm.mx',    'demo.valeria@morelia.tecnm.mx',  5, NULL),
  ('valeria_hace3', 'demo.valeria@morelia.tecnm.mx',  'demo.paola@morelia.tecnm.mx',    5, 'Muy amable')
) AS x(clave, evaluador, evaluado, puntaje, comentario)
JOIN _demo_id d ON d.clave = x.clave
JOIN usuario ev ON ev.correo = x.evaluador
JOIN usuario ed ON ed.correo = x.evaluado;

-- Contacto de emergencia de una pasajera (RF-31).
INSERT INTO contacto_emergencia (usuario_id, nombre, telefono, parentesco)
SELECT id, 'Laura Martínez', '4439990011', 'madre' FROM usuario WHERE correo = 'demo.carla@morelia.tecnm.mx';

COMMIT;
