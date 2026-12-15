---
title: Índice — pesquisa de símbolos
summary: Encontre funções, macros e structs pelo nome em todos os pacotes
section: reading
order: 30
updated: 2026-12-03
---

Quando você não sabe em que arquivo um símbolo está, o **Índice** é o jeito mais rápido de encontrá-lo. Ele pesquisa cerca de 12.000 símbolos dos pacotes URP, Core e Built-in.

[![Resultados da pesquisa no índice](/images/ide-help/index.webp)](/images/ide-help/index.webp)

## Pesquisar

1. Abra **Índice** no menu superior. Nesta página, `/` vai para a caixa de pesquisa do índice.
2. Digite parte de um nome. A pesquisa ignora maiúsculas e minúsculas.
3. Restrinja se precisar:
   - A lista à direita: um de **Funções**, **Macros**, **Variáveis**, **Structs**, **Constant buffers**, **Campos**.
   - As etiquetas abaixo: pacote (URP, URP Config, Core, Built-in) e tipo de arquivo.
4. Cada linha de resultado mostra o tipo, o nome, a assinatura e o arquivo e a linha. Clique em uma linha para abrir esse lugar na página Shaders.

A linha de resumo acima dos resultados (`8 / 12658 símbolos · filtro de tipo: todos`) mostra quantos correspondem. Listas longas continuam carregando conforme você rola.

## Páginas de símbolos

Símbolos importantes têm sua própria página. Quando uma linha de resultado mostra o link **Página do símbolo**, essa página reúne o local da definição e uma descrição do símbolo.
