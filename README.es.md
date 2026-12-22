<img src="public/icon.svg" width="64" height="64" alt="Logo de Lily">

# Lily

[Português](README.md) · [English](README.en.md) · Español

Solo X minutos de cada sitio cada Y de tiempo.

Extensión para Firefox y Zen, con interfaz monocromática y datos guardados en tu navegador. Hecha con Svelte 5, TypeScript y WXT.

[Descargar la última versión](https://github.com/juicerq/lily/releases/latest) · [Reglas y arquitectura (portugués)](docs/spec.md) · [Licencia MIT](LICENSE)

![Ajustes de Lily con minutos por ciclo, reglas por sitio y preferencias](docs/images/options.png)

Disponible en español, inglés y portugués de Brasil. La interfaz sigue el idioma del navegador y usa inglés para los idiomas no compatibles. Las fechas siguen el idioma de la interfaz; las horas se muestran en formato de 24 horas, en tu zona horaria local, y la semana empieza el lunes.

## Cómo funciona

Define cuánto tiempo puede ocupar cada sitio en un ciclo: por ejemplo, 10 minutos de YouTube cada 1h. El ciclo empieza con el primer uso después de que expire el ciclo anterior. Cuando se acaban los 10 minutos, Lily bloquea el sitio hasta completar la hora; los minutos que no usaste caducan.

- **Regla por sitio:** X minutos cada Y de tiempo, con ciclos de 30 min, 1h, 2h, 4h, 8h, 12h o 24h. X debe ser menor que Y. Un límite de 0 mantiene el sitio siempre bloqueado.
- **Ciclo bajo demanda:** empieza con el primer uso después del ciclo anterior. Si la pestaña sigue activa en el cambio, el nuevo ciclo empieza exactamente en el cambio.
- **Tiempo de uso:** cuenta en la pestaña activa de la ventana en primer plano. Se pausa tras 60s sin interacción, salvo si se reproduce contenido multimedia.
- **Avisos:** notificación 1 min antes de que se acabe el tiempo de un sitio.

### Tu semana

La página de la semana empieza con el total y una columna de puntos por día, en la que cada punto vale unos minutos. La tabla muestra el tiempo y los intentos bloqueados de cada sitio en cada día, y el mapa muestra a qué horas ocurrieron. Haz clic en un sitio para destacar solo sus datos. Guarda o copia un recibo PNG que muestra solo los sitios de la lista.

![Página de la semana con columnas de puntos por día, tabla por sitio y día, mapa de horas y recibo PNG](docs/images/week.png)

Ábrela desde la ventana emergente o la configuración. El historial conserva las últimas 12 semanas.

### En la barra del navegador

La ventana emergente muestra el tiempo restante de la pestaña actual en el ciclo, con un punto por minuto en límites de 5 a 30 minutos, la regla de cada sitio y cuándo empieza el próximo ciclo.

<img src="docs/images/popup.png" width="340" alt="Ventana emergente de Lily con 6 minutos restantes en Twitch en este ciclo y la regla de 10 minutos cada 1 hora">

### Cuando es hora de parar

La pantalla de bloqueo muestra la cuenta atrás para el próximo ciclo, cuánto del ciclo es uso y cuánto es pausa, y explica la regla del sitio. Si alguien comparte una publicación de X o Instagram, «Ver solo esta publicación» la muestra sin el feed ni permitir el acceso al sitio. Los perfiles de Instagram funcionan igual con «Ver solo este perfil».

![Pantalla de bloqueo de YouTube con cuenta atrás para el nuevo ciclo, puntos de uso y pausa del ciclo y opción de cerrar la pestaña](docs/images/blocked.png)

Las capturas usan la interfaz real de la extensión con datos de ejemplo.

## Instalar

### Zen

1. Descarga el archivo `.xpi` en [Releases](https://github.com/juicerq/lily/releases/latest).
2. En `about:config`, cambia `xpinstall.signatures.required` a `false` para permitir el paquete sin firma.
3. En `about:addons`, abre el menú del engranaje → **Instalar complemento desde archivo** y elige el `.xpi`.

Después de instalar, el navegador consulta [`updates.json`](updates.json) para buscar nuevas versiones publicadas en este repositorio.

### Firefox

Requiere Firefox 140 o posterior.

## Privacidad

La configuración, los contadores, las últimas 12 semanas de historial y el registro de diagnóstico se guardan localmente en el navegador. El historial incluye tiempo por dominio de sitios fuera de la lista para sugerir nuevos sitios; nunca sale del navegador y la imagen exportada muestra solo los sitios de la lista. Lily no envía datos de uso a servidores, no usa analítica e incluye las fuentes en el paquete. El navegador consulta GitHub para actualizar las instalaciones por `.xpi`. Las publicaciones o perfiles insertados se cargan desde X o Instagram cuando eliges verlos.

Los permisos permiten observar pestañas y navegación para contar el uso y redirigir sitios bloqueados, detectar inactividad, programar alarmas de límite y aviso, guardar datos y mostrar avisos. Más detalles en la [especificación (portugués)](docs/spec.md).

## Licencia

Código bajo la [licencia MIT](LICENSE). Las fuentes Doto y Space Mono se distribuyen bajo la SIL Open Font License; los textos están en [`public/fonts`](public/fonts).
