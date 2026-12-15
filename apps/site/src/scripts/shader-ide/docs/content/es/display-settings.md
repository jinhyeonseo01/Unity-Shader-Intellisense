---
title: Ajustes y restablecimiento
summary: Atenuación de código inactivo, ajuste de línea, zoom del código, historial, restablecimiento y depuración
section: analysis
order: 20
updated: 2026-12-10
aliases: [intellisense-general-tab, intellisense-cache-and-reset]
---

Ábrelos con el botón **Ajustes** (controles deslizantes) de la barra izquierda. Tienen cuatro partes: Editor, Historial y datos, Restablecer ajustes y Depuración.

[![Panel de ajustes](/images/ide-help/display.webp)](/images/ide-help/display.webp)

## Editor

- **Atenuar código inactivo** (activado por defecto): atenúa los bloques `#if` que las palabras clave actuales no compilan y pone en gris sus símbolos. Qué bloques se compilan depende de [Analizador y palabras clave](?doc=analyzer-keywords). El mismo interruptor está arriba del panel del analizador.
- **Intensidad de atenuación**: Suave, Media (predeterminada) o Fuerte, cuánto se apaga el código atenuado. Suave lo deja legible con sus colores.
- **Ajustar líneas largas** (desactivado por defecto): las líneas largas se ajustan al ancho del editor, sin desplazarte en horizontal.
- **Zoom del código**: el mismo control que el zoom de la esquina inferior derecha del editor. Las pantallas anchas y estrechas recuerdan su propio zoom; haz clic en el porcentaje para volver al valor predeterminado.

## Historial y datos

- **Historial reciente** vuelve a abrir la próxima vez tus últimas pestañas y el estado de cada página. Si el historial ya no coincide con los datos del sitio (por ejemplo, tras un despliegue que cambió archivos), se descarta solo. **Borrar historial** borra solo este historial.
- **Datos de los espacios de trabajo**: **Restablecer datos** elimina todos los archivos de los espacios de trabajo con sus pestañas y su elección de shader y pase. Pide confirmación y no se puede deshacer, así que exporta antes en ZIP los archivos que necesites.

## Restablecer ajustes

Cada botón devuelve un grupo a sus valores predeterminados; **Restablecer todo** restablece todos los grupos tras confirmar. Los archivos de los espacios de trabajo, el historial y la depuración no se tocan. Pasa el ratón sobre un botón para ver qué abarca.

- **Editor**: atenuación y su intensidad, ajuste de línea, zoom del código (pantallas anchas y estrechas) y ancho del panel lateral.
- **Palabras clave**: el preajuste de material, el entorno de renderizado (con la plataforma) y las palabras clave que añadiste.
- **Shader y pase**: el shader y el pase elegidos para cada archivo. Para restablecer solo el archivo actual, usa **Restablecer shader y pase** en el panel del analizador.

## Depuración: seguimiento en tiempo de ejecución

Para desarrolladores. Al activarlo, registra en la consola del navegador lo que hacen la página y el worker de análisis. Se aplica al instante sin recargar, y restablecer no lo cambia. Al informar de un problema, un registro de la consola ayuda mucho a encontrar la causa.
