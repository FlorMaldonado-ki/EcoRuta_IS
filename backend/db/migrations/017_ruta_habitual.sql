-- =============================================================================
-- EcoRuta Escolar · Migración 017 · Ruta habitual del conductor
-- Tabla: ruta_habitual
-- -----------------------------------------------------------------------------
-- Antes la ruta habitual (sentido, sede, salida/llegada y puntos de encuentro)
-- vivía solo en el dispositivo: en el teléfono se perdía al reiniciar la app y en
-- la web al cerrar sesión. Ahora se guarda por usuario en la BD, así sigue a la
-- cuenta en cualquier teléfono o navegador. Una ruta por conductor.
-- Solo crea una tabla nueva; no modifica datos existentes.
-- =============================================================================

CREATE TABLE ruta_habitual (
  usuario_id        UUID             PRIMARY KEY REFERENCES usuario(id) ON DELETE CASCADE,
  sentido           VARCHAR(14)      NOT NULL,     -- hacia_campus | desde_campus (igual que viaje)
  punto_campus      VARCHAR(40)      NOT NULL,     -- clave de parametro.puntos_campus (RN-11)

  -- Mismo criterio que viaje (migración 004): DOUBLE PRECISION, zona Morelia.
  origen_texto      VARCHAR(160)     NOT NULL,
  origen_lat        DOUBLE PRECISION NOT NULL,
  origen_lng        DOUBLE PRECISION NOT NULL,
  destino_texto     VARCHAR(160)     NOT NULL,
  destino_lat       DOUBLE PRECISION NOT NULL,
  destino_lng       DOUBLE PRECISION NOT NULL,

  -- [{ id, nombre, descripcion, lat, lng, orden }] — mismo formato que viaje.puntos_encuentro.
  puntos_encuentro  JSONB            NOT NULL DEFAULT '[]'::jsonb,
  notas             VARCHAR(300),
  distancia_km      NUMERIC(7,2),
  duracion_min      SMALLINT,
  creado_en         TIMESTAMPTZ      NOT NULL DEFAULT now(),
  actualizado_en    TIMESTAMPTZ      NOT NULL DEFAULT now(),

  CONSTRAINT ck_ruta_sentido CHECK (sentido IN ('hacia_campus', 'desde_campus')),
  CONSTRAINT ck_ruta_textos  CHECK (btrim(origen_texto) <> '' AND btrim(destino_texto) <> ''),
  CONSTRAINT ck_ruta_coords  CHECK (
        origen_lat  BETWEEN 19.2 AND 20.2 AND origen_lng  BETWEEN -101.7 AND -100.7
    AND destino_lat BETWEEN 19.2 AND 20.2 AND destino_lng BETWEEN -101.7 AND -100.7),
  CONSTRAINT ck_ruta_puntos  CHECK (jsonb_typeof(puntos_encuentro) = 'array' AND jsonb_array_length(puntos_encuentro) <= 8),
  CONSTRAINT ck_ruta_distancia CHECK (distancia_km IS NULL OR (distancia_km > 0 AND distancia_km < 200)),
  CONSTRAINT ck_ruta_duracion  CHECK (duracion_min IS NULL OR duracion_min BETWEEN 1 AND 600)
);

CREATE TRIGGER trg_ruta_habitual_actualizado_en
  BEFORE UPDATE ON ruta_habitual
  FOR EACH ROW EXECUTE FUNCTION fn_set_actualizado_en();

COMMENT ON TABLE ruta_habitual IS
  'Ruta habitual del conductor (sentido, sede, extremos y puntos de encuentro). Una por usuario; solo la ve su dueño.';
