---
title: Analizador y palabras clave
summary: Shader y pase, entorno de renderizado, preajustes de material y palabras clave, y código atenuado
section: analysis
order: 10
updated: 2026-12-27
aliases: [intellisense-analyzer-host-pass, intellisense-direct-links-and-macros, intellisense-detailed-settings]
---

Un shader de Unity se compila de forma distinta para cada combinación de palabras clave. Que una palabra clave declarada como `#pragma multi_compile _ _MAIN_LIGHT_SHADOWS_CASCADE` esté activa decide qué bloques `#if` entran y cuáles se quedan fuera. El IDE evalúa los `#if` con las palabras clave que elegiste y **atenúa los bloques que no se compilan**. Ir a la definición y la información al pasar el puntero también siguen la rama activa.

En los espacios de trabajo, la información al pasar el puntero, el autocompletado, la ayuda de firma y el salto a la definición pueden usar una combinación temporal de palabras clave para la línea inactiva del cursor. La información al pasar el puntero muestra un `+` delante de cada palabra clave añadida. El perfil del analizador sigue controlando el atenuado.

En los espacios de trabajo, el autocompletado de `#` y `#pragma` muestra nombres de directivas. En las condiciones `#if` sugiere las palabras clave declaradas y las macros predefinidas del Pass.

