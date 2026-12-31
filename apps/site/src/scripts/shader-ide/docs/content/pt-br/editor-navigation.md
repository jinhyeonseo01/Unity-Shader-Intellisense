---
title: Ler código e ir para definições
summary: Informações ao passar o ponteiro, ir para a definição, estrutura, e link, incorporação e exportação
section: reading
order: 20
updated: 2026-12-20
aliases: [intellisense-basics]
---

Os arquivos da página Shaders são somente leitura, mas tudo o que você precisa para lê-los funciona. Todos os símbolos dos pacotes são indexados com antecedência, então definições em outros arquivos e outros pacotes aparecem na hora.

## Informações ao passar o ponteiro

[![Assinatura e local da definição ao passar o ponteiro](/images/ide-help/editor-hover.webp)](/images/ide-help/editor-hover.webp)

Passe o ponteiro sobre uma função, struct, macro ou variável para ver a assinatura (ou o corpo da macro), o tipo e o arquivo e a linha onde ela é definida.

Abaixo da assinatura, as funções, structs, macros e variáveis mais usadas da Unity mostram uma breve descrição em inglês. O comentário escrito logo acima da declaração também aparece, como citação abaixo da descrição. Nos espaços de trabalho, uma função com sobrecargas informa quantas são; o `+` no rodapé das informações lista todas e `−` recolhe a lista. Nos espaços de trabalho, uma macro que um `#if` testa mas que não está definida com as palavras-chave atuais mostra o `#define` e as condições ao redor dele. Neles também, uma função HLSL como `dot` ou `atan2` mostra a assinatura com os tipos da chamada, o que ela faz e um link para a referência da Microsoft.

Um nome dentro do corpo de um `#define` é resolvido onde a macro é expandida. Se o shader atual nunca expande essa macro, o nome continua vinculado: à declaração que ele tem no fim do código compilado, e as informações avisam que a macro não é expandida. Ir para a definição leva até onde o nome está escrito: um parâmetro usado no corpo de uma macro leva à sua declaração nesse corpo, e um nome que uma macro escreve leva ao texto da macro, não à linha que a expande.

## Ajuda de parâmetros

Enquanto você digita uma chamada num espaço de trabalho, uma caixa acima do cursor mostra os parâmetros, com o que está sendo digitado em destaque, a mesma descrição exibida ao passar o mouse e o comentário de cima da declaração. Ela cobre suas funções, macros com parâmetros (`SAMPLE_TEXTURE2D`: todas as definições dos arquivos incluídos, começando pela que está em vigor) e as funções intrínsecas do HLSL e métodos de textura (`lerp`, `tex.Sample`). Com várias sobrecargas, `↑` / `↓` passam por elas; a caixa começa pela que combina com os argumentos já digitados. Ela abre com `(` e `,`, e `Ctrl(Cmd)+Shift+Space` abre de novo. (`Alt+↑` / `Alt+↓` movem a linha, como no resto do editor.)

## Ir para a definição

- `F12`, `Ctrl(Cmd)`+clique, `Ctrl(Cmd)+Enter`: ir para a definição do símbolo sob o cursor. Uma definição em outro arquivo abre em uma nova aba.
- `Alt+←` / `Alt+→`: voltar para onde você estava antes do salto, e avançar de novo. O mesmo que os botões de seta da barra de ferramentas.

> Se o navegador usa `F12` para as ferramentas de desenvolvedor, use `Ctrl(Cmd)+Enter` ou `Ctrl(Cmd)`+clique.

## Estrutura

Abra com o botão **Estrutura** na barra à esquerda (em telas estreitas, na ponta esquerda da barra de ferramentas do editor). Ela lista as macros, structs e funções do arquivo atual com os números de linha, e a caixa acima filtra por nome. Clique em um item para ir até a linha dele.

## Mais recursos do editor

- `Ctrl(Cmd)+F` localizar, `Ctrl(Cmd)+G` ir para a linha, `F1` lista de comandos.
- Nos espaços de trabalho, `Ctrl(Cmd)+Space` sugere semânticas de HLSL, caminhos de inclusão, argumentos de pragma e valores e tags de ShaderLab. Em uma linha vazia de um bloco compatível, também sugere trechos de código.
  No ShaderLab, digite `[` em um argumento que aceite uma referência a uma propriedade para ver os nomes do bloco `Properties` do arquivo atual.
- Zoom: `−` / `100%` / `+` à direita da barra de status abaixo do editor, ou `Ctrl(Cmd)`+roda, `Ctrl(Cmd)+=`, `-`, `0`. O zoom anda em passos fixos de 50% a 200% (a partir de 25% em telas estreitas); o número e `Ctrl(Cmd)+0` voltam ao padrão (100% em telas largas, 50% em telas estreitas).
- Blocos `#if` que não compilam com as palavras-chave atuais ficam esmaecidos. Escolha as palavras-chave em [Analisador e palavras-chave](?doc=analyzer-keywords).

## Copiar link, copiar incorporação, exportar

Os três ícones no meio da barra de ferramentas.

- **Copiar link**: copia um endereço com o arquivo atual e a linha do cursor. Quem abrir começa no mesmo lugar.
- **Copiar incorporação**: copia um código `<iframe>` para colocar em outra página. Ele mostra só a área de código, somente leitura. Se você selecionar várias linhas antes, a incorporação mostra só essas linhas e a altura se ajusta a elas.
- **Exportar** (`Ctrl(Cmd)+Shift+S`): baixa o arquivo atual (em Documentos, o documento atual como `.md`). O espaço de trabalho inteiro como ZIP fica no menu **⋯** do explorador dos espaços de trabalho.
