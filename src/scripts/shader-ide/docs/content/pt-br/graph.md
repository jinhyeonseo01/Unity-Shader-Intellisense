---
title: Grafo — relações de include
summary: Veja as relações de include em torno de um arquivo, coluna a coluna
section: reading
order: 40
updated: 2026-12-15
---

**Grafo** coloca um arquivo (o foco) no meio e mostra suas relações `#include`: à direita os arquivos que ele inclui, à esquerda os que o incluem. Use para ver quais cabeçalhos um shader traz, quem usa um cabeçalho e por que um arquivo entra.

[![A vizinhança de Lit.shader](/images/ide-help/graph.webp)](/images/ide-help/graph.webp)

## Escolher o foco

- Clique em um arquivo no painel Arquivos à esquerda para torná-lo o foco. Os arquivos do workspace ficam no topo, em `Assets`.
- Clique duas vezes em um arquivo do grafo, ou selecione-o e pressione `Enter`, para torná-lo o novo foco. Os arquivos que continuam deslizam para o novo lugar.
- `‹` `›` à esquerda da barra de ferramentas (ou `Alt+←` `Alt+→`) percorrem os arquivos que já foram foco. Ao lado está o caminho do arquivo foco.

## Vizinhança

- Cada coluna é um passo. A primeira coluna à direita é o que o foco inclui diretamente (na ordem das linhas; o número à direita é a linha do include), a primeira à esquerda é o que o inclui diretamente. No início aparecem três passos do lado dos includes e dois do lado de quem o inclui.
- `← Incluído por 2` e `Inclui 3 →` na barra de ferramentas mudam o número de passos com `−` `+` (0–6).
- Um selo como `+3` ao lado de um arquivo conta os includes ainda não mostrados. Clique nele (ou pressione `Espaço`) para abrir a próxima coluna desse arquivo; `−` fecha de novo.
- Uma coluna com mais de 20 arquivos é agrupada por pasta. Clicar em uma pasta mostra 12 arquivos e "mais N". **Pastas** na barra de ferramentas liga e desliga o agrupamento; no início ele fica desligado.
- **Redundantes**: desenha também, tracejados, os includes diretos que outro include também traz. Desligado, ficam só as linhas que nenhum outro include cobre.
- No lado dos includes, uma linha de include que encontra um arquivo já incluído (vazia pelo include guard) fica clara, assim como seu número de linha na primeira coluna. A dica diz por onde o arquivo entrou primeiro.
- Quando o foco é um `.shader`, a barra de ferramentas ganha uma lista de passes. Cada pass é pré-processado à parte; escolha um para ver só os includes dele. Os passes aparecem com o nome e a tag LightMode, por exemplo `ForwardLit (UniversalForward)`.

## Estrutura completa

- **Estrutura completa** na barra de ferramentas organiza em camadas todos os arquivos que o foco alcança. `Incluído por | Inclui` escolhe o lado, `→` `↓` da esquerda para a direita ou de cima para baixo.
- As linhas redundantes não entram no layout: são desenhadas por cima, então **Redundantes** mostra todas sem mover nenhum arquivo. Mesmo desligado, os includes redundantes do foco e do arquivo selecionado são desenhados, os do foco com a linha de include (`:7`).
- O agrupamento por pastas começa desligado. Com **Pastas**, os arquivos de uma pasta ficam numa caixa. Acima de 150 arquivos as pastas começam fechadas; clique numa pasta para abri-la. A faixa à esquerda de uma linha é o pacote (URP, Core, Built-in, workspace).
- **Caminhos**: clique com o botão direito em um arquivo e escolha **Mostrar caminhos até este arquivo** para deixar acesos só os caminhos de include entre o foco e esse arquivo — a resposta a "por que este arquivo entra?". **Limpar caminhos** embaixo ou `Esc` encerra. O caminho que o pré-processador realmente segue primeiro é desenhado mais grosso.

## Seleção e menu

- Um clique em um arquivo o mantém claro com suas linhas e os arquivos que elas alcançam, e esmaece o resto. Clique no vazio ou pressione `Esc` para desfazer.
- Clique no grafo e passe de um arquivo a outro com as setas.
- Menu de contexto: centralizar neste arquivo, mostrar caminhos até ele, abrir em Shaders (arquivos do workspace: Workspaces), copiar o caminho.
- Arquivos do workspace (`Assets/…`) têm uma faixa verde à esquerda; suas linhas de include seguem as mesmas regras da análise do editor.

## Hierarquia de includes

- Na página Grafo, a barra da esquerda ganha a visão **Includes**: o arquivo foco desdobrado na ordem em que o pré-processador o lê (supondo guardas de include).
- Um arquivo que já entrou antes aparece esmaecido; a dica diz onde ele entrou primeiro. Um `.shader` tem um ramo por pass.
- Os botões no topo alternam entre as árvores `Inclui` e `Incluído por`. Um clique numa linha seleciona o mesmo arquivo no grafo, um clique duplo o torna o foco. O número à direita abre essa linha de include no editor.

## Mover a vista

- Arraste o vazio para mover; aproxime ou afaste com a roda, o trackpad ou dois dedos. Clique duas vezes no vazio para ajustar tudo.
- À direita da barra de ferramentas: `−` `+` zoom, a porcentagem volta a 100%, ajustar, centralizar o foco.
- A barra de baixo diz o que você vê: os includes do foco (quantos são necessários diretamente), quem o inclui, os arquivos mostrados, o arquivo selecionado.
