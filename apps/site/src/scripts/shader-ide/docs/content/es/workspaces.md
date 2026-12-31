---
title: Espacios de trabajo
summary: Escribe y modifica shaders en una carpeta Assets virtual dentro del navegador
section: workspace
order: 10
updated: 2026-12-20
aliases: [workspace-files]
---

Los **Espacios de trabajo** te dan una carpeta `Assets/` virtual en el navegador para escribir shaders. Incluye los shaders de los paquetes, e ir a la definición, la información al pasar el puntero, el autocompletado y el análisis de palabras clave funcionan igual que en la página Shaders. No se toca ningún proyecto real de Unity.

[![Editar un shader en un espacio de trabajo](/images/ide-help/workspaces.webp)](/images/ide-help/workspaces.webp)

## Para empezar

1. Abre **Espacios de trabajo** en el menú superior.
2. Usa **Crear archivo** y **Crear carpeta** en la cabecera del panel Archivos, o haz clic derecho en una carpeta. Escribe el nombre en el árbol y pulsa `Enter`; `Esc` cancela.
3. Con el modo de la barra de herramientas en **Edición** puedes modificar el archivo enseguida. **Lectura** lo deja en solo lectura.
4. Los cambios se guardan en el navegador mientras escribes. `Ctrl(Cmd)+S` guarda el estado actual al instante.

## Varios espacios de trabajo

El nombre del espacio de trabajo, a la derecha de la fila `Assets`, abre el menú de espacios de trabajo. Lo que escribes va al cuadro de búsqueda de arriba y filtra la lista. Cada fila muestra cuántos archivos tiene y cuándo cambió por última vez, y el abierto lleva una marca; elige uno para cambiar a él.

- **Crear espacio de trabajo**: uno vacío, uno con un shader inicial (URP Unlit) que se abre enseguida, o uno lleno desde un ZIP y con el nombre del archivo.
- **Duplicar espacio de trabajo**: copia el abierto como "<nombre> copia" y abre el mismo archivo.
- **Renombrar espacio de trabajo**, `F2` en la fila `Assets` o **Renombrar...** en su menú contextual: escribes el nombre nuevo donde estaba el botón. `Enter` guarda, `Esc` cancela.
- **Eliminar espacio de trabajo** pregunta antes. Siempre queda al menos uno.

Un espacio vacío muestra **Nuevo shader**, **Nueva plantilla** (la lista de plantillas) e **Importar ZIP…** bajo la fila `Assets`, y recuerda que **Copiar al espacio de trabajo** trae shaders de los paquetes.

## Plantillas de archivo

| Plantilla | Con qué empieza |
|---|---|
| `.shader` (URP Unlit) | La predeterminada para `.shader`. Un shader sin iluminación con la forma de URP Unlit.shader: textura, color, alpha clip y niebla en un pase forward, el pase GBuffer que dibuja el renderizador deferred y pases DepthOnly y DepthNormalsOnly |
| `.shader` (URP Unlit, pases separados) | El mismo shader dividido como en URP: el `.shader` declara los pases e incluye `<nombre>Input.hlsl`, `<nombre>ForwardPass.hlsl` y `<nombre>GBufferPass.hlsl` |
| `.shader` (URP Lit, PBR) | Un shader PBR con la forma de URP Lit.shader: pases forward y GBuffer que comparten la etapa de vértices, normal map, sombras, lightmaps y GI de sondas, más los pases ShadowCaster, DepthOnly, DepthNormals y Meta |
| `.shader` (URP Lit, pases separados) | El mismo shader dividido como en URP: `<nombre>Input.hlsl`, `<nombre>PassCommon.hlsl` (la etapa de vértices compartida), `<nombre>ForwardPass.hlsl` y `<nombre>GBufferPass.hlsl` |
| `.shader` (URP Simple Lit, Blinn-Phong) | Un shader iluminado solo forward con normal map, sombras, luces adicionales, lightmaps y GI de sondas, más los pases ShadowCaster, DepthOnly, DepthNormalsOnly y Meta |
| `.shader` (uGUI Image / Canvas UI) | Un shader de UI que maneja el stencil de Mask, `UNITY_UI_CLIP_RECT` y `UNITY_UI_ALPHACLIP` |
| `.shader` (URP Fullscreen Blit / PostFX) | Un efecto de pantalla completa sobre `Blit.hlsl` de Core (`Vert`, `_BlitTexture`) |
| `.shader` (URP Particles Unlit) | Un shader de partículas escrito por completo en el archivo: color de vértice, modo de mezcla, niebla y partículas suaves |
| `.urtshader` (Unified RT) | Un punto de entrada de Unified Ray Tracing y un archivo HLSL asociado. El análisis usa el backend de cómputo. |
| `.hlsl` (URP helper include) | Una función auxiliar para la luz principal con `Core.hlsl` y `Lighting.hlsl` |
| `.hlsl` (Shader Graph Custom Function) | Una función personalizada de Shader Graph en modo File (`_float` y `_half`) |
| `.hlsli` / `.cginc` | Un auxiliar compartido con include guard |
| `.compute` (RWTexture kernel) | Un ejemplo de kernel `CSMain` |
| `.txt` | Un archivo vacío |

Puedes guardar archivos `.shader`, `.urtshader`, `.hlsl`, `.hlsli`, `.cginc`, `.compute` y `.txt`; a un nombre sin una de estas extensiones se le añade `.hlsl`. **Nuevo archivo** empieza con la plantilla predeterminada de la extensión que escribas. **Nuevo desde plantilla**, en el menú contextual, empieza desde cualquier plantilla de arriba, con su nombre de archivo seleccionado para cambiarlo.

