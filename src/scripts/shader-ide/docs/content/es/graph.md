---
title: Grafo — relaciones de include
summary: Ver las relaciones de include alrededor de un archivo, columna a columna
section: reading
order: 40
updated: 2026-12-15
---

**Grafo** pone un archivo (el foco) en el centro y muestra sus relaciones `#include`: a la derecha los archivos que incluye, a la izquierda los que lo incluyen. Sirve para ver qué cabeceras trae un shader, quién usa una cabecera y por qué entra un archivo.

[![La vecindad de Lit.shader](/images/ide-help/graph.webp)](/images/ide-help/graph.webp)

## Elegir el foco

- Haz clic en un archivo del panel Archivos de la izquierda para convertirlo en el foco. Los archivos del espacio de trabajo están arriba, bajo `Assets`.
- Haz doble clic en un archivo del grafo, o selecciónalo y pulsa `Intro`, para que sea el nuevo foco. Los archivos que siguen se deslizan a su nuevo lugar.
- `‹` `›` a la izquierda de la barra de herramientas (o `Alt+←` `Alt+→`) recorren los archivos que fueron foco. Al lado está la ruta del archivo foco.

## Vecindad

- Cada columna es un paso. La primera columna de la derecha es lo que el foco incluye directamente (en orden de líneas; el número de la derecha es la línea del include), la primera de la izquierda lo que lo incluye directamente. Al principio se ven tres pasos del lado de los includes y dos del lado de quienes lo incluyen.
- `← Incluido por 2` e `Incluye 3 →` en la barra de herramientas cambian el número de pasos con `−` `+` (0–6).
- Una insignia como `+3` junto a un archivo cuenta los includes aún no mostrados. Haz clic (o pulsa `Espacio`) para abrir la siguiente columna de ese archivo; `−` la vuelve a cerrar.
- Una columna con más de 20 archivos se agrupa por carpetas. Al hacer clic en una carpeta aparecen 12 archivos y «N más». **Carpetas** en la barra de herramientas activa o desactiva el agrupado; al principio está desactivado.
- **Redundantes**: dibuja también, discontinuos, los includes directos que otro include también trae. Desactivado, quedan solo las líneas que ningún otro include cubre.
- En el lado de los includes, una línea de include que encuentra un archivo ya incluido (vacía por su include guard) se ve tenue, igual que su número de línea en la primera columna. Su descripción emergente dice por dónde entró primero el archivo.
- Cuando el foco es un `.shader`, la barra de herramientas muestra una lista de passes. Cada pass se preprocesa por separado; elige uno para ver solo sus includes. Los passes aparecen con su nombre y su etiqueta LightMode, por ejemplo `ForwardLit (UniversalForward)`.

## Estructura completa

- **Estructura completa** en la barra de herramientas coloca en capas todos los archivos a los que llega el foco. `Incluido por | Incluye` elige el lado, `→` `↓` de izquierda a derecha o de arriba abajo.
- Las líneas redundantes no participan en la disposición: se dibujan encima, así que **Redundantes** las muestra todas sin mover ningún archivo. Aun desactivado, se dibujan los includes redundantes del foco y del archivo seleccionado, los del foco con su línea de include (`:7`).
- Al principio la agrupación por carpetas está desactivada. Con **Carpetas**, los archivos de una carpeta van en una caja. Con más de 150 archivos las carpetas empiezan cerradas; haz clic en una para abrirla. La franja a la izquierda de una fila es su paquete (URP, Core, Built-in, espacio de trabajo).
- **Rutas**: clic derecho en un archivo y **Mostrar rutas hasta este archivo** deja iluminadas solo las rutas de include entre el foco y ese archivo: la respuesta a «¿por qué entra este archivo?». **Borrar rutas** abajo o `Esc` lo termina. La ruta que el preprocesador toma realmente primero se dibuja más gruesa.

## Selección y menú

- Un clic en un archivo lo deja brillante junto con sus líneas y los archivos a los que llegan, y atenúa el resto. Un clic en vacío o `Esc` lo quita.
- Haz clic en el grafo y muévete entre archivos con las flechas.
- Menú contextual: centrar en este archivo, mostrar rutas hasta él, abrir en Shaders (archivos del espacio de trabajo: Workspaces), copiar la ruta.
- Los archivos del espacio de trabajo (`Assets/…`) tienen una franja verde a la izquierda; sus líneas de include siguen las mismas reglas que el análisis del editor.

## Jerarquía de includes

- En la página Grafo, la barra izquierda añade la vista **Includes**: el archivo foco desplegado en el orden en que lo lee el preprocesador (se suponen guardas de include).
- Un archivo que ya entró antes aparece atenuado; su descripción dice dónde entró primero. Un `.shader` tiene una rama por pass.
- Los botones de arriba cambian entre los árboles `Incluye` e `Incluido por`. Un clic en una fila selecciona el mismo archivo en el grafo, un doble clic lo convierte en foco. El número de la derecha abre esa línea de include en el editor.

## Moverse

- Arrastra el vacío para desplazarte; acerca o aleja con la rueda, el panel táctil o dos dedos. Doble clic en vacío para ajustar todo.
- A la derecha de la barra de herramientas: `−` `+` zoom, el porcentaje vuelve al 100 %, ajustar, centrar el foco.
- La barra inferior dice lo que ves: los includes del foco (cuántos hacen falta directamente), quién lo incluye, los archivos mostrados, el archivo seleccionado.
