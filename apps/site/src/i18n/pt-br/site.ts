import type { SiteTextTable } from "../types";
import { SITE_NAME } from "../../lib/site-config";

export const SITE_TEXT: SiteTextTable = {
  seoTitles: {
    code: `${SITE_NAME} — IntelliSense de shaders Unity 6 URP`,
    edit: `Editor de espaços de trabalho de shaders | ${SITE_NAME}`,
    index: `Índice de símbolos HLSL | ${SITE_NAME}`,
    graph: `Grafo de inclusões | ${SITE_NAME}`,
    docs: `Ajuda e guias | ${SITE_NAME}`,
  },
  seoDescriptions: {
    code: "IDE web de shaders para o Unity 6 URP mais recente: IntelliSense com definição, referências, hover e variantes de palavras-chave, como a Unity compila.",
    edit: "Edite seus próprios arquivos .shader e .hlsl sobre URP/Core da Unity 6 no navegador, com o mesmo IntelliSense, pastas, importação e exportação ZIP e links de compartilhamento.",
    index: "Pesquise cada função, struct, macro e variável HLSL dos shaders URP/Core da Unity 6 e vá até onde é definida.",
    graph: "Siga as relações #include entre os arquivos de shader URP/Core da Unity 6 num grafo interativo.",
    docs: `Guias do ${SITE_NAME}: a interface, as variantes de palavras-chave, o analisador, as configurações de exibição, os espaços de trabalho e os atalhos.`,
  },
  pageIntros: {
    code: {
      heading: "Leia a biblioteca de shaders do Unity como em uma IDE",
      body: "Abra qualquer arquivo de shader do URP, Core ou Built-in e percorra-o do jeito que o Unity o compila: vá para a definição, encontre referências, leia as informações ao passar o mouse e troque palavras-chave para ver quais ramos #if continuam ativos.",
      points: ["Definições e referências no URP, Core e Built-in", "Informações ao passar o mouse com tipos, assinaturas e comentários", "Variantes de palavras-chave, com ramos #if inativos esmaecidos", "Estrutura do arquivo, busca de arquivos e links para uma linha"],
    },
    edit: {
      heading: "Escreva shaders em um espaço de trabalho no navegador",
      body: "Um espaço de trabalho é uma pasta Assets virtual para arquivos .shader e .hlsl. Inclua as bibliotecas do URP e do Core e tenha a mesma navegação para definições, informações ao passar o mouse, autocompletar e análise de palavras-chave das fontes dos pacotes. Seu trabalho fica salvo no navegador.",
      points: ["Modelos de URP Unlit, Simple Lit, UI, blit em tela cheia, partículas e compute", "Vários espaços de trabalho, com importação e exportação ZIP", "Compartilhe um espaço de trabalho por link", "Copie shaders dos pacotes com Copiar para o espaço de trabalho"],
    },
    index: {
      heading: "Pesquise qualquer símbolo HLSL",
      body: "O índice pesquisa cerca de 12.000 funções, macros, variáveis, structs e constant buffers dos pacotes URP, Core e Built-in. Filtre por tipo, pacote e tipo de arquivo e abra a definição na linha certa.",
      points: ["Pesquisa por parte do nome, sem diferenciar maiúsculas", "Filtros por tipo, pacote e tipo de arquivo", "Assinatura, arquivo e linha em cada resultado", "Páginas próprias para os símbolos principais"],
    },
    graph: {
      heading: "Siga as relações #include",
      body: "O grafo desenha as relações #include em torno de um shader ou cabeçalho: os arquivos que ele inclui ou os que o usam. Escolha uma raiz, a direção e a profundidade, e abra o arquivo de qualquer nó no editor.",
      points: ["Direções Inclui e Incluído por", "Controle de profundidade, com includes repetidos contados", "Arquivos do espaço de trabalho resolvidos pelas regras do editor", "Abra o arquivo de qualquer nó na página Shaders"],
    },
    docs: {
      heading: "Guias para cada parte da IDE",
      body: "Guias curtos explicam a tela, a leitura e a busca de código, as variantes de palavras-chave e o analisador, as configurações de exibição, os espaços de trabalho e os atalhos de teclado.",
    },
  },
  noscript: {
    heading: "IntelliSense para shaders URP/Core da Unity",
    description:
      "Este IDE permite explorar o código dos shaders URP/Core da Unity 6, navegar entre definições e referências, editar espaços de trabalho e percorrer o índice de símbolos e o grafo.",
    filesHeading: "Arquivos de shader representativos",
    routesHeading: "Páginas do IDE",
    routeLabels: {
      code: "Shaders",
      edit: "Espaços de trabalho",
      index: "Índice",
      graph: "Grafo",
      docs: "Documentos",
    },
  },
  introPanel: {
    showLabel: "Mostrar introdução",
    hideLabel: "Ocultar introdução",
    homeLabel: "Início",
    browserRequirements: "Requer JavaScript e um navegador moderno.",
    sourceIndexHeading: "Índice completo do código-fonte de shaders",
    sourceIndexLabel: "Índice do código-fonte de shaders",
    symbolIndexLabel: "Índice de símbolos HLSL",
    featureList: [
      "Navegação pelo código-fonte dos shaders URP/Core da Unity 6",
      "Ir para definição, referências e autocompletar",
      "Edição de espaços de trabalho com importação e exportação ZIP",
      "Índice de símbolos e exploração do grafo de include",
    ],
  },
  helpSections: {
    start: "Primeiros passos",
    reading: "Leitura de código",
    analysis: "Análise e configurações",
    workspace: "Espaços de trabalho",
    reference: "Referência",
  },
};
