import type { SiteTextTable } from "../types";
import { SITE_NAME } from "../../lib/site-config";

export const SITE_TEXT: SiteTextTable = {
  seoTitles: {
    code: `${SITE_NAME} — IntelliSense de shaders Unity 6 URP`,
    edit: `Editor de espacios de trabajo de shaders | ${SITE_NAME}`,
    index: `Índice de símbolos HLSL | ${SITE_NAME}`,
    graph: `Grafo de inclusiones | ${SITE_NAME}`,
    docs: `Ayuda y guías | ${SITE_NAME}`,
  },
  seoDescriptions: {
    code: "IDE web de shaders para el último Unity 6 URP: IntelliSense con definición, referencias, info emergente y variantes de palabras clave, como las compila Unity.",
    edit: "Edita tus propios archivos .shader y .hlsl sobre Unity 6 URP/Core en el navegador, con el mismo IntelliSense, carpetas, importación y exportación ZIP y enlaces para compartir.",
    index: "Busca cada función, estructura, macro y variable HLSL de los shaders de Unity 6 URP/Core y salta a donde se define.",
    graph: "Sigue las relaciones #include entre los archivos de shaders de Unity 6 URP/Core en un grafo interactivo.",
    docs: `Guías de ${SITE_NAME}: la interfaz, las variantes de palabras clave, el analizador, los ajustes de visualización, los espacios de trabajo y los atajos.`,
  },
  pageIntros: {
    code: {
      heading: "Lee la biblioteca de shaders de Unity como en un IDE",
      body: "Abre cualquier archivo de shader de URP, Core o Built-in y recórrelo como lo compila Unity: ve a la definición, busca referencias, lee la información al pasar el cursor y cambia palabras clave para ver qué ramas #if siguen activas.",
      points: ["Ir a definiciones y referencias en URP, Core y Built-in", "Información al pasar el cursor con tipos, firmas y comentarios", "Variantes de palabras clave, con las ramas #if inactivas atenuadas", "Esquema, búsqueda de archivos y enlaces a una línea"],
    },
    edit: {
      heading: "Escribe shaders en un espacio de trabajo del navegador",
      body: "Un espacio de trabajo es una carpeta Assets virtual para archivos .shader y .hlsl. Incluye las bibliotecas de URP y Core y tendrás la misma navegación a definiciones, información al pasar el cursor, autocompletado y análisis de palabras clave que en las fuentes de los paquetes. Tu trabajo se guarda en el navegador.",
      points: ["Plantillas de URP Unlit, Simple Lit, UI, blit a pantalla completa, partículas y compute", "Varios espacios de trabajo, con importación y exportación ZIP", "Comparte un espacio de trabajo con un enlace", "Copia shaders de los paquetes con Copiar al espacio de trabajo"],
    },
    index: {
      heading: "Busca cualquier símbolo HLSL",
      body: "El índice busca unas 12 000 funciones, macros, variables, structs y constant buffers de los paquetes URP, Core y Built-in. Filtra por tipo, paquete y tipo de archivo y abre la definición en su línea.",
      points: ["Búsqueda por parte del nombre, sin distinguir mayúsculas", "Filtros por tipo, paquete y tipo de archivo", "Firma, archivo y línea en cada resultado", "Páginas propias para los símbolos clave"],
    },
    graph: {
      heading: "Sigue las relaciones #include",
      body: "El grafo dibuja las relaciones #include alrededor de un shader o un encabezado: los archivos que incluye o los que lo usan. Elige una raíz, la dirección y la profundidad, y abre el archivo de cualquier nodo en el editor.",
      points: ["Direcciones Incluye e Incluido por", "Control de profundidad, con los includes repetidos contados", "Archivos del espacio de trabajo resueltos con las reglas del editor", "Abre el archivo de cualquier nodo en la página Shaders"],
    },
    docs: {
      heading: "Guías para cada parte del IDE",
      body: "Guías breves explican la pantalla, la lectura y búsqueda de código, las variantes de palabras clave y el analizador, los ajustes de visualización, los espacios de trabajo y los atajos de teclado.",
    },
  },
  noscript: {
    heading: "IntelliSense para shaders de Unity URP/Core",
    description:
      "Este IDE permite explorar el código de los shaders de Unity 6 URP/Core, moverse entre definiciones y referencias, editar espacios de trabajo y recorrer el índice de símbolos y el grafo.",
    filesHeading: "Archivos de shaders representativos",
    routesHeading: "Páginas del IDE",
    routeLabels: {
      code: "Shaders",
      edit: "Espacios de trabajo",
      index: "Índice",
      graph: "Grafo",
      docs: "Documentos",
    },
  },
  introPanel: {
    showLabel: "Mostrar introducción",
    hideLabel: "Ocultar introducción",
    homeLabel: "Inicio",
    browserRequirements: "Requiere JavaScript y un navegador moderno.",
    sourceIndexHeading: "Índice completo del código fuente de shaders",
    sourceIndexLabel: "Índice del código fuente de shaders",
    symbolIndexLabel: "Índice de símbolos HLSL",
    featureList: [
      "Navegación por el código fuente de los shaders de Unity 6 URP/Core",
      "Ir a la definición, referencias y completación",
      "Edición de espacios de trabajo con importación y exportación ZIP",
      "Índice de símbolos y exploración del grafo de include",
    ],
  },
  helpSections: {
    start: "Primeros pasos",
    reading: "Leer código",
    analysis: "Análisis y ajustes",
    workspace: "Espacios de trabajo",
    reference: "Referencia",
  },
};
