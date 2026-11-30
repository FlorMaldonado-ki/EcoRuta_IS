-- =============================================================================
-- EcoRuta Escolar · Migración 016 · Vehículos fuera del catálogo
-- -----------------------------------------------------------------------------
-- El registro de vehículos permite "Otro" en marca, modelo y año para autos que
-- no vienen en el catálogo (marcas sin datos en NHTSA vPIC, versiones solo de
-- México). Esos vehículos se marcan para que el administrador los distinga.
-- Solo agrega una columna con valor por omisión; no modifica datos existentes.
-- =============================================================================

ALTER TABLE vehiculo
  ADD COLUMN fuera_de_catalogo BOOLEAN NOT NULL DEFAULT false;

COMMENT ON COLUMN vehiculo.fuera_de_catalogo IS
  'true = marca/modelo/año capturados a mano ("Otro"); no se validaron contra catalogo_vehiculo.';
