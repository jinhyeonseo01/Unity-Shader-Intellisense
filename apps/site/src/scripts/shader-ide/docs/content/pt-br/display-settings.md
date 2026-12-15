---
title: Configurações e redefinição
summary: Esmaecimento de código inativo, quebra de linha, zoom do código, histórico, redefinição e depuração
section: analysis
order: 20
updated: 2026-12-10
aliases: [intellisense-general-tab, intellisense-cache-and-reset]
---

Abra pelo botão **Configurações** (controles deslizantes) na barra da esquerda. Elas têm quatro partes: Editor, Histórico e dados, Redefinir configurações e Depuração.

[![Painel de configurações](/images/ide-help/display.webp)](/images/ide-help/display.webp)

## Editor

- **Esmaecer código inativo** (ativado por padrão): esmaece os blocos `#if` que as palavras-chave atuais não compilam e deixa seus símbolos em cinza. Quais blocos compilam segue [Analisador e palavras-chave](?doc=analyzer-keywords). O mesmo interruptor fica no topo do painel do analisador.
- **Intensidade do esmaecimento**: Leve, Média (padrão) ou Forte, o quanto o código esmaecido some. Leve o mantém legível nas suas cores.
- **Quebrar linhas longas** (desativado por padrão): linhas longas quebram na largura do editor, sem rolagem horizontal.
- **Zoom do código**: o mesmo controle do zoom no canto inferior direito do editor. Telas largas e estreitas guardam cada uma o seu zoom; clique na porcentagem para voltar ao padrão.

## Histórico e dados

- **Histórico recente** reabre na próxima vez suas últimas abas e o estado de cada página. Um histórico que não corresponde mais aos dados do site (depois de um deploy que mudou arquivos, por exemplo) é descartado sozinho. **Limpar histórico** limpa só esse histórico.
- **Dados dos espaços de trabalho**: **Redefinir dados** exclui todos os arquivos dos espaços de trabalho com suas abas e a escolha de shader e passe. Pede confirmação e não pode ser desfeito, então exporte antes em ZIP os arquivos de que precisa.

## Redefinir configurações

Cada botão volta um grupo aos padrões; **Redefinir tudo** volta todos os grupos depois de confirmar. Os arquivos dos espaços de trabalho, o histórico e a depuração não são alterados. Passe o mouse sobre um botão para ver o que ele abrange.

- **Editor**: esmaecimento e sua intensidade, quebra de linha, zoom do código (telas largas e estreitas) e largura do painel lateral.
- **Palavras-chave**: a predefinição de material, o ambiente de renderização (com a plataforma) e as palavras-chave que você adicionou.
- **Shader e passe**: o shader e o passe escolhidos para cada arquivo. Para redefinir só o arquivo atual, use **Redefinir shader e passe** no painel do analisador.

## Depuração: rastreamento em tempo de execução

Para desenvolvedores. Ativado, registra no console do navegador o que a página e o worker de análise fazem. Aplica-se na hora, sem recarregar, e a redefinição não o altera. Ao relatar um problema, um registro do console ajuda muito a achar a causa.
