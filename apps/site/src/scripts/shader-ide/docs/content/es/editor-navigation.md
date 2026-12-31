---
title: Leer código e ir a las definiciones
summary: Información al pasar el puntero, ir a la definición, esquema, y enlace, inserción y exportación
section: reading
order: 20
updated: 2026-12-20
aliases: [intellisense-basics]
---

Los archivos de la página Shaders son de solo lectura, pero todo lo necesario para leerlos funciona. Todos los símbolos de los paquetes están indexados de antemano, así que las definiciones de otros archivos y otros paquetes aparecen al instante.

## Información al pasar el puntero

[![Firma y ubicación de la definición al pasar el puntero](/images/ide-help/editor-hover.webp)](/images/ide-help/editor-hover.webp)

Pasa el puntero sobre una función, struct, macro o variable para ver su firma (o el cuerpo de la macro), su tipo y el archivo y la línea donde está definida.

Bajo la firma, las funciones, estructuras, macros y variables de Unity de uso frecuente muestran una breve descripción en inglés. El comentario escrito justo encima de la declaración también se muestra, como cita debajo de la descripción. En los espacios de trabajo, una función con sobrecargas indica cuántas tiene; el `+` al pie de la información las lista todas y `−` vuelve a plegarlas. En los espacios de trabajo, una macro que un `#if` comprueba pero que no está definida con las palabras clave actuales muestra su `#define` y las condiciones que lo rodean. También allí, una función de HLSL como `dot` o `atan2` muestra su firma con los tipos de la llamada, lo que hace y un enlace a la referencia de Microsoft.

Un nombre dentro del cuerpo de un `#define` se resuelve donde se expande la macro. Si el shader actual nunca expande esa macro, el nombre sigue enlazado: con la declaración que tiene al final del código compilado, y la información indica que la macro no se expande. Ir a la definición lleva a donde está escrito el nombre: un parámetro usado en el cuerpo de una macro lleva a su declaración en ese cuerpo, y un nombre que escribe una macro lleva al texto de la macro, no a la línea que la expande.

## Ayuda de parámetros

Mientras escribes una llamada en un espacio de trabajo, un cuadro sobre el cursor muestra los parámetros, con el que estás escribiendo resaltado, la misma descripción que al pasar el cursor y el comentario de encima de la declaración. Cubre tus funciones, las macros con parámetros (`SAMPLE_TEXTURE2D`: todas las definiciones de los archivos incluidos, empezando por la vigente) y las funciones intrínsecas de HLSL y los métodos de textura (`lerp`, `tex.Sample`). Si hay varias sobrecargas, `↑` / `↓` las recorren; el cuadro empieza por la que encaja con los argumentos ya escritos. Se abre con `(` y `,`, y `Ctrl(Cmd)+Shift+Space` lo vuelve a abrir. (`Alt+↑` / `Alt+↓` mueven la línea, como en el resto del editor.)

## Ir a la definición

- `F12`, `Ctrl(Cmd)`+clic, `Ctrl(Cmd)+Enter`: ir a la definición del símbolo bajo el cursor. Una definición en otro archivo se abre en una pestaña nueva.
- `Alt+←` / `Alt+→`: volver a donde estabas antes del salto, y avanzar de nuevo. Igual que los botones de flecha de la barra de herramientas.

> Si el navegador usa `F12` para sus herramientas de desarrollo, usa `Ctrl(Cmd)+Enter` o `Ctrl(Cmd)`+clic.

## Esquema

Ábrelo con el botón **Esquema** de la barra izquierda (en pantallas estrechas, en el extremo izquierdo de la barra de herramientas del editor). Lista las macros, structs y funciones del archivo actual con sus números de línea, y el cuadro de arriba las filtra por nombre. Haz clic en una entrada para saltar a su línea.

## Más funciones del editor

- `Ctrl(Cmd)+F` buscar, `Ctrl(Cmd)+G` ir a la línea, `F1` lista de comandos.
- En los espacios de trabajo, `Ctrl(Cmd)+Space` abre sugerencias de semánticas de HLSL, rutas de inclusión, argumentos de pragma y valores y etiquetas de ShaderLab. En una línea vacía de un bloque compatible se ofrecen fragmentos de código.
  En ShaderLab, al escribir `[` en un argumento que admite una referencia a una propiedad, se sugieren los nombres del bloque `Properties` del archivo actual.
- Zoom: `−` / `100%` / `+` a la derecha de la barra de estado bajo el editor, o `Ctrl(Cmd)`+rueda, `Ctrl(Cmd)+=`, `-`, `0`. El zoom avanza por pasos fijos de 50 % a 200 % (desde 25 % en pantallas estrechas); el número y `Ctrl(Cmd)+0` vuelven al valor predeterminado (100 % en pantallas anchas, 50 % en estrechas).
- Los bloques `#if` que no se compilan con las palabras clave actuales aparecen atenuados. Elige las palabras clave en [Analizador y palabras clave](?doc=analyzer-keywords).

## Copiar enlace, copiar inserción, exportar

Los tres iconos del centro de la barra de herramientas.

- **Copiar enlace**: copia una dirección con el archivo actual y la línea del cursor. Quien la abra empieza en el mismo lugar.
- **Copiar inserción**: copia código `<iframe>` para poner en otra página. Muestra solo el área de código, en solo lectura. Si antes seleccionas varias líneas, la inserción muestra solo esas líneas y su altura se ajusta a ellas.
- **Exportar** (`Ctrl(Cmd)+Shift+S`): descarga el archivo actual (en Documentos, el documento actual como `.md`). El espacio de trabajo completo en ZIP está en el menú **⋯** del explorador de espacios de trabajo.
