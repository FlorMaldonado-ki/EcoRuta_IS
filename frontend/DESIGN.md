---
name: EcoRuta Escolar
description: Carpooling verificado para la comunidad del TecNM Campus Morelia.
colors:
  guinda: "#6B1736"
  guinda-deep: "#4F0F27"
  guinda-light: "#8C2349"
  guinda-blush: "#FBF0F4"
  dorado: "#C59B27"
  dorado-pale: "#F3E5AB"
  dorado-deep: "#997314"
  campus-mist: "#F4F6F9"
  surface: "#FFFFFF"
  surface-alt: "#F8FAFC"
  ink: "#1E293B"
  ink-soft: "#64748B"
  ink-faint: "#94A3B8"
  line: "#E2E8F0"
  line-strong: "#CBD5E1"
  success: "#15803D"
  success-bg: "#F0FDF4"
  success-line: "#86EFAC"
  error: "#DC2626"
  error-bg: "#FEF2F2"
  error-line: "#FCA5A5"
  warning: "#D97706"
  warning-bg: "#FFFBEB"
  warning-line: "#FDE68A"
typography:
  display:
    fontFamily: "System (San Francisco / Roboto)"
    fontSize: "34px"
    fontWeight: 900
  headline:
    fontFamily: "System (San Francisco / Roboto)"
    fontSize: "22px"
    fontWeight: 900
    letterSpacing: "-0.5px"
  title:
    fontFamily: "System (San Francisco / Roboto)"
    fontSize: "18px"
    fontWeight: 800
  body:
    fontFamily: "System (San Francisco / Roboto)"
    fontSize: "15px"
    fontWeight: 400
  body-sm:
    fontFamily: "System (San Francisco / Roboto)"
    fontSize: "13px"
    fontWeight: 600
  label:
    fontFamily: "System (San Francisco / Roboto)"
    fontSize: "12px"
    fontWeight: 700
  overline:
    fontFamily: "System (San Francisco / Roboto)"
    fontSize: "13px"
    fontWeight: 800
    letterSpacing: "0.8px"
rounded:
  sm: "6px"
  md: "10px"
  lg: "14px"
  xl: "20px"
  header: "24px"
  pill: "999px"
spacing:
  xs: "4px"
  sm: "8px"
  md: "12px"
  lg: "16px"
  xl: "20px"
  xxl: "24px"
  xxxl: "32px"
components:
  button-primary:
    backgroundColor: "{colors.guinda}"
    textColor: "{colors.surface}"
    rounded: "{rounded.md}"
    height: "52px"
  button-primary-pressed:
    backgroundColor: "{colors.guinda-deep}"
  button-danger-outline:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.error}"
    rounded: "{rounded.md}"
  button-on-guinda:
    backgroundColor: "{colors.dorado}"
    textColor: "{colors.guinda-deep}"
    rounded: "{rounded.xl}"
    padding: "6px 14px"
  input:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.ink}"
    rounded: "{rounded.md}"
    height: "50px"
    padding: "0 12px"
  input-error:
    backgroundColor: "{colors.error-bg}"
  card:
    backgroundColor: "{colors.surface}"
    rounded: "{rounded.lg}"
    padding: "16px"
  card-impact:
    backgroundColor: "{colors.guinda}"
    textColor: "{colors.surface}"
    rounded: "{rounded.lg}"
    padding: "20px"
  tag-time:
    backgroundColor: "{colors.guinda-blush}"
    textColor: "{colors.guinda}"
    rounded: "{rounded.sm}"
    padding: "4px 8px"
  chip-seats-available:
    backgroundColor: "{colors.success-bg}"
    textColor: "{colors.success}"
    rounded: "{rounded.pill}"
    padding: "3px 8px"
  chip-seats-full:
    backgroundColor: "{colors.error-bg}"
    textColor: "{colors.error}"
    rounded: "{rounded.pill}"
    padding: "3px 8px"
  header:
    backgroundColor: "{colors.guinda}"
    textColor: "{colors.surface}"
    rounded: "{rounded.header}"
    padding: "12px 20px 16px"
---

# Design System: EcoRuta Escolar

## Overview

**Creative North Star: "El Aventón del Tec"**

EcoRuta se siente como pedirle un aventón a alguien conocido del campus: cercano, confiable y sin trámite. La identidad institucional del TecNM (guinda y dorado) está presente, pero en clave de comunidad, no de oficina. El guinda marca lo que importa (el encabezado, la acción principal, el impacto) y el resto de la pantalla es claro y tranquilo, sobre un fondo gris azulado muy suave.

La app es de uso diario y con prisa: se abre poco antes de salir o ya en camino. Por eso la densidad es media, las tarjetas agrupan cada viaje o sección, y la información clave (hora, lugares libres, origen y destino) se lee de un vistazo. Hoy la interfaz es sólida pero pesada: casi todo el texto va en negritas de 700 a 900 y casi cada tarjeta lleva borde y sombra. **El refinamiento acordado va hacia algo más ligero y limpio**, conservando la firma del encabezado.

