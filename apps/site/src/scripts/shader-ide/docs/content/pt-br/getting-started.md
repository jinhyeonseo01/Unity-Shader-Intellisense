---
title: Primeiros passos
summary: O que este IDE faz e como a tela é organizada
section: start
order: 10
updated: 2026-12-15
aliases: [overview]
---

Este IDE lê no navegador o código-fonte dos shaders dos pacotes URP e Core da Unity 6, sem instalar nada. Passe o ponteiro sobre um identificador para ver onde ele é definido e pressione `F12` para seguir uma definição até outro arquivo. Ative e desative palavras-chave (`#pragma multi_compile`), e os blocos `#if` que não compilam com elas ficam esmaecidos. Para testar mudanças por conta própria, crie arquivos em **Espaços de trabalho** ou copie para lá um arquivo de pacote.

## Organização da tela

[![Organização da tela do IDE](/images/ide-help/layout.webp)](/images/ide-help/layout.webp)

1. **Menu superior**: Shaders (ler código), Espaços de trabalho (editar seus próprios arquivos), Índice (pesquisa de símbolos), Grafo (relações de include), Documentos (esta ajuda), Arquivos (todos os arquivos-fonte). A escolha de idioma fica na extrema direita.
2. **Botões de painel** (topo da barra à esquerda): **Arquivos** (a árvore de arquivos por pacote, com pesquisa; veja [Encontrar arquivos](?doc=files-and-search)) e **Estrutura** (as funções, structs e macros do arquivo atual).
3. **Botões de ferramenta** (abaixo do divisor): o **Analisador** (shader host, passe, palavras-chave) e as **Configurações**.
4. **Painel lateral**: onde o painel ou a ferramenta escolhida abre. Só um aparece por vez, e o painel Arquivos começa aberto. Clique de novo no botão ativo para recolhê-lo.
5. **Barra de ferramentas do editor**: voltar e avançar, modo leitura/edição, exportar, copiar link e copiar incorporação.
6. **Editor**: onde você lê o código. Informações ao passar o ponteiro, ir para a definição e o autocompletar funcionam aqui.
7. **Zoom**: à direita da barra de status abaixo do editor. `−` e `+` mudam o zoom em passos; clique no número para voltar ao padrão.

Arraste a borda direita do painel lateral para redimensioná-lo (clique duplo para a largura padrão).

Uma faixa abaixo do IDE mostra o nome da página atual. Clique em **Mostrar introdução** para ver uma breve introdução e links para as outras páginas e para as páginas de código-fonte.

## Seus primeiros cinco minutos

1. Na aba **Primeiros passos**, abra um arquivo a partir de um dos cartões de tema (surface shaders, iluminação e BRDF, sombras…). Para outros arquivos, pressione `/` para ir à pesquisa de arquivos.
2. Passe o ponteiro sobre o nome de uma função para ver a assinatura e onde ela é definida. Pressione `F12` (ou `Ctrl`+clique) para ir até lá e `Alt+←` para voltar. Clicar no local mostrado no hover também leva até lá.
3. Com um arquivo `.hlsl` aberto, abra o **Analisador** (uma lupa) na barra à esquerda. O shader e o passe que incluem o arquivo são escolhidos para você, e trocar a predefinição muda quais blocos ficam esmaecidos.
4. Para compartilhar a posição atual, clique em **Copiar link** na barra de ferramentas. O arquivo e a linha vão para o endereço.

## O que é salvo

- Abas abertas, posições do cursor, estado dos painéis e configurações do analisador são salvos neste navegador e voltam na próxima vez que você abrir o IDE.
- Os arquivos dos espaços de trabalho também ficam no armazenamento do navegador. Limpar os dados do site os apaga, então exporte o trabalho importante como ZIP.
- Um arquivo e uma linha no endereço (`?file=…&line=…`) ou um link compartilhado têm prioridade sobre o estado salvo.

## Celulares e telas estreitas

[![Layout no celular](/images/ide-help/mobile.webp)](/images/ide-help/mobile.webp)

Com 980px de largura ou menos, a área de código ganha o máximo de espaço possível.

- Os botões da barra à esquerda (Arquivos, Estrutura, Analisador, Configurações) vão para a ponta esquerda da barra de ferramentas do editor. Cada um abre sua visualização como uma gaveta sobre o editor; toque fora dela, ou escolha um arquivo ou símbolo, para fechá-la.
- O minimapa fica oculto.
- Com muitas abas abertas, deslize a faixa de abas para os lados. O botão com o número na ponta direita abre a lista das abas abertas, onde você pode trocar para uma delas ou fechá-la.
- Na largura de celular (640px ou menos), o menu superior vira um único botão com o nome da página atual. Toque nele para ir às outras páginas.
- Os botões de zoom flutuam no canto inferior direito do editor. Telas estreitas começam em 50%, descem até 25% e guardam o zoom separado das telas largas.
- No código, arrastar um dedo rola a tela sem abrir o teclado. Um toque sem mover posiciona o cursor para digitar. Faça pinça com dois dedos para dar zoom. Segure um dedo parado sobre um nome para ver o hover; toque no local mostrado nele para ir à definição.