Las plantillas con pases separados crean todos sus archivos a la vez, uno junto a otro. Si un nombre ya existe, todos los archivos del grupo reciben el mismo número (`CustomLit_1.shader`, `CustomLit_1Input.hlsl`, …) y los includes lo siguen.

## Trabajar con el árbol de archivos

Con el foco en el panel de archivos:

- `↑`/`↓` cambian de fila, `→` abre una carpeta, `←` la cierra o va a la carpeta superior (las mismas teclas que el panel de archivos de Shaders).
- `F2` renombra en el sitio (queda seleccionado el nombre sin la extensión).
- `Supr` o `Retroceso` elimina la selección. Un solo elemento se borra al momento y **Deshacer** aparece unos segundos en la barra de herramientas; varios elementos preguntan antes.
- `Ctrl(Cmd)+Z` deshace el último movimiento, cambio de nombre o borrado del árbol (el editor tiene su propio deshacer).
- `Ctrl(Cmd)+C` / `X` / `V` copian, cortan y pegan; `Ctrl(Cmd)+D` duplica.
- `Ctrl(Cmd)+Shift+C` copia la ruta relativa (relativa a `Assets`, p. ej. `Shaders/Toon.hlsl`).
- `Ctrl(Cmd)` y `Shift` seleccionan varios elementos. Eliminar y arrastrar los toman todos; los demás comandos se aplican al último seleccionado.
- El menú contextual tiene Abrir, Ver en el grafo (la página Graph con este archivo como raíz), Nuevo archivo, Nuevo desde plantilla, Nueva carpeta, Cortar, Copiar, Pegar, Duplicar, Copiar ruta relativa, Renombrar, Eliminar, Contraer todo y Expandir todo.

Arrastrar y soltar:

- Suelta elementos sobre una carpeta para moverlos; toda la selección se mueve junta. Mantén `Ctrl` (`Option` en Mac) para copiar.
- Si te detienes sobre una carpeta cerrada, se abre. Cerca del borde superior o inferior el árbol se desplaza.
- Si el nombre ya existe allí, elige **Reemplazar** o **Conservar ambos** (un nombre numerado).
- Los archivos y carpetas que arrastras desde tu equipo se importan en esa carpeta, y un ZIP se descomprime. Los archivos no admitidos se omiten.
- Suelta archivos del árbol en el editor o en la barra de pestañas para abrirlos.

La raíz `Assets` no se puede mover ni eliminar; renombrarla renombra el espacio de trabajo.

## Cambiar un archivo de paquete — Copiar al espacio de trabajo

Los archivos de la página Shaders son de solo lectura. Clic derecho en una pestaña o en un archivo de la lista → **Copiar al espacio de trabajo** lo copia en `Assets/Localized/...` y cambia a los espacios de trabajo. `Packages/com.unity.render-pipelines.universal/Shaders/Lit.shader`, por ejemplo, pasa a ser `Assets/Localized/com.unity.render-pipelines.universal/Shaders/Lit.shader`. El original queda como está y tú experimentas con la copia.

## Rutas de include

- Incluye los archivos de paquete con la misma ruta que en Unity: `#include "Packages/com.unity.render-pipelines.universal/ShaderLibrary/Lighting.hlsl"`.
- Entre archivos del espacio de trabajo, usa una ruta relativa (`#include "ToonLighting.hlsl"`, `"../Common.hlsl"`) o una ruta `Assets/...`. **Copiar ruta relativa** en el árbol te da la ruta exacta.

## Problemas y correcciones rápidas

Mientras editas, el editor subraya los problemas del archivo: en rojo el código que el compilador de Unity rechaza (un tipo desconocido, un constructor con un número de componentes incorrecto, una llamada que ninguna sobrecarga acepta, un swizzle que el tipo no tiene, un miembro que la estructura no declara, un `#pragma vertex` cuya función no existe, una función que nunca devuelve su valor, un error de sintaxis, un nombre declarado dos veces, una función de entrada sin sus semánticas) y en amarillo las advertencias (un nombre que ningún archivo incluido declara, un vector que pierde componentes sin avisar, una variable local que nunca se usa). En un `.shader`, los nombres de `Properties` se comparan con las variables HLSL que establecen, por ejemplo una propiedad sin variable, un tipo que no puede recibir el valor o un toggle cuya keyword ningún pass declara; el azul marca lo que solo impide que el SRP Batcher dibuje el shader. Pasa el puntero sobre el subrayado para leer el mensaje. Algunos tienen corrección: **Quick Fix…** en la ventana emergente o la bombilla al inicio de la línea. Los hábitos de C# como `Vector3`, `Mathf.Lerp` y `new float3(...)` se corrigen a su forma en HLSL, igual que los nombres de GLSL como `vec3` y `mix`. Un nombre o una palabra de ShaderLab mal escritos se sustituyen por los más parecidos, y una variable local sin usar se elimina.

## Exportar y cargar un ZIP

- **Exportar ZIP** (menú **⋯** del explorador): descarga todo el espacio de trabajo como ZIP. Las rutas del ZIP omiten `Assets/`.
- **Cargar ZIP** (menú **⋯** del explorador): elige un ZIP y luego los tipos de archivo que quieres importar. Los archivos con la misma ruta se sobrescriben.

## Compartir con un enlace o una inserción

En los espacios de trabajo, **Copiar enlace** y **Copiar inserción** comprimen los archivos del espacio de trabajo en la dirección, de modo que quien la abra obtiene los mismos archivos. Una inserción es de solo lectura por defecto; añade `embedMode=editable` a la dirección para que la inserción de un espacio de trabajo sea editable. Un espacio de trabajo grande genera una dirección larga que las apps de chat pueden cortar, así que envía un ZIP en su lugar.
