---
title: Primeros pasos
summary: Qué hace este IDE y cómo está organizada la pantalla
section: start
order: 10
updated: 2026-12-15
aliases: [overview]
---

Este IDE lee en el navegador el código fuente de los shaders de los paquetes URP y Core de Unity 6, sin instalar nada. Pasa el puntero sobre un identificador para ver dónde está definido y pulsa `F12` para seguir una definición hasta otro archivo. Activa y desactiva palabras clave (`#pragma multi_compile`) y los bloques `#if` que no se compilan con ellas se atenúan. Para probar cambios por tu cuenta, crea archivos en **Espacios de trabajo** o copia allí un archivo de un paquete.

## Organización de la pantalla

[![Organización de la pantalla del IDE](/images/ide-help/layout.webp)](/images/ide-help/layout.webp)

1. **Menú superior**: Shaders (leer código), Espacios de trabajo (editar tus propios archivos), Índice (búsqueda de símbolos), Grafo (relaciones de include), Documentos (esta ayuda), Archivos (todos los archivos fuente). El selector de idioma está a la derecha del todo.
2. **Botones de panel** (arriba de la barra izquierda): **Archivos** (el árbol de archivos por paquete, con búsqueda; consulta [Buscar archivos](?doc=files-and-search)) y **Esquema** (las funciones, structs y macros del archivo actual).
3. **Botones de herramientas** (debajo del separador): el **Analizador** (shader anfitrión, pase, palabras clave) y los **Ajustes**.
4. **Panel lateral**: aquí se abre el panel o la herramienta elegida. Solo se ve uno a la vez, y al principio está abierto el panel Archivos. Vuelve a pulsar el botón activo para contraerlo.
5. **Barra de herramientas del editor**: atrás y adelante, modo lectura/edición, exportar, copiar enlace y copiar inserción.
6. **Editor**: donde lees el código. Aquí funcionan el paso del puntero, ir a la definición y el autocompletado.
7. **Zoom**: a la derecha de la barra de estado bajo el editor. `−` y `+` cambian el zoom por pasos; haz clic en el número para volver al valor predeterminado.

Arrastra el borde derecho del panel lateral para cambiar su ancho (doble clic para el ancho predeterminado).

Una franja bajo el IDE muestra el nombre de la página actual. Pulsa **Mostrar introducción** para ver una breve introducción y enlaces a las demás páginas y a las páginas de código fuente.

## Tus primeros cinco minutos

1. En la pestaña **Primeros pasos**, abre un archivo desde una de las tarjetas temáticas (surface shaders, iluminación y BRDF, sombras…). Para otros archivos, pulsa `/` para saltar a la búsqueda de archivos.
2. Pasa el puntero sobre el nombre de una función para ver su firma y dónde está definida. Pulsa `F12` (o `Ctrl`+clic) para ir allí y `Alt+←` para volver. Hacer clic en la ubicación del hover también lleva allí.
3. Con un archivo `.hlsl` abierto, abre el **Analizador** (una lupa) en la barra izquierda. El shader y el pase que incluyen el archivo se eligen solos, y cambiar el preajuste cambia qué bloques se atenúan.
4. Para compartir tu posición actual, haz clic en **Copiar enlace** en la barra de herramientas. El archivo y la línea quedan en la dirección.

## Qué se guarda

- Las pestañas abiertas, las posiciones del cursor, el estado de los paneles y los ajustes del analizador se guardan en este navegador y vuelven la próxima vez que abras el IDE.
- Los archivos de los espacios de trabajo también se guardan en el almacenamiento del navegador. Borrar los datos del sitio los elimina, así que exporta como ZIP el trabajo importante.
- Un archivo y una línea en la dirección (`?file=…&line=…`) o un enlace compartido tienen prioridad sobre el estado guardado.

## Teléfonos y pantallas estrechas

[![Disposición en teléfono](/images/ide-help/mobile.webp)](/images/ide-help/mobile.webp)

Con 980px de ancho o menos, el área de código recibe todo el espacio posible.

- Los botones de la barra izquierda (Archivos, Esquema, Analizador, Ajustes) pasan al extremo izquierdo de la barra de herramientas del editor. Cada uno abre su vista como un cajón sobre el editor; toca fuera de él, o elige un archivo o un símbolo, para cerrarlo.
- El minimapa se oculta.
- Con muchas pestañas abiertas, desliza la tira de pestañas hacia los lados. El botón con el número en su extremo derecho abre la lista de pestañas abiertas, donde puedes cambiar a una o cerrarla.
- Con ancho de teléfono (640px o menos), el menú superior se reduce a un botón con el nombre de la página actual. Tócalo para ir a las demás páginas.
- Los botones de zoom flotan en la esquina inferior derecha del editor. Las pantallas estrechas empiezan en 50 %, bajan hasta 25 % y guardan su zoom aparte de las anchas.
- Sobre el código, arrastrar un dedo desplaza la vista sin abrir el teclado. Un toque sin moverse coloca el cursor para escribir. Pellizca con dos dedos para hacer zoom. Mantén un dedo quieto sobre un nombre para ver su hover; toca la ubicación que muestra para ir a la definición.
