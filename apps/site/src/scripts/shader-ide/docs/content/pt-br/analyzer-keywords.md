---
title: Analisador e palavras-chave
summary: Shader e passe, ambiente de renderização, predefinições de material e palavras-chave, e código esmaecido
section: analysis
order: 10
updated: 2026-12-27
aliases: [intellisense-analyzer-host-pass, intellisense-direct-links-and-macros, intellisense-detailed-settings]
---

Um shader da Unity compila de um jeito diferente para cada combinação de palavras-chave. Se uma palavra-chave declarada como `#pragma multi_compile _ _MAIN_LIGHT_SHADOWS_CASCADE` está ativa decide quais blocos `#if` entram e quais ficam de fora. O IDE avalia os `#if` com as palavras-chave que você escolheu e **esmaece os blocos que não compilam**. Ir para a definição e as informações ao passar o ponteiro também seguem o ramo ativo.

Nos espaços de trabalho, as informações ao passar o cursor, o preenchimento automático, a ajuda de assinatura e a navegação até a definição podem usar uma combinação temporária de palavras-chave para a linha inativa sob o cursor. As informações exibem um `+` antes de cada palavra-chave adicionada. O perfil do analisador continua controlando o esmaecimento.

No espaço de trabalho, o preenchimento após `#` e `#pragma` lista diretivas. Nas condições `#if`, sugere as palavras-chave declaradas e as macros predefinidas do Pass.

