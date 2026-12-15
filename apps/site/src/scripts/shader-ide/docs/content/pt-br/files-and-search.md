---
title: Encontrar arquivos
summary: Pesquisa e filtros do painel Arquivos, a aba Arquivos e uma página para cada arquivo
section: reading
order: 10
updated: 2026-12-10
---

## Painel Arquivos

O painel Arquivos à esquerda é uma árvore por pacote: **URP**, **URP Config**, **Core** e **Built-in** (os `.cginc` legados), nessa ordem. O número ao lado de uma pasta é quantos arquivos ela contém. Clique em um arquivo para abri-lo em uma aba do editor. Pelo teclado, `↑`/`↓` mudam de linha, `→` abre uma pasta, `←` a fecha ou vai para a pasta acima, e `Ctrl(Cmd)+Shift+C` copia o caminho relativo.

## Pesquisa e filtros

[![Pesquisa de arquivos e filtros](/images/ide-help/files-filter.webp)](/images/ide-help/files-filter.webp)

- Digite parte de um nome de arquivo ou caminho na caixa de pesquisa e a árvore vira uma lista de resultados. A pesquisa ignora maiúsculas e minúsculas, e a parte que corresponde fica destacada.
- O botão de filtro à direita da caixa de pesquisa restringe a pesquisa por **pacote** e **tipo de arquivo** (`.shader`, `.hlsl`, `.cginc`, `.compute`). O botão mostra quantos filtros estão ativos.
- Pressione `/` ou `Ctrl(Cmd)+P` em qualquer lugar do editor para ir à caixa de pesquisa.

## Abas e menu de contexto

- Arraste as abas para reordená-las. `Ctrl(Cmd)+W` fecha a aba atual.
- Clique com o botão direito em uma aba ou em um arquivo da lista para:
  - **Abrir**: abre o arquivo em uma aba do editor (na lista de arquivos).
  - **Ver no grafo**: abre a página Graph com este arquivo como raiz.
  - **Copiar caminho relativo**: copia o rótulo do arquivo, como `Packages/com.unity.render-pipelines.universal/ShaderLibrary/Lighting.hlsl`.
  - **Exportar arquivo**: baixa o arquivo.
  - **Copiar para o espaço de trabalho**: copia um arquivo de pacote somente leitura para os espaços de trabalho, para que você possa alterá-lo. Veja [Espaços de trabalho](?doc=workspaces).
  - **Fechar a aba atual**, **Fechar todas as abas**.
- Clicar com o botão direito em uma pasta oferece **Copiar caminho relativo**, **Recolher tudo** e **Expandir tudo** (tudo abaixo dessa pasta).

## Aba Arquivos

**Arquivos**, na ponta direita do menu superior, é uma página que lista todos os arquivos-fonte por pasta. Use-a para percorrer a lista sem o IDE.

## Uma página para cada arquivo

Cada arquivo de pacote tem seu próprio endereço. `Lighting.hlsl`, por exemplo, fica em `/urp/ShaderLibrary/Lighting.hlsl/`. Abri-lo inicia o IDE com esse arquivo aberto, e expandir a faixa **Full source** na parte de baixo mostra o código-fonte inteiro como texto simples. Os mecanismos de busca encontram o código-fonte por esses endereços. O endereço é o mesmo em todos os idiomas: o IDE aparece primeiro em inglês e, depois, no último idioma em que você o usou.