[![Los bloques #if que no se compilan con las palabras clave actuales aparecen atenuados](/images/ide-help/inactive-code.webp)](/images/ide-help/inactive-code.webp)

Esas palabras clave se eligen en el **Analizador**.

## Abrir el analizador

- El botón **Analizador** (una lupa) de la barra izquierda. Se abre en el panel lateral; vuelve a pulsarlo para plegarlo. En pantallas estrechas el botón está en el extremo izquierdo de la barra de herramientas del editor y el analizador se abre como un cajón sobre el editor.
- El panel tiene un resumen arriba y tres secciones debajo: **Shader y pase**, **Entorno de renderizado** y **Palabras clave**. El ⓘ junto al título de una sección abre esta página.

[![Panel del analizador](/images/ide-help/analyzer.webp)](/images/ide-help/analyzer.webp)

## El resumen

El recuadro de arriba indica con qué se analiza el archivo ahora mismo.

- El shader y el pase, por ejemplo `Lit.shader › ForwardLit (UniversalForward)`.
- Cuántas palabras clave activa el entorno de renderizado en el pase Forward y cuántas de ellas cambiaste a mano. Pasa el ratón sobre el segundo número para ver cuáles. **Revertir** les devuelve los valores del entorno.
- El interruptor **Atenuar código inactivo**. Es el mismo ajuste que en [Ajustes](?doc=display-settings), así que puedes activarlo y desactivarlo mientras cambias palabras clave.

## Shader y pase

Una cabecera `.hlsl` no conoce sus palabras clave por sí sola: las declara el pase del shader que la incluye.

- **Shader**: el shader que usa esta cabecera. Empieza siendo aquel en el que el índice analiza la cabecera. `LitForwardPass.hlsl`, por ejemplo, recibe `Lit.shader`.
- **Pase**: los pases de ese shader que incluyen este archivo, por nombre y etiqueta LightMode. **Automático** es el pase que usa el índice: primero un pase Forward; si no hay, el que tiene menos archivos (`Automático: ForwardLit (UniversalForward)`). Elige otro pase para analizar el archivo en él.
- Un archivo `.shader` tiene sus propios pases, así que su shader es el propio archivo. Se analiza en cada pase, y el programa propio de cada pase se muestra según lo compila ese pase. El código que comparten varios pases, como `HLSLINCLUDE`, puede compilarse distinto en cada uno, así que **Pase** elige cómo se muestra: la atenuación, los colores de símbolos, el hover y ir a la definición siguen a ese pase. **Automático** es el pase Forward (si no hay, el primero).
- Un archivo `.compute` tiene kernels en lugar de pases. Unity lo compila para cada uno, con las macros que siguen a su nombre en `#pragma kernel`, así que **Pase** muestra los kernels y elige según cuál se ve el archivo. **Automático** es el primer kernel.
- Una cabecera que ningún pase de shader incluye, y un archivo del espacio de trabajo, se analizan por sí solos.

## Entorno de renderizado

Aquí eliges ajustes como en el inspector del URP Asset de Unity. El IDE analiza con las palabras clave de URP y los defines de plataforma que activan esos ajustes.

- **Plataforma**: la API gráfica para la que compilas (D3D11, Vulkan Android, Metal iOS…). Cada plataforma cambia los defines que añade Unity (`SHADER_API_*`, `UNITY_NO_DXT5nm`, etc.). Las plataformas que no se pudieron medir directamente se marcan como **inferida**. La predeterminada es D3D12: con ella dibuja un proyecto nuevo el editor de Windows de la versión de Unity de estas fuentes.
- **Preajuste de entorno**: **PC Forward+** (el PC_RPAsset de la plantilla de URP), el mismo asset con otra ruta de renderizado (**PC Forward**, **PC Deferred**, **PC Deferred+**), **Mobile Forward** (Mobile_RPAsset) y **Desactivado** (sin palabras clave de URP). Cambia cualquier valor de los grupos de abajo y pasa a ser **Personalizado**. Las suposiciones de escena, la plataforma y los ajustes de Player se quedan como están.
- Los ajustes de abajo están agrupados según dónde los decide Unity. **Nivel de calidad** reúne lo que cambia con el nivel de calidad: **URP Asset** (luces, sombras, sondas, MSAA), **Renderer** (ruta de renderizado), **Renderer Features** (SSAO, decals, reflejos en espacio de pantalla y más) y **Quality**. **Todo el proyecto** tiene un solo valor para todos los niveles de calidad: **Graphics** (exposición, atenuación de la luz, rotación de reflection probes) y **Player** (espacio de color, codificación de mapas normales), cuyos ajustes no cambian palabras clave, sino los defines que añade Unity. **Escena y cámara (supuestas)** es lo que los ajustes no deciden por sí solos: si la luz principal proyecta sombras, si una luz tiene cookie, el modo de iluminación de las luces mixtas, la niebla, etc.
- Los apartados de cada grupo empiezan plegados, y el título plegado resume sus valores principales. **Buscar un ajuste**, arriba, deja solo los ajustes cuyo nombre coincide.

Otros pases como GBuffer y DepthNormals se analizan con las palabras clave que les corresponden (Deferred activa `_RENDER_PASS_ENABLED` solo en el pase GBuffer, por ejemplo).

## Preajustes de material

El **Preajuste de material** de la parte superior de **Palabras clave** elige las palabras clave que activan el material y el objeto. No toca el entorno de renderizado, así que cualquier preajuste combina con cualquier preajuste de entorno.

| Preajuste | Pase | Qué activa |
|---|---|---|
| None | — | Ninguna palabra clave de material |
| Lit | Lit ForwardLit | GPU instancing, mapas de normales, metallic, occlusion y emission |
| ComplexLit | ComplexLit ForwardLit | Lit más clear coat (`_CLEARCOAT`) |
| Terrain Lit | TerrainLit ForwardLit | Lightmaps, mapas de normales y de máscara, mezcla por altura, normales de terreno por píxel |
| Lit + Lightmaps | Lit ForwardLit | Lit en un objeto con lightmap (`LIGHTMAP_ON`, lightmaps direccionales). Para Shadowmask, ajusta **Modo de iluminación de luces Mixed** en los supuestos de la escena |
| Lit + DOTS Instancing | Lit ForwardLit | DOTS instancing (Entities Graphics) en lugar de GPU instancing |
| Lit + Motion Vectors | Lit MotionVectors | GPU instancing, LOD cross-fade, velocidad precalculada |
| Lit + XR Single Pass | Lit ForwardLit | Lit más XR Single Pass Instanced (`STEREO_INSTANCING_ON`) |
| Unlit | Unlit Unlit | GPU instancing |
| SimpleLit | SimpleLit ForwardLit | GPU instancing, mapas de normales, specular y emission |
| BakedLit | BakedLit BakedLit | GPU instancing, mapa de normales, lightmaps (`LIGHTMAP_ON`, lightmaps direccionales) |
| Particles Unlit | ParticlesUnlit ForwardLit | Superficie transparente, partículas suaves |
| Particles Lit | ParticlesLit ForwardLit | Superficie transparente, mapa de normales, partículas suaves |
| SpeedTree8 | SpeedTree8 ForwardLit | GPU instancing, mejor calidad de viento, mapa de normales, variación de tono |

Otras configuraciones son un preajuste de entorno más un ajuste: Deferred y Deferred+ son preajustes de entorno, las calcomanías están en **Renderer Features**, la rotación de reflection probes en **Graphics**, los Adaptive Probe Volumes en **URP Asset**, y una luz con cookie es un supuesto de la escena.

Si cambias una palabra clave después de elegir un preajuste, su nombre pasa a **Personalizado**.

## Palabras clave

[![Lista de palabras clave](/images/ide-help/keywords.webp)](/images/ide-help/keywords.webp)

Debajo del preajuste de material activas y desactivas palabras clave una a una. Pulsa una fila para cambiarla; pasa el ratón sobre ella para ver dónde se declara o qué hace.

- El cuadro de búsqueda encuentra palabras clave por nombre y despliega los grupos que tienen coincidencias.
- Pulsa el título de un grupo para plegarlo o desplegarlo; el número a su lado cuenta sus entradas. Solo **Palabras clave de este shader** empieza desplegado.
- **Palabras clave de este shader** lista las palabras clave por línea `#pragma` (grupo de palabras clave). Un grupo con una sola palabra clave (`multi_compile _ _FOG`) es un interruptor; uno con varias es una lista de la que eliges una (**Desactivado** apaga todo el grupo). Una palabra clave que decide el entorno de renderizado indica el motivo: **Activada** con los ajustes que la activaron, o **Desactivada** con los ajustes que la activarían si cambiaras uno solo.
- Si activas o desactivas una palabra clave que decide el entorno de renderizado, su fila se marca como **cambiada**, con una línea que dice en qué sentido. El resumen cuenta estos cambios y **Revertir** los deshace.

| Sección | Qué contiene |
|---|---|
| Palabras clave de este shader | Todas las palabras clave que los pases que analizan este archivo declaran con `#pragma`. Las que también están en una sección de abajo indican cuál |
| URP Asset / Renderer | Luz principal y luces adicionales, sombras y sombras suaves, light layers y cookies, la ruta de renderizado (cluster light loop, native render pass, normales del G-buffer), rendering layers, LOD cross-fade, salida alfa, atenuación de la luz, exposición |
| GI / Sondas | Probe volumes, evaluación SH, mezcla, box projection y atlas de reflection probes, muestreo bicúbico de lightmaps, mezcla Shadowmask y Subtractive |
| Renderer Features | Palabras clave que activa una Renderer Feature: oclusión ambiental e irradiancia en espacio de pantalla, sombras en espacio de pantalla, calcomanías DBuffer, reflejos en espacio de pantalla, niebla volumétrica |
| Estado del objeto / motor | Palabras clave que el motor fija en cada draw: lightmaps en el objeto, instancing, modo de niebla, estéreo XR, el pase de sombras de luces puntuales, vistas de depuración |
| Material | Palabras clave que fija el inspector del material (Lit, SimpleLit, ComplexLit, Terrain, Particles), como `_NORMALMAP` y `_EMISSION` |
| Shader Graph | Defines que Shader Graph escribe en los shaders que genera: `SHADERGRAPH_PREVIEW` (todas las vistas previas del editor de grafos) y `SHADERGRAPH_PREVIEW_MAIN` (la vista previa principal). Actívalos para leer un archivo Custom Function tal como lo compila una vista previa. Como los ajustes de Unity, están definidos aunque no haya declaración |
| Ajustes de Unity Player | Defines que Unity fija a partir de los ajustes de Player, no palabras clave (espacio de color, codificación de lightmaps y mapas de normales, precisión de shaders, texturizado virtual, pre-transform de Vulkan). Activados, se definen como 1 aunque no haya declaración |
| Posprocesado | Palabras clave de los pases de posprocesado, final blit, salida HDR, escalado y lens flare |
| 2D / Naturaleza / Utilidades | Palabras clave de luces y sprites 2D, SpeedTree, iluminación diferida, SSAO, reflejos en espacio de pantalla, y pases de copia y blit |
| Tus palabras clave | Nombres que no están en las listas y que añadiste tú (**Añadir**). Se guardan en este navegador |

> De un grupo (`multi_compile _ A B C`) solo hay una palabra clave activa a la vez. **Palabras clave de este shader** respeta esa regla. Activar varias palabras clave del mismo grupo en los otros grupos da una combinación que Unity nunca compila.

## Guardar y volver atrás

- El entorno de renderizado, las palabras clave y tus propias palabras clave se guardan en este navegador.
- **Exportar ajustes** e **Importar ajustes**, al pie del panel, guardan en un archivo la combinación de palabras clave y el entorno de renderizado (plataforma, ajustes, suposiciones de escena, palabras clave cambiadas) y los vuelven a cargar. Al importar un archivo antiguo sin entorno se conserva el entorno actual; las palabras clave que difieren de él cuentan como cambiadas.
- **Restablecer shader y pase** devuelve a automático el shader y el pase del archivo actual.
- **Revertir**, en el resumen, devuelve a los valores del entorno solo las palabras clave que cambiaste.
- **Restablecer todo**, en [Ajustes](?doc=display-settings), lo devuelve todo al inicio, incluidas las palabras clave, los preajustes y el entorno de renderizado.
