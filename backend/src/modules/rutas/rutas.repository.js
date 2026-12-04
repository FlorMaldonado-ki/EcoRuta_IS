'use strict';
/** SQL del módulo Ruta habitual. Único lugar que escribe en la tabla ruta_habitual (RNF-15). */

async function deUsuario(db, usuarioId) {
  const { rows } = await db.query('SELECT * FROM ruta_habitual WHERE usuario_id = $1', [usuarioId]);
  return rows[0] || null;
}

/** Crea o reemplaza la ruta del usuario (una por conductor). */
async function guardar(db, usuarioId, r) {
  const { rows } = await db.query(
    `INSERT INTO ruta_habitual (usuario_id, sentido, punto_campus, origen_texto, origen_lat, origen_lng,
                                destino_texto, destino_lat, destino_lng, puntos_encuentro, notas, distancia_km, duracion_min)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10::jsonb, $11, $12, $13)
     ON CONFLICT (usuario_id) DO UPDATE SET
       sentido = EXCLUDED.sentido, punto_campus = EXCLUDED.punto_campus,
       origen_texto = EXCLUDED.origen_texto, origen_lat = EXCLUDED.origen_lat, origen_lng = EXCLUDED.origen_lng,
       destino_texto = EXCLUDED.destino_texto, destino_lat = EXCLUDED.destino_lat, destino_lng = EXCLUDED.destino_lng,
       puntos_encuentro = EXCLUDED.puntos_encuentro, notas = EXCLUDED.notas,
       distancia_km = EXCLUDED.distancia_km, duracion_min = EXCLUDED.duracion_min
     RETURNING *`,
    [usuarioId, r.sentido, r.punto_campus, r.origen_texto, r.origen_lat, r.origen_lng,
      r.destino_texto, r.destino_lat, r.destino_lng, JSON.stringify(r.puntos_encuentro), r.notas, r.distancia_km, r.duracion_min],
  );
  return rows[0];
}

async function eliminar(db, usuarioId) {
  const { rowCount } = await db.query('DELETE FROM ruta_habitual WHERE usuario_id = $1', [usuarioId]);
  return rowCount > 0;
}

module.exports = { deUsuario, guardar, eliminar };