[![Blocos #if que não compilam com as palavras-chave atuais ficam esmaecidos](/images/ide-help/inactive-code.webp)](/images/ide-help/inactive-code.webp)

O **Analisador** é onde você escolhe essas palavras-chave.

## Abrir o analisador

- O botão **Analisador** (uma lupa) na barra à esquerda. Ele abre no painel lateral; clique de novo para recolhê-lo. Em telas estreitas, o botão fica na ponta esquerda da barra de ferramentas do editor e o analisador abre como uma gaveta sobre o editor.
- O painel tem um resumo no topo e três seções abaixo: **Shader e passe**, **Ambiente de renderização** e **Palavras-chave**. O ⓘ ao lado do título de uma seção abre esta página.

[![Painel do analisador](/images/ide-help/analyzer.webp)](/images/ide-help/analyzer.webp)

## O resumo

A caixa no topo diz com o que o arquivo está sendo analisado agora.

- O shader e o passe, como `Lit.shader › ForwardLit (UniversalForward)`.
- Quantas palavras-chave o ambiente de renderização ativa no passe Forward e quantas delas você mudou manualmente. Passe o mouse sobre o segundo número para ver quais. **Reverter** devolve a elas os valores do ambiente.
- O interruptor **Esmaecer código inativo**. É a mesma configuração das [Configurações](?doc=display-settings), então você pode ligá-lo e desligá-lo enquanto muda palavras-chave.

## Shader e passe

Um cabeçalho `.hlsl` não conhece suas palavras-chave sozinho: quem as declara é o passe de shader que o inclui.

- **Shader**: o shader que usa este cabeçalho. Começa como aquele em que o índice analisa o cabeçalho. `LitForwardPass.hlsl`, por exemplo, fica com `Lit.shader`.
- **Passe**: os passes desse shader que incluem este arquivo, por nome e tag LightMode. **Automático** é o passe que o índice usa: primeiro um passe Forward; se não houver, o que tem menos arquivos (`Automático: ForwardLit (UniversalForward)`). Escolha outro passe para analisar o arquivo nele.
- Um arquivo `.shader` tem seus próprios passes, então o shader é o próprio arquivo. Ele é analisado em cada passe, e o programa próprio de cada passe aparece conforme esse passe o compila. O código que vários passes compartilham, como `HLSLINCLUDE`, pode compilar de forma diferente em cada um, então **Passe** escolhe como ele aparece: o esmaecimento, as cores dos símbolos, o hover e ir para a definição seguem esse passe. **Automático** é o passe Forward (senão, o primeiro passe).
- Um arquivo `.compute` tem kernels em vez de passes. A Unity o compila para cada um, com as macros que vêm depois do nome em `#pragma kernel`, então **Passe** lista os kernels e escolhe conforme qual deles o arquivo aparece. **Automático** é o primeiro kernel.
- Um cabeçalho que nenhum passe de shader inclui, e um arquivo do espaço de trabalho, é analisado sozinho.

## Ambiente de renderização

Aqui você escolhe configurações como no inspetor do URP Asset no Unity. O IDE analisa com as palavras-chave da URP e os defines de plataforma que essas configurações ativam.

- **Plataforma**: a API gráfica para a qual você compila (D3D11, Vulkan Android, Metal iOS…). Cada plataforma muda os defines que o Unity adiciona (`SHADER_API_*`, `UNITY_NO_DXT5nm` etc.). Plataformas que não puderam ser medidas diretamente são marcadas como **inferida**. O padrão é D3D12: é com ela que o editor do Windows da versão do Unity destas fontes desenha um projeto novo.
- **Predefinição de ambiente**: **PC Forward+** (o PC_RPAsset do modelo da URP), o mesmo asset em outro caminho de renderização (**PC Forward**, **PC Deferred**, **PC Deferred+**), **Mobile Forward** (Mobile_RPAsset) e **Desativada** (sem palavras-chave da URP). Mude qualquer valor nos grupos abaixo e ela vira **Personalizada**. As suposições de cena, a plataforma e as configurações de Player ficam como estão.
- As configurações abaixo são agrupadas por onde o Unity as decide. **Nível de qualidade** reúne o que muda com o nível de qualidade: **URP Asset** (luzes, sombras, probes, MSAA), **Renderer** (caminho de renderização), **Renderer Features** (SSAO, decals, reflexos em espaço de tela e mais) e **Quality**. **Todo o projeto** tem um só valor para todos os níveis de qualidade: **Graphics** (exposição, atenuação da luz, rotação de reflection probes) e **Player** (espaço de cor, codificação de normal maps), cujas configurações não mudam palavras-chave, e sim os defines que o Unity adiciona. **Cena e câmera (supostas)** é o que as configurações sozinhas não decidem: se a luz principal projeta sombras, se uma luz tem cookie, o modo de iluminação das luzes mistas, neblina e assim por diante.
- As seções dentro de um grupo começam recolhidas, e o título recolhido resume os valores principais. **Localizar uma configuração**, no topo, deixa só as configurações cujo nome corresponde.

Outros passes, como GBuffer e DepthNormals, são analisados com as palavras-chave que combinam com eles (Deferred ativa `_RENDER_PASS_ENABLED` só no passe GBuffer, por exemplo).

## Predefinições de material

A **Predefinição de material** no topo de **Palavras-chave** escolhe as palavras-chave que o material e o objeto ativam. Ela não mexe no ambiente de renderização, então qualquer predefinição combina com qualquer predefinição de ambiente.

| Predefinição | Passe | O que ativa |
|---|---|---|
| None | — | Nenhuma palavra-chave de material |
| Lit | Lit ForwardLit | GPU instancing, mapas normal, metallic, occlusion e emission |
| ComplexLit | ComplexLit ForwardLit | Lit mais clear coat (`_CLEARCOAT`) |
| Terrain Lit | TerrainLit ForwardLit | Lightmaps, normal maps e mask maps, mistura por altura, normais de terreno por pixel |
| Lit + Lightmaps | Lit ForwardLit | Lit em um objeto com lightmap (`LIGHTMAP_ON`, lightmaps direcionais). Para Shadowmask, ajuste **Modo de iluminação das luzes Mixed** nas suposições sobre a cena |
| Lit + DOTS Instancing | Lit ForwardLit | DOTS instancing (Entities Graphics) em vez de GPU instancing |
| Lit + Motion Vectors | Lit MotionVectors | GPU instancing, LOD cross-fade, velocidade pré-calculada |
| Lit + XR Single Pass | Lit ForwardLit | Lit mais XR Single Pass Instanced (`STEREO_INSTANCING_ON`) |
| Unlit | Unlit Unlit | GPU instancing |
| SimpleLit | SimpleLit ForwardLit | GPU instancing, mapas normal, specular e emission |
| BakedLit | BakedLit BakedLit | GPU instancing, normal map, lightmaps (`LIGHTMAP_ON`, lightmaps direcionais) |
| Particles Unlit | ParticlesUnlit ForwardLit | Superfície transparente, partículas suaves |
| Particles Lit | ParticlesLit ForwardLit | Superfície transparente, normal map, partículas suaves |
| SpeedTree8 | SpeedTree8 ForwardLit | GPU instancing, melhor qualidade de vento, normal map, variação de matiz |

Outras configurações são uma predefinição de ambiente mais um ajuste: Deferred e Deferred+ são predefinições de ambiente, decalques ficam em **Renderer Features**, a rotação de reflection probes em **Graphics**, os Adaptive Probe Volumes em **URP Asset**, e uma luz com cookie é uma suposição sobre a cena.

Se você mudar uma palavra-chave depois de escolher uma predefinição, o nome dela vira **Personalizada**.

## Palavras-chave

[![Lista de palavras-chave](/images/ide-help/keywords.webp)](/images/ide-help/keywords.webp)

Abaixo da predefinição de material você liga e desliga palavras-chave uma a uma. Clique numa linha para alterná-la; passe o mouse sobre ela para ver onde é declarada ou o que faz.

- A caixa de pesquisa encontra palavras-chave pelo nome e expande os grupos que têm correspondência.
- Clique no título de um grupo para recolhê-lo ou expandi-lo; o número ao lado conta as entradas. Só **Palavras-chave deste shader** começa expandido.
- **Palavras-chave deste shader** lista as palavras-chave por linha `#pragma` (grupo de palavras-chave). Um grupo com uma palavra-chave (`multi_compile _ _FOG`) é um interruptor; um grupo com várias é uma lista para escolher uma (**Desativado** desliga o grupo inteiro). Uma palavra-chave que o ambiente de renderização decide mostra o motivo: **Ligada** com as configurações que a ligaram, ou **Desligada** com as configurações das quais mudar só uma a ligaria.
- Se você ligar ou desligar uma palavra-chave que o ambiente de renderização decide, a linha dela é marcada como **alterada**, com uma linha dizendo em que sentido. O resumo conta essas alterações e **Reverter** as desfaz.

| Seção | O que contém |
|---|---|
| Palavras-chave deste shader | Todas as palavras-chave que os passes que analisam este arquivo declaram com `#pragma`. As que também estão em uma seção abaixo indicam qual |
| URP Asset / Renderer | Luz principal e luzes adicionais, sombras e sombras suaves, light layers e cookies, o caminho de renderização (cluster light loop, native render pass, normais do G-buffer), rendering layers, LOD cross-fade, saída alfa, atenuação da luz, exposição |
| GI / Probes | Probe volumes, avaliação SH, mistura, box projection e atlas de reflection probes, amostragem bicúbica de lightmaps, mistura Shadowmask e Subtractive |
| Renderer Features | Palavras-chave que uma Renderer Feature ativa: oclusão ambiente e irradiância em espaço de tela, sombras em espaço de tela, decalques DBuffer, reflexos em espaço de tela, neblina volumétrica |
| Estado do objeto / motor | Palavras-chave que o motor define a cada draw: lightmaps no objeto, instancing, modo de neblina, estéreo XR, o passe de sombra de luzes pontuais, visualizações de depuração |
| Material | Palavras-chave que o inspetor do material define (Lit, SimpleLit, ComplexLit, Terrain, Particles), como `_NORMALMAP` e `_EMISSION` |
| Shader Graph | Defines que o Shader Graph escreve nos shaders que gera: `SHADERGRAPH_PREVIEW` (todas as prévias no editor de grafos) e `SHADERGRAPH_PREVIEW_MAIN` (a prévia principal). Ative-os para ler um arquivo Custom Function do jeito que uma prévia o compila. Como as configurações da Unity, eles são definidos mesmo sem declaração |
| Player settings da Unity | Defines que a Unity define a partir das Player settings, não palavras-chave (espaço de cor, codificação de lightmap e normal map, precisão de shader, texturização virtual, pre-transform do Vulkan). Ativados, são definidos como 1 mesmo sem declaração |
| Pós-processamento | Palavras-chave dos passes de pós-processamento, final blit, saída HDR, upscaling e lens flare |
| 2D / Natureza / Utilitários | Palavras-chave de luzes e sprites 2D, SpeedTree, iluminação deferred, SSAO, reflexos em espaço de tela, passes de cópia e blit |
| Suas palavras-chave | Nomes que não estão nas listas, adicionados por você (**Adicionar**). Salvos neste navegador |

> De um grupo (`multi_compile _ A B C`), só uma palavra-chave fica ativa por vez. **Palavras-chave deste shader** segue essa regra. Ativar várias palavras-chave do mesmo grupo nos outros grupos gera uma combinação que o Unity nunca compila.

## Salvar e voltar atrás

- O ambiente de renderização, as palavras-chave e suas próprias palavras-chave ficam salvos neste navegador.
- **Exportar configurações** e **Importar configurações**, no rodapé do painel, salvam em um arquivo a combinação de palavras-chave e o ambiente de renderização (plataforma, configurações, suposições de cena, palavras-chave alteradas) e os carregam de volta. Importar um arquivo antigo sem ambiente mantém o ambiente atual; palavras-chave que diferem dele contam como alteradas.
- **Redefinir shader e passe** volta o shader e o passe do arquivo atual para automático.
- **Reverter**, no resumo, volta aos valores do ambiente só as palavras-chave que você alterou.
- **Redefinir tudo**, nas [Configurações](?doc=display-settings), volta tudo ao início, incluindo palavras-chave, predefinições e o ambiente de renderização.