**Key Characteristics:**
- Encabezado guinda con esquinas inferiores curvas y una línea dorada: la firma de la app.
- Guinda para acción e identidad; dorado como acento escaso sobre guinda.
- Superficies blancas sobre fondo `campus-mist`, en tarjetas de esquinas suaves.
- Estados claros con color semántico (verde lugares libres, rojo lleno o error, ámbar aviso).
- Iconografía de Material Community Icons.
- Fuente del sistema en las tres plataformas.

## Colors

Guinda y dorado institucionales sobre neutros fríos de tipo pizarra; los colores semánticos se usan solo para estado.

### Primary
- **Guinda Institucional** (#6B1736): encabezado, botón principal, tarjeta de impacto, borde de campo enfocado, texto de etiquetas destacadas. Es el color más usado de la app (más de 300 usos).
- **Guinda Profundo** (#4F0F27): estado presionado y texto sobre dorado.
- **Guinda Claro** (#8C2349): variante para degradados o realces sobre guinda.
- **Guinda Rubor** (#FBF0F4): fondo de etiquetas suaves (hora del viaje, avatar).

### Secondary
- **Dorado Institucional** (#C59B27): acento sobre guinda (logo "Ruta", íconos del encabezado, título de la tarjeta de impacto, botón de reintentar), bordes de aviso y la insignia de notificaciones.
- **Dorado Pálido** (#F3E5AB): fondos de aviso cálidos.
- **Dorado Profundo** (#997314): dorado legible sobre fondo claro.

### Neutral
- **Bruma del Campus** (#F4F6F9): fondo general de pantalla.
- **Blanco** (#FFFFFF): tarjetas, modales y campos.
- **Pizarra Clara** (#F8FAFC): campos y secciones secundarias.
- **Tinta** (#1E293B): títulos y texto principal.
- **Tinta Suave** (#64748B): subtítulos y descripciones.
- **Tinta Tenue** (#94A3B8): placeholders y pistas.
- **Línea** (#E2E8F0) y **Línea Marcada** (#CBD5E1): bordes y divisores.

### Semantic
- **Éxito** (#15803D, fondo #F0FDF4, borde #86EFAC): lugares disponibles, origen en la ruta, confirmaciones.
- **Error** (#DC2626, fondo #FEF2F2, borde #FCA5A5): viaje lleno, errores de campo, cerrar sesión, alertas críticas.
- **Aviso** (#D97706, fondo #FFFBEB, borde #FDE68A): pendientes y advertencias.

### Named Rules
**The Gold Is a Guest Rule.** El dorado vive sobre guinda. Sobre blanco solo pasa el contraste como `dorado-deep` y en texto grande (4.4:1); el dorado base sobre blanco (2.6:1) no se usa para texto.

**The Muted Is Not Body Rule.** `ink-faint` (#94A3B8) tiene 2.6:1 sobre blanco: solo para placeholders e íconos decorativos, nunca para información que el usuario necesite leer. Para texto secundario, `ink-soft` (4.8:1).

## Typography

**Display Font:** fuente del sistema (San Francisco en iOS, Roboto en Android, la del navegador en web)
**Body Font:** la misma

**Character:** sin fuente propia; la jerarquía la hacen el tamaño y, sobre todo, el peso. Hoy el peso está sobrecargado: 700 es el valor más común y 800–900 aparece más de cien veces.

### Hierarchy
- **Display** (900, 34px): la cifra de CO₂ en la tarjeta de impacto. Una por pantalla como máximo.
- **Headline** (900, 22px, -0.5px de tracking): el logotipo "EcoRuta" del encabezado.
- **Title** (800, 18px): nombre del usuario y títulos de tarjeta.
- **Body** (400, 15px): texto de los campos y párrafos.
- **Body Small** (600, 13px): datos de tarjetas, como lugares de origen y destino.
- **Label** (700, 12px): etiquetas de chips, horas y botones pequeños.
- **Overline** (800, 13px, mayúsculas, 0.8px de tracking): títulos de sección como "ACCESOS RÁPIDOS".

La escala real usa 12, 13 y 14px para casi todo; hay tamaños de 9, 10 y 11px que deben revisarse en el refinamiento.

### Named Rules
**The Weight Diet Rule.** Decisión del refinamiento: el peso sirve para jerarquía, no para decoración. Body en 400, datos en 500–600, títulos en 700, y 800–900 solo para display y el logotipo.

## Layout

Una sola columna en el teléfono, con margen de pantalla de 16px y tarjetas apiladas con 12–16px entre ellas. La escala de espaciado es de 4px (4, 8, 12, 16, 20, 24, 32). Los accesos rápidos del inicio forman una cuadrícula de tarjetas que se reparte en dos columnas. La app es solo vertical (`orientation: portrait`) y declara soporte de tablet en iOS. En web se agrega relleno superior al encabezado. El contenido termina con 40px de margen inferior.

## Elevation & Depth

Híbrido: superficies blancas con borde de 1px (`line`) más una sombra muy difusa. El guinda gana una sombra más marcada y teñida de guinda, que se usa en el encabezado, el botón principal y la tarjeta de impacto.

### Shadow Vocabulary
- **Card** (`shadowColor #000, offset 0/2, opacity 0.06, radius 8, elevation 2`): tarjetas en reposo.
- **Lift** (`shadowColor #6B1736, offset 0/4, opacity 0.15, radius 12, elevation 4`): encabezado, botón principal, tarjetas guinda y tarjetas que piden atención.

### Named Rules
**The Border or Shadow Rule.** Decisión del refinamiento: una tarjeta en reposo lleva borde o sombra, no ambos. La sombra Lift queda para lo guinda y para lo que exige atención.

## Shapes

Esquinas suaves en todo: 10px en botones y campos, 14px en tarjetas, 20px en botones pequeños sobre guinda y en modales, y pill en chips e insignias. El encabezado tiene 24px solo en las esquinas inferiores, lo que lo hace parecer una pestaña que cuelga sobre el contenido. La ruta de un viaje se dibuja con un punto verde de origen, una línea gris y un punto guinda de destino. Hay radios sueltos (8, 12, 16 y 22px) fuera de la escala que conviene llevar a `md`, `lg` o `xl`.

## Components

### Buttons
- **Shape:** esquinas suaves (10px), altura de 52px.
- **Primary:** fondo guinda, texto blanco en 700, sombra Lift.
- **Pressed / Disabled:** hoy se usa la opacidad de `TouchableOpacity` (0.8); deshabilitado baja a 0.75.
- **Danger outline:** fondo blanco, borde de 1.5px `error-line`, texto rojo (cerrar sesión).
- **On guinda:** pill dorada con texto guinda profundo en 800 (reintentar), o blanco al 12% con texto blanco ("Ver mi impacto").

### Chips
- **Hora del viaje:** fondo `guinda-blush`, texto guinda en 700, radio de 6px.
- **Lugares:** pill verde si hay lugares y roja si está lleno, con borde de 1px de su color.
- **Rol:** fondo `surface-alt` con borde y texto guinda.

### Cards / Containers
- **Corner Style:** 14px.
- **Background:** blanco; las tarjetas de identidad e impacto van en guinda.
- **Shadow Strategy:** sombra Card y borde `line`; los avisos suben a borde dorado de 1.5px con Lift, y las alertas críticas a borde rojo sobre `#FFF7F7`.
- **Internal Padding:** 14–20px.

### Inputs / Fields
- **Style:** fondo blanco, borde de 1.5px `line`, radio de 10px, altura de 50px, ícono opcional a la izquierda y etiqueta en 600 / 14px arriba.
- **Focus:** el borde cambia a guinda.
- **Error:** borde rojo, fondo `error-bg` y mensaje en 12px con ícono debajo.

### Navigation
- **Header:** la firma de la app. Bloque guinda con esquinas inferiores curvas de 24px, menú hamburguesa en un círculo blanco al 12%, logo dentro de un círculo con borde dorado, "Eco" en blanco y "Ruta" en dorado (22px, 900), subtítulo "Escolar · Carpooling" y una línea dorada decorativa abajo.
- **Barra inferior:** navegación principal de la app (reemplazó al menú lateral). Fondo blanco con línea superior fina; pestañas Inicio, Viajes, Seguridad y Perfil con ícono de 24px y etiqueta de 11px (activa en guinda y 700). Al centro, un botón circular guinda de 56px con borde y "+" dorados que abre la hoja "¿Qué quieres hacer?" con Buscar y Publicar al mismo nivel, para no favorecer a ningún rol. Insignias: Viajes junta novedades de viajes y solicitudes; Perfil, documentos. Las subpantallas ocultan la barra y su "Volver" regresa a la pestaña de origen.
- **Auth tabs:** pestañas de Iniciar sesión y Registro sobre guinda; la activa lleva ícono y texto dorado.

### Trip Card (signature)
La tarjeta de viaje: chip de hora y chip de lugares arriba, ruta vertical con punto verde de origen y punto guinda de destino, y lugares en 13px. Es el componente que más se repite y el que el pasajero lee con prisa.

### Impact Card (signature)
Tarjeta guinda con título dorado, cifra grande de CO₂ en blanco y estadísticas en fila. Es el único lugar donde se usa display.

## Do's and Don'ts

### Do:
- **Do** conservar el encabezado guinda con esquinas inferiores de 24px y la línea dorada.
- **Do** usar `THEME` para colores, espaciado y radios; hay más de 30 `#FFFFFF` sueltos y otros hex fijos por migrar.
- **Do** usar el dorado como acento sobre guinda, y `dorado-deep` cuando vaya sobre fondo claro.
- **Do** mantener los objetivos táctiles en 44pt (iOS) / 48dp (Android) como mínimo; el botón de menú de 38px se queda corto.
- **Do** aplicar **The Weight Diet Rule** y **The Border or Shadow Rule** en el refinamiento.

### Don't:
- **Don't** usar `ink-faint` (#94A3B8) para texto que haya que leer.
- **Don't** usar el dorado base (#C59B27) como texto sobre blanco.
- **Don't** usar tamaños de texto menores a 11px.
- **Don't** reemplazar guinda y dorado por otra paleta; se afinan, no se cambian.
