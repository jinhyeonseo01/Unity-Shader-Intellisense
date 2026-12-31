---
title: Espaços de trabalho
summary: Escreva e altere shaders em uma pasta Assets virtual dentro do navegador
section: workspace
order: 10
updated: 2026-12-20
aliases: [workspace-files]
---

Os **Espaços de trabalho** dão a você uma pasta `Assets/` virtual no navegador para escrever shaders. Inclua os shaders dos pacotes e ir para a definição, as informações ao passar o ponteiro, o autocompletar e a análise de palavras-chave funcionam como na página Shaders. Nenhum projeto real da Unity é tocado.

[![Editando um shader em um espaço de trabalho](/images/ide-help/workspaces.webp)](/images/ide-help/workspaces.webp)

## Para começar

1. Abra **Espaços de trabalho** no menu superior.
2. Use **Novo arquivo** e **Nova pasta** no cabeçalho do painel Arquivos, ou clique com o botão direito em uma pasta. Digite o nome na árvore e pressione `Enter`; `Esc` cancela.
3. Com o modo da barra de ferramentas em **Edição**, você pode alterar o arquivo na hora. **Leitura** o deixa somente leitura.
4. As alterações são salvas no navegador enquanto você digita. `Ctrl(Cmd)+S` salva o estado atual imediatamente.

## Vários espaços de trabalho

O nome do espaço de trabalho, à direita da linha `Assets`, abre o menu de espaços de trabalho. O que você digita vai para a caixa de pesquisa no topo e filtra a lista. Cada linha mostra quantos arquivos há e quando mudou por último, e o aberto tem uma marca; escolha um para trocar para ele.

- **Novo espaço de trabalho**: vazio, com um shader inicial (URP Unlit) que abre na hora, ou preenchido a partir de um ZIP e com o nome do arquivo.
- **Duplicar espaço de trabalho**: copia o aberto como "<nome> cópia" e abre o mesmo arquivo.
- **Renomear espaço de trabalho**, `F2` na linha `Assets` ou **Renomear...** no menu de contexto dela: você digita o novo nome no lugar do botão. `Enter` salva, `Esc` cancela.
- **Excluir espaço de trabalho** pergunta antes. Sempre sobra pelo menos um.

Um espaço vazio mostra **Novo shader**, **Novo modelo** (a lista de modelos) e **Importar ZIP…** abaixo da linha `Assets`, lembrando que **Copiar para o espaço de trabalho** traz shaders dos pacotes.

## Modelos de arquivo

| Modelo | Começa com |
|---|---|
| `.shader` (URP Unlit) | O padrão para `.shader`. Um shader sem iluminação no formato do URP Unlit.shader: textura, cor, alpha clip e neblina num pass forward, o pass GBuffer que o renderizador deferred desenha e passes DepthOnly e DepthNormalsOnly |
| `.shader` (URP Unlit, passes separados) | O mesmo shader dividido como na URP: o `.shader` declara os passes e inclui `<nome>Input.hlsl`, `<nome>ForwardPass.hlsl` e `<nome>GBufferPass.hlsl` |
| `.shader` (URP Lit, PBR) | Um shader PBR no formato do URP Lit.shader: passes forward e GBuffer que compartilham o estágio de vértice, normal map, sombras, lightmaps e GI de probes, mais os passes ShadowCaster, DepthOnly, DepthNormals e Meta |
| `.shader` (URP Lit, passes separados) | O mesmo shader dividido como na URP: `<nome>Input.hlsl`, `<nome>PassCommon.hlsl` (o estágio de vértice compartilhado), `<nome>ForwardPass.hlsl` e `<nome>GBufferPass.hlsl` |
| `.shader` (URP Simple Lit, Blinn-Phong) | Um shader iluminado só forward com normal map, sombras, luzes adicionais, lightmaps e GI de probes, mais os passes ShadowCaster, DepthOnly, DepthNormalsOnly e Meta |
| `.shader` (uGUI Image / Canvas UI) | Um shader de UI que trata o stencil de Mask, `UNITY_UI_CLIP_RECT` e `UNITY_UI_ALPHACLIP` |
| `.shader` (URP Fullscreen Blit / PostFX) | Um efeito de tela cheia sobre o `Blit.hlsl` do Core (`Vert`, `_BlitTexture`) |
| `.shader` (URP Particles Unlit) | Um shader de partículas escrito por inteiro no arquivo: cor de vértice, modo de mistura, neblina e partículas suaves |
| `.urtshader` (Unified RT) | Um ponto de entrada de Unified Ray Tracing e um arquivo HLSL associado. A análise usa o backend de computação. |
| `.hlsl` (URP helper include) | Um auxiliar de luz principal usando `Core.hlsl` e `Lighting.hlsl` |
| `.hlsl` (Shader Graph Custom Function) | Uma função personalizada do Shader Graph no modo File (`_float` e `_half`) |
| `.hlsli` / `.cginc` | Um auxiliar compartilhado com include guard |
| `.compute` (RWTexture kernel) | Um exemplo de kernel `CSMain` |
| `.txt` | Um arquivo vazio |

Você pode salvar arquivos `.shader`, `.urtshader`, `.hlsl`, `.hlsli`, `.cginc`, `.compute` e `.txt`; um nome sem uma dessas extensões recebe `.hlsl`. **Novo arquivo** começa com o modelo padrão da extensão digitada. **Novo a partir de modelo**, no menu de contexto, começa de qualquer modelo acima, com o nome do arquivo selecionado para você mudar.

