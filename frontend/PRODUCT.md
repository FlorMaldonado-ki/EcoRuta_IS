# Product

<!-- impeccable:product-schema 1 -->

## Platform

adaptive

<!-- Inferido: la app se publica con Expo en iOS, Android y Expo Web, y el equipo indicó que las tres plataformas importan por igual. Hoy usa un solo lenguaje visual propio en las tres (no adapta su diseño por sistema operativo). Confirmar si se quiere respetar convenciones específicas de cada plataforma o mantener el diseño unificado. -->

## Users

Alumnos y maestros del TecNM Campus Morelia, por igual. Ambos pueden ofrecer viajes como **conductores** o buscarlos como **pasajeros**. Se registran con su correo institucional (`@morelia.tecnm.mx`) y un documento que los acredita (retícula u horario). Un **administrador** revisa documentos, reportes y usuarios.

Situación de uso: trayectos diarios entre casa y los campus del Tecnológico, coordinados desde el celular, muchas veces poco antes de salir o ya en camino.

## Product Purpose

EcoRuta Escolar es una plataforma de carpooling universitario: los conductores publican viajes con lugares disponibles y los pasajeros los buscan, reservan o se anotan en lista de espera. Existe para que la comunidad comparta trayectos de forma segura entre personas verificadas de la misma institución y para reducir emisiones de CO₂.

Éxito: que un pasajero encuentre y reserve un viaje confiable en pocos pasos, que un conductor llene sus lugares sin fricción, y que ambos lleguen al campus sabiendo con quién viajan.

## Positioning

A diferencia de una app de transporte abierta, solo entra gente verificada del TecNM Campus Morelia (correo institucional + documento revisado por un administrador). Los puntos de encuentro son los del campus, y cada viaje muestra el CO₂ ahorrado por el usuario y por la comunidad.

## Operating Context

- Proyecto de Ingeniería de Software del TecNM Morelia, desarrollado en equipo por sprints con tareas en Jira.
- App móvil en Expo + React Native + TypeScript (carpeta `frontend/`); API Express en Render; PostgreSQL en Neon.
- Corre en Expo Go (iOS y Android) y en Expo Web.
- Flujos principales: registro y verificación, publicar viaje, buscar y reservar, solicitudes del conductor, viaje en curso con mapa y seguimiento en tiempo real, finalizar viaje, calificar y reportar, impacto de CO₂, notificaciones, perfil, documentos, vehículo, contacto de emergencia y panel de administración.

## Capabilities and Constraints

- Terminología del producto: conductor, pasajero, viaje, reserva, solicitud, lista de espera, punto de encuentro, viaje en curso, impacto (CO₂), confianza, calificación, reporte, contacto de emergencia.
- La puntuación de una calificación es definitiva; el comentario se puede editar o borrar y vence a los 30 días.
- Los reportes exigen todos sus campos; solo se reporta a alguien con quien se coincidió en un viaje.
- Ninguna cuenta se suspende automáticamente; lo decide el administrador.
- Solo funciona con módulos incluidos en Expo Go mientras no haya una build de desarrollo.
- Pendiente: persistir la sesión en el celular (hoy vive en memoria en nativo).

## Brand Commitments

- Identidad institucional del TecNM Campus Morelia: **guinda** como color principal y **dorado** como acento. Se conservan; sus tonos y su uso se pueden afinar.
- Nombre: EcoRuta Escolar.
- Idioma: español de México, tono cercano e institucional.

## Evidence on Hand

- Cuentas demo del seed (contraseña `Demo1234`) para recorrer la app con datos de prueba.
- Puntos de referencia reales del campus en `src/constants/options.ts`.
- No hay testimonios, cifras de uso ni capturas de producción; no se deben inventar.

## Product Principles

1. **Confianza primero.** Saber con quién viajas (verificación, calificaciones, contacto de emergencia) pesa más que cualquier adorno.
2. **Rápido en el momento de salir.** Buscar, reservar y ver el estado del viaje deben resolverse en pocos toques y con una sola mano.
3. **Una comunidad, no un servicio.** Alumnos y maestros son iguales en la app; el tono es de comunidad del Tec, no de empresa.
4. **El impacto se ve, no se presume.** El CO₂ ahorrado se muestra como dato real del viaje, sin exagerar.

## Accessibility & Inclusion

No se estableció un requisito formal. Base recomendada para revisar: contraste suficiente sobre guinda y dorado, objetivos táctiles de 44 pt / 48 dp y texto que escale con el tamaño del sistema.
