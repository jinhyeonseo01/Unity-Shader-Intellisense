---
title: Solución de problemas
summary: Problemas habituales y cómo resolverlos
section: reference
order: 20
updated: 2026-12-10
---

## «Se ha publicado una versión más reciente del sitio»

La pestaña abierta sigue usando el índice de código fuente de la versión anterior. Recarga la página para abrirla de nuevo con el índice nuevo. Tus pestañas abiertas y tus posiciones vuelven casi todas.

## El índice de código fuente o los símbolos no se cargan

Un problema de red impidió cargar los archivos del índice. Haz clic en **Reintentar** en el aviso y, si no basta, en **Recargar**. Comprueba también que una red de empresa o una extensión del navegador no esté bloqueando los archivos de `/generated/`.

## Ir a la definición (`F12`) no hace nada o lleva a un sitio raro

- Puede que el navegador use `F12` para sus herramientas de desarrollo. Usa `Ctrl(Cmd)+Enter` o `Ctrl(Cmd)`+clic.
- Comprueba que el cursor no esté dentro de un comentario o una cadena.
- Un nombre dentro de un bloque `#if` atenuado (que no se compila) puede llevar a la definición de otra rama. Cambia las palabras clave en el [analizador](?doc=analyzer-keywords) para que ese bloque quede activo.
- Justo después de abrir un archivo, los resultados pueden estar incompletos hasta que termine el análisis. La barra de herramientas muestra qué se está cargando y cuánto falta (por ejemplo `16/33 · 48%`). Vuelve a probar cuando desaparezca el indicador.

## Hay demasiado código atenuado

Las palabras clave actuales no compilan esos bloques.

- En un archivo `.hlsl`, comprueba que el analizador eligió el **.shader anfitrión** y el **pase** correctos.
- Elige otro preajuste o activa palabras clave individuales.
- Si no quieres ninguna atenuación, desactiva **Atenuar código inactivo** en [Ajustes](?doc=display-settings).

## No encuentro el analizador ni los ajustes

Ábrelos con los botones que hay debajo del separador de la barra izquierda. Solo existen en las páginas de código (Shaders, Espacios de trabajo), no en Índice, Grafo ni Documentos. Con 980px de ancho o menos, los botones pasan al extremo izquierdo de la barra de herramientas del editor y se abren como un cajón sobre el editor.

## No puedo editar

- Los archivos de paquete de la página Shaders son de solo lectura. Clic derecho → **Copiar al espacio de trabajo** para copiar uno y modificar la copia.
- En los espacios de trabajo, comprueba que el modo de la barra de herramientas sea **Edición**.

## Un enlace compartido no abre la misma vista

Las apps de chat y el correo suelen cortar las direcciones largas. Comprueba que la dirección llegó completa, y envía un espacio de trabajo grande como ZIP.

## Quiero empezar de cero

En [Ajustes](?doc=display-settings), elige **Restablecer todo** (solo los ajustes; cada grupo tiene también su propio botón), **Borrar historial** (solo el historial reciente) o **Restablecer datos** (también los archivos de los espacios de trabajo; no se puede deshacer).