Os modelos com passes separados criam todos os arquivos de uma vez, lado a lado. Se um nome já existe, todos os arquivos do grupo recebem o mesmo número (`CustomLit_1.shader`, `CustomLit_1Input.hlsl`, …) e os includes o acompanham.

## Trabalhar com a árvore de arquivos

Com o foco no painel de arquivos:

- `↑`/`↓` mudam de linha, `→` abre uma pasta, `←` a fecha ou vai para a pasta acima (as mesmas teclas do painel de arquivos de Shaders).
- `F2` renomeia no lugar (o nome sem a extensão fica selecionado).
- `Delete` ou `Backspace` exclui a seleção. Um único item sai na hora e **Desfazer** aparece por alguns segundos na barra de ferramentas; vários itens perguntam antes.
- `Ctrl(Cmd)+Z` desfaz a última movimentação, renomeação ou exclusão na árvore (o editor tem o próprio desfazer).
- `Ctrl(Cmd)+C` / `X` / `V` copiam, recortam e colam; `Ctrl(Cmd)+D` duplica.
- `Ctrl(Cmd)+Shift+C` copia o caminho relativo (relativo a `Assets`, ex.: `Shaders/Toon.hlsl`).
- `Ctrl(Cmd)` e `Shift` selecionam vários itens. Excluir e arrastar levam todos; os outros comandos valem para o último selecionado.
- O menu de contexto tem Abrir, Ver no grafo (a página Graph com este arquivo como raiz), Novo arquivo, Novo a partir de modelo, Nova pasta, Recortar, Copiar, Colar, Duplicar, Copiar caminho relativo, Renomear, Excluir, Recolher tudo e Expandir tudo.

Arrastar e soltar:

- Solte itens sobre uma pasta para movê-los; toda a seleção se move junto. Segure `Ctrl` (`Option` no Mac) para copiar.
- Pare um instante sobre uma pasta fechada para abri-la. Perto da borda de cima ou de baixo a árvore rola.
- Se o nome já existir lá, escolha **Substituir** ou **Manter ambos** (um nome numerado).
- Arquivos e pastas arrastados do computador são importados para aquela pasta, e um ZIP é descompactado. Arquivos não suportados são ignorados.
- Solte arquivos da árvore no editor ou na barra de abas para abri-los.

A raiz `Assets` não pode ser movida nem excluída; renomeá-la renomeia o espaço de trabalho.

## Alterar um arquivo de pacote — Copiar para o espaço de trabalho

Os arquivos da página Shaders são somente leitura. Clique com o botão direito em uma aba ou em um arquivo da lista → **Copiar para o espaço de trabalho** copia o arquivo para `Assets/Localized/...` e muda para os espaços de trabalho. `Packages/com.unity.render-pipelines.universal/Shaders/Lit.shader`, por exemplo, vira `Assets/Localized/com.unity.render-pipelines.universal/Shaders/Lit.shader`. O original fica como está, e você experimenta na cópia.

## Caminhos de include

- Inclua arquivos de pacote com o mesmo caminho da Unity: `#include "Packages/com.unity.render-pipelines.universal/ShaderLibrary/Lighting.hlsl"`.
- Entre arquivos do espaço de trabalho, use um caminho relativo (`#include "ToonLighting.hlsl"`, `"../Common.hlsl"`) ou um caminho `Assets/...`. **Copiar caminho relativo** na árvore dá o caminho exato.

## Problemas e correções rápidas

Enquanto você edita, o editor sublinha os problemas do arquivo: em vermelho o código que o compilador do Unity rejeita (um tipo desconhecido, um construtor com o número errado de componentes, uma chamada que nenhuma sobrecarga aceita, um swizzle que o tipo não tem, um membro que a struct não declara, um `#pragma vertex` cuja função não existe, uma função que nunca retorna seu valor, um erro de sintaxe, um nome declarado duas vezes, uma função de entrada sem suas semânticas) e em amarelo os avisos (um nome que nenhum arquivo incluído declara, um vetor que perde componentes sem aviso, uma variável local que nunca é usada). Em um `.shader`, os nomes em `Properties` são comparados com as variáveis HLSL que definem, por exemplo uma propriedade sem variável, um tipo que não pode receber o valor ou um toggle cuja keyword nenhum pass declara; o azul marca o que apenas impede o SRP Batcher de desenhar o shader. Passe o ponteiro sobre o sublinhado para ler a mensagem. Alguns têm correção: **Quick Fix…** na janela flutuante ou a lâmpada no início da linha. Hábitos de C# como `Vector3`, `Mathf.Lerp` e `new float3(...)` são corrigidos para a forma em HLSL, assim como nomes de GLSL como `vec3` e `mix`. Um nome ou uma palavra do ShaderLab com erro de grafia é trocado pelo mais parecido, e uma variável local não usada é removida.

## Exportar e carregar um ZIP

- **Exportar ZIP** (menu **⋯** do explorador): baixa o espaço de trabalho inteiro como ZIP. Os caminhos no ZIP omitem `Assets/`.
- **Carregar ZIP** (menu **⋯** do explorador): escolha um ZIP e depois os tipos de arquivo a importar. Arquivos no mesmo caminho são sobrescritos.

## Compartilhar com link ou incorporação

Nos espaços de trabalho, **Copiar link** e **Copiar incorporação** compactam os arquivos do espaço de trabalho no endereço, então quem abrir recebe os mesmos arquivos. Uma incorporação é somente leitura por padrão; adicione `embedMode=editable` ao endereço para tornar editável a incorporação de um espaço de trabalho. Um espaço de trabalho grande gera um endereço longo que apps de chat podem cortar, então envie um ZIP no lugar.
