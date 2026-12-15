---
title: Buscar archivos
summary: Búsqueda y filtros del panel Archivos, la pestaña Archivos y una página para cada archivo
section: reading
order: 10
updated: 2026-12-10
---

## Panel Archivos

El panel Archivos de la izquierda es un árbol por paquete: **URP**, **URP Config**, **Core** y **Built-in** (los `.cginc` heredados), en ese orden. El número junto a una carpeta indica cuántos archivos contiene. Haz clic en un archivo para abrirlo en una pestaña del editor. Con el teclado, `↑`/`↓` cambian de fila, `→` abre una carpeta, `←` la cierra o va a la carpeta superior, y `Ctrl(Cmd)+Shift+C` copia la ruta relativa.

## Búsqueda y filtros

[![Búsqueda de archivos y filtros](/images/ide-help/files-filter.webp)](/images/ide-help/files-filter.webp)

- Escribe parte de un nombre de archivo o de una ruta en el cuadro de búsqueda y el árbol se convierte en una lista de resultados. La búsqueda no distingue mayúsculas y minúsculas, y la parte que coincide se resalta.
- El botón de filtro a la derecha del cuadro de búsqueda acota la búsqueda por **paquete** y **tipo de archivo** (`.shader`, `.hlsl`, `.cginc`, `.compute`). El botón muestra cuántos filtros están activos.
- Pulsa `/` o `Ctrl(Cmd)+P` en cualquier parte del editor para saltar al cuadro de búsqueda.

## Pestañas y menú contextual

- Arrastra las pestañas para reordenarlas. `Ctrl(Cmd)+W` cierra la pestaña actual.
- Haz clic derecho en una pestaña o en un archivo de la lista para:
  - **Abrir**: abre el archivo en una pestaña del editor (en la lista de archivos).
  - **Ver en el grafo**: abre la página Graph con este archivo como raíz.
  - **Copiar ruta relativa**: copia la etiqueta del archivo, por ejemplo `Packages/com.unity.render-pipelines.universal/ShaderLibrary/Lighting.hlsl`.
  - **Exportar archivo**: descarga el archivo.
  - **Copiar al espacio de trabajo**: copia un archivo de paquete de solo lectura a los espacios de trabajo para poder modificarlo. Consulta [Espacios de trabajo](?doc=workspaces).
  - **Cerrar la pestaña actual**, **Cerrar todas las pestañas**.
- Al hacer clic derecho en una carpeta aparecen **Copiar ruta relativa**, **Contraer todo** y **Expandir todo** (todo lo que hay debajo de esa carpeta).

## Pestaña Archivos

**Archivos**, en el extremo derecho del menú superior, es una página que lista todos los archivos fuente por carpeta. Sirve para repasar la lista sin el IDE.

## Una página para cada archivo

Cada archivo de paquete tiene su propia dirección. `Lighting.hlsl`, por ejemplo, está en `/urp/ShaderLibrary/Lighting.hlsl/`. Al abrirla, el IDE arranca con ese archivo abierto, y al desplegar la franja **Full source** de abajo se ve todo el código como texto plano. Los buscadores encuentran el código fuente a través de estas direcciones. La dirección es la misma en todos los idiomas: el IDE se muestra primero en inglés y después en el último idioma en que lo usaste.
