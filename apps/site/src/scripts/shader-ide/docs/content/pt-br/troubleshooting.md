---
title: Solução de problemas
summary: Problemas comuns e como resolvê-los
section: reference
order: 20
updated: 2026-12-10
---

## “Uma versão mais recente do site foi publicada”

A aba aberta ainda usa o índice de código-fonte da versão anterior. Recarregue a página para abri-la de novo com o índice novo. Suas abas abertas e posições voltam quase todas.

## O índice de código-fonte ou os símbolos não carregam

Um problema de rede impediu o carregamento dos arquivos do índice. Clique em **Tentar novamente** no aviso e, se não resolver, em **Recarregar**. Verifique também se uma rede corporativa ou uma extensão do navegador não está bloqueando os arquivos em `/generated/`.

## Ir para a definição (`F12`) não faz nada ou vai para um lugar estranho

- O navegador pode usar `F12` para as ferramentas de desenvolvedor. Use `Ctrl(Cmd)+Enter` ou `Ctrl(Cmd)`+clique.
- Verifique se o cursor não está dentro de um comentário ou de uma string.
- Um nome dentro de um bloco `#if` esmaecido (que não compila) pode levar à definição de outro ramo. Mude as palavras-chave no [analisador](?doc=analyzer-keywords) para que esse bloco fique ativo.
- Logo depois que um arquivo abre, os resultados podem ficar incompletos até a análise terminar. A barra de ferramentas mostra o que está carregando e quanto já carregou (por exemplo `16/33 · 48%`). Tente de novo quando o indicador sumir.

## Código demais está esmaecido

As palavras-chave atuais não compilam esses blocos.

- Em um arquivo `.hlsl`, verifique se o analisador escolheu o **.shader host** e o **passe** certos.
- Escolha outra predefinição ou ative palavras-chave individuais.
- Se não quiser nenhum esmaecimento, desative **Esmaecer código inativo** em [Configurações](?doc=display-settings).

## O analisador ou as configurações sumiram

Abra-os com os botões abaixo do divisor na barra à esquerda. Eles só existem nas páginas de código (Shaders, Espaços de trabalho), não em Índice, Grafo ou Documentos. Com 980px de largura ou menos, os botões vão para a ponta esquerda da barra de ferramentas do editor e abrem como uma gaveta sobre o editor.

## Não consigo editar

- Os arquivos de pacote da página Shaders são somente leitura. Clique com o botão direito → **Copiar para o espaço de trabalho** para copiar um e alterar a cópia.
- Nos espaços de trabalho, verifique se o modo da barra de ferramentas está em **Edição**.

## Um link compartilhado não abre a mesma visualização

Apps de chat e e-mail costumam cortar endereços longos. Verifique se o endereço chegou inteiro e envie um espaço de trabalho grande como ZIP.

## Quero começar do zero

Em [Configurações](?doc=display-settings), escolha **Redefinir tudo** (só as configurações; cada grupo também tem seu próprio botão), **Limpar histórico** (só o histórico recente) ou **Redefinir dados** (inclusive os arquivos dos espaços de trabalho; não dá para desfazer).
