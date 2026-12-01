# Seguimiento del viaje en tiempo real (RF-31) · Fase 1

Épica **SCRUM-104** · Historias SCRUM-105 a SCRUM-109 · Sprint 4 (cambio de alcance aprobado el 30 nov 2026).

El pasajero ve en vivo, estilo Uber, cómo se acerca su conductor. El marcador del
conductor es la cabeza del Pony (mascota del TecNM Campus Morelia).

## Qué hace

| Papel | Qué ve / hace |
|---|---|
| Conductor | Botón **Iniciar viaje** (Mis viajes › Como conductor, o el detalle del viaje) desde 60 min antes de la salida. Pantalla **Viaje en curso**: mapa con su posición, ruta por los puntos de encuentro hasta el campus, banner «Compartiendo ubicación en vivo», siguiente parada y quién sube, barra de avance y **Finalizar viaje**. La pantalla se mantiene encendida. |
| Pasajero aceptado | Aviso en el inicio «Tu viaje está en curso · Seguir» y botón **Seguir en vivo** en Mis viajes y en el detalle. Pantalla **Tu viaje en curso**: mapa a pantalla completa, ruta (recorrido en gris, restante en guinda), marcador del Pony animado con flecha de rumbo, «Llega en X min · Y m», etapas (Conductor en camino → Llegando a tu punto → En viaje → Llegaste), datos del conductor, vehículo y placas. Avisos con vibración: «a 1 minuto», «llegó», «¡Llegaste!». Aviso «Sin señal» si no llegan posiciones en 30 s. |
| Administrador conductor | Interruptor **Simular recorrido (modo presentación)**: el servidor recorre la ruta real en ~2 min como si fuera el GPS. |

**Limitación de la Fase 1:** solo funciona con la app abierta y la pantalla encendida
(Expo Go y web). Segundo plano, notificaciones push y WebSockets quedan en el backlog.

## API

| Método | Ruta | Quién | Respuesta |
|---|---|---|---|
| POST | `/api/viajes/:id/iniciar` | conductor | `TrackingDTO`. `publicado → en_curso`. Si se inicia antes de la hora, la salida registrada pasa a ser la hora real de inicio. 403 `NO_ES_TU_VIAJE`, 409 `VIAJE_YA_EN_CURSO`, `VIAJE_CANCELADO`, `VIAJE_YA_FINALIZADO`, `AUN_NO_PUEDES_INICIAR` (> 60 min antes), `VIAJE_VENCIDO` (> 12 h después). |
| POST | `/api/viajes/:id/ubicacion` | conductor | `{ accepted, reason, tracking }`. Cuerpo `{ lat, lng, heading?, speed?, accuracy? }`. Se descartan lecturas con precisión > 50 m (`low_accuracy`), más de 1 por segundo (`too_frequent`) o durante la simulación (`simulation`). 422 `fields.location`. |
| GET | `/api/viajes/:id/seguimiento` | conductor o pasajero con reserva **aceptada** | `TrackingDTO`. 403 `SIN_ACCESO_SEGUIMIENTO`; 409 `VIAJE_NO_EN_CURSO` / `VIAJE_YA_FINALIZADO` / `VIAJE_CANCELADO`. |
| POST | `/api/viajes/:id/simulacion` | administrador que es el conductor | `TrackingDTO`. Cuerpo `{ active: true \| false }`. |

`TrackingDTO` trae: ruta (`route.coordinates` en `[lat, lng]`, de OSRM o líneas rectas si
OSRM falla), paradas, posición del conductor (`heading`, `secondsAgo`), avance y tiempo
estimado; para el conductor `nextStop`, para el pasajero `passenger` (`pickup`, `stage`,
`etaMin`, `distanceKm`, `driverAtPickup`, `pickedUp`).

**Privacidad:** las posiciones viven solo en memoria de la API, no se guardan en la base
de datos y se borran al finalizar. El pasajero no ve los nombres de los demás pasajeros.
**Sin migración:** el estado `en_curso` ya existía en la tabla `viaje`.

## Archivos

- Backend: `src/modules/seguimiento/` (servicio y geometría), `src/shared/ruteo/` (`trazar`), rutas en `viajes.routes.js`, limpieza al finalizar en `viajes.service.js`.
- App: `screens/LiveTripScreen.tsx`, `components/LiveTripMap.tsx`, `components/ActiveTripBanner.tsx`, `services/trackingService.ts`, `hooks/useStartTrip.ts`, `constants/ponyMarker.ts`; botones en `MyTripsScreen` y `TripDetailScreen`.
- Pruebas: `backend/test/integracion/seguimiento.test.js` y `backend/test/unit/ruteo.test.js`.

## Guion de la demo (entrega)

**Necesitas:** dos teléfonos con Expo Go (o dos navegadores) y dos cuentas:
- conductor con rol **administrador** (para el modo presentación) y un vehículo registrado;
- pasajero.

1. **Antes de la clase (≥ 35 min antes):** el conductor publica un viaje hacia el campus que salga en 35–55 min, con al menos un punto de encuentro. El pasajero solicita lugar eligiendo ese punto y el conductor acepta la solicitud.
2. **Conductor:** Mis viajes › Como conductor › **Iniciar viaje** › confirmar. Se abre «Viaje en curso» con el banner verde.
3. **Pasajero:** en el inicio aparece «Tu viaje está en curso» › **Seguir**. Se ve la ruta, el Pony y «Llega en X min».
4. **Conductor:** activa **Simular recorrido**. En ~2 minutos el Pony recorre la ruta:
   - el pasajero recibe «Tu conductor está a 1 minuto» y «Tu conductor llegó» (vibra);
   - la etapa cambia a «En viaje» y al final a «¡Llegaste!».
5. **Conductor:** **Finalizar viaje** › confirmar (se muestra el CO₂ ahorrado). El pasajero ve la pantalla de cierre.

**Si algo falla:**
- «Aún no puedes iniciar» → el viaje sale en más de 60 min; espera o publica otro más próximo.
- El pasajero no ve el botón → la reserva no está aceptada.
- El mapa no carga → revisa el internet del teléfono (los mapas vienen de OpenStreetMap).
