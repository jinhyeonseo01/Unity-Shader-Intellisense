---
title: Analyseur et mots-clés
summary: Shader et passe, environnement de rendu, préréglages de matériau et mots-clés, et code estompé
section: analysis
order: 10
updated: 2026-12-27
aliases: [intellisense-analyzer-host-pass, intellisense-direct-links-and-macros, intellisense-detailed-settings]
---

Un shader Unity se compile différemment pour chaque combinaison de mots-clés. Qu'un mot-clé déclaré comme `#pragma multi_compile _ _MAIN_LIGHT_SHADOWS_CASCADE` soit actif ou non décide quels blocs `#if` sont compilés et lesquels disparaissent. L'IDE évalue les `#if` avec les mots-clés que vous avez choisis et **estompe les blocs qui ne se compilent pas**. L'accès à la définition et le survol suivent eux aussi la branche active.

Dans les espaces de travail, le survol, la complétion, l’aide à la signature et l’accès à la définition peuvent utiliser une combinaison temporaire de mots-clés pour la ligne inactive sous le curseur. Le survol affiche un `+` devant chaque mot-clé ajouté. Le profil de l’analyseur continue de contrôler l’atténuation.

Dans les espaces de travail, la complétion après `#` et `#pragma` liste les directives. Dans une condition `#if`, elle propose les mots-clés déclarés et les macros prédéfinies de la passe.

[![Les blocs #if qui ne se compilent pas avec les mots-clés actuels sont estompés](/images/ide-help/inactive-code.webp)](/images/ide-help/inactive-code.webp)

C'est dans l'**Analyseur** que vous choisissez ces mots-clés.

## Ouvrir l’analyseur

- Le bouton **Analyseur** (une loupe) de la barre de gauche. Il s’ouvre dans le panneau latéral ; cliquez à nouveau pour le replier. Sur les écrans étroits, le bouton se trouve à l’extrémité gauche de la barre d’outils de l’éditeur et l’analyseur s’ouvre en tiroir par-dessus l’éditeur.
- Le panneau affiche un résumé en haut et trois sections en dessous : **Shader et passe**, **Environnement de rendu** et **Mots-clés**. Le ⓘ à côté d’un titre de section ouvre cette page.

[![Panneau de l'analyseur](/images/ide-help/analyzer.webp)](/images/ide-help/analyzer.webp)

## Le résumé

L’encadré du haut indique avec quoi le fichier est analysé en ce moment.

- Le shader et la passe, par exemple `Lit.shader › ForwardLit (UniversalForward)`.
- Le nombre de mots-clés que l’environnement de rendu active dans la passe Forward, et combien d’entre eux vous avez modifiés à la main. Survolez le second nombre pour voir lesquels. **Rétablir** leur rend les valeurs de l’environnement.
- L’interrupteur **Estomper le code inactif**. C’est le même réglage que dans [Réglages](?doc=display-settings) : vous pouvez l’activer et le désactiver tout en changeant les mots-clés.

## Shader et passe

Un en-tête `.hlsl` ne connaît pas ses mots-clés tout seul : c’est la passe de shader qui l’inclut qui les déclare.

- **Shader** : le shader qui utilise cet en-tête. Au départ, c’est celui dans lequel l’index analyse l’en-tête. `LitForwardPass.hlsl`, par exemple, reçoit `Lit.shader`.
- **Passe** : les passes de ce shader qui incluent ce fichier, par nom et tag LightMode. **Auto** est la passe utilisée par l’index : d’abord une passe Forward, sinon celle qui a le moins de fichiers (`Auto : ForwardLit (UniversalForward)`). Choisissez une autre passe pour y analyser le fichier.
- Un fichier `.shader` a ses propres passes : son shader est le fichier lui-même. Il est analysé dans chaque passe, et le programme propre à une passe s’affiche comme cette passe le compile. Le code que plusieurs passes partagent, comme `HLSLINCLUDE`, peut se compiler différemment dans chacune ; **Passe** choisit comment il s’affiche : l’estompage, les couleurs des symboles, le survol et l’accès à la définition suivent cette passe. **Auto** est la passe Forward (sinon la première passe).
- Un fichier `.compute` a des kernels au lieu de passes. Unity le compile pour chacun, avec les macros qui suivent son nom dans `#pragma kernel` ; **Passe** liste donc les kernels et choisit celui selon lequel le fichier s’affiche. **Auto** est le premier kernel.
- Un en-tête qu’aucune passe de shader n’inclut, ainsi qu’un fichier d’espace de travail, est analysé seul.

## Environnement de rendu

Ici, vous choisissez des réglages comme dans l’inspecteur de l’URP Asset d’Unity. L’IDE analyse avec les mots-clés URP et les defines de plateforme que ces réglages activent.

- **Plateforme** : l’API graphique ciblée (D3D11, Vulkan Android, Metal iOS…). Chaque plateforme change les defines qu’Unity ajoute (`SHADER_API_*`, `UNITY_NO_DXT5nm`, etc.). Les plateformes qui n’ont pas pu être mesurées directement sont marquées **déduit**. Par défaut, D3D12 : c’est l’API avec laquelle l’éditeur Windows de la version d’Unity de ces sources dessine un nouveau projet.
- **Préréglage d’environnement** : **PC Forward+** (le PC_RPAsset du modèle URP), le même asset sur un autre chemin de rendu (**PC Forward**, **PC Deferred**, **PC Deferred+**), **Mobile Forward** (Mobile_RPAsset) et **Désactivé** (aucun mot-clé URP). Modifiez une valeur des groupes ci-dessous et il devient **Personnalisé**. Les hypothèses de scène, la plateforme et les réglages Player restent tels quels.
- Les réglages ci-dessous sont regroupés selon l’endroit où Unity les décide. **Niveau de qualité** rassemble ce qui change avec le niveau de qualité : **URP Asset** (lumières, ombres, probes, MSAA), **Renderer** (chemin de rendu), **Renderer Features** (SSAO, decals, réflexions en espace écran, etc.) et **Quality**. **Tout le projet** a une seule valeur pour tous les niveaux de qualité : **Graphics** (exposition, atténuation de la lumière, rotation des reflection probes) et **Player** (espace colorimétrique, encodage des normal maps), dont les réglages ne changent pas des mots-clés mais les defines qu’Unity ajoute. **Scène et caméra (supposées)** couvre ce que les réglages seuls ne décident pas : si la lumière principale projette des ombres, si une lumière a un cookie, le mode d’éclairage des lumières mixtes, le brouillard, etc.
- Les rubriques d’un groupe sont repliées au départ, et un titre replié résume ses principales valeurs. **Rechercher un réglage**, en haut, ne garde que les réglages dont le nom correspond.

Les autres passes, comme GBuffer et DepthNormals, sont analysées avec les mots-clés qui leur correspondent (Deferred n’active `_RENDER_PASS_ENABLED` que dans la passe GBuffer, par exemple).

## Préréglages de matériau

Le **Préréglage de matériau** en haut de **Mots-clés** choisit les mots-clés que le matériau et l’objet activent. Il ne touche pas à l’environnement de rendu : n’importe quel préréglage va avec n’importe quel préréglage d’environnement.

| Préréglage | Passe | Ce qu'il active |
|---|---|---|
| None | — | Aucun mot-clé de matériau |
| Lit | Lit ForwardLit | GPU instancing, maps normal, metallic, occlusion et emission |
| ComplexLit | ComplexLit ForwardLit | Lit plus clear coat (`_CLEARCOAT`) |
| Terrain Lit | TerrainLit ForwardLit | Lightmaps, normal maps et mask maps, mélange par hauteur, normales de terrain par pixel |
| Lit + Lightmaps | Lit ForwardLit | Lit sur un objet avec lightmap (`LIGHTMAP_ON`, lightmaps directionnelles). Pour Shadowmask, réglez **Mode d'éclairage des lumières Mixed** dans les hypothèses sur la scène |
| Lit + DOTS Instancing | Lit ForwardLit | DOTS instancing (Entities Graphics) au lieu du GPU instancing |
| Lit + Motion Vectors | Lit MotionVectors | GPU instancing, LOD cross-fade, vélocité précalculée |
| Lit + XR Single Pass | Lit ForwardLit | Lit plus XR Single Pass Instanced (`STEREO_INSTANCING_ON`) |
| Unlit | Unlit Unlit | GPU instancing |
| SimpleLit | SimpleLit ForwardLit | GPU instancing, maps normal, specular et emission |
| BakedLit | BakedLit BakedLit | GPU instancing, normal map, lightmaps (`LIGHTMAP_ON`, lightmaps directionnelles) |
| Particles Unlit | ParticlesUnlit ForwardLit | Surface transparente, particules douces |
| Particles Lit | ParticlesLit ForwardLit | Surface transparente, normal map, particules douces |
| SpeedTree8 | SpeedTree8 ForwardLit | GPU instancing, meilleure qualité de vent, normal map, variation de teinte |

Les autres configurations sont un préréglage d'environnement plus un réglage : Deferred et Deferred+ sont des préréglages d'environnement, les décalques sont sous **Renderer Features**, la rotation des reflection probes sous **Graphics**, les Adaptive Probe Volumes sous **URP Asset**, et une lumière à cookie est une hypothèse sur la scène.

Si vous changez un mot-clé après avoir choisi un préréglage, son nom devient **Personnalisé**.

## Mots-clés

[![Liste des mots-clés](/images/ide-help/keywords.webp)](/images/ide-help/keywords.webp)

Sous le préréglage de matériau, vous activez et désactivez les mots-clés un par un. Cliquez sur une ligne pour la basculer ; survolez-la pour voir où elle est déclarée ou ce qu’elle fait.

- La zone de recherche trouve les mots-clés par nom et déplie les groupes qui ont une correspondance.
- Cliquez sur le titre d’un groupe pour le replier ou le déplier ; le nombre à côté compte ses entrées. Seul **Mots-clés de ce shader** est déplié au départ.
- **Mots-clés de ce shader** liste les mots-clés par ligne `#pragma` (groupe de mots-clés). Un groupe à un seul mot-clé (`multi_compile _ _FOG`) est un interrupteur ; un groupe à plusieurs mots-clés est une liste où l’on en choisit un (**Désactivé** désactive tout le groupe). Un mot-clé que l’environnement de rendu décide indique pourquoi : **Activé** avec les réglages qui l’ont activé, ou **Désactivé** avec les réglages dont un seul changement l’activerait.
- Si vous activez ou désactivez un mot-clé que l’environnement de rendu décide, sa ligne est marquée **modifié**, avec une ligne qui indique dans quel sens. Le résumé compte ces modifications et **Rétablir** les annule.

| Section | Contenu |
|---|---|
| Mots-clés de ce shader | Tous les mots-clés que les passes analysant ce fichier déclarent avec `#pragma`. Les mots-clés présents aussi dans une section ci-dessous indiquent laquelle |
| URP Asset / Renderer | Lumières principale et additionnelles, ombres et ombres douces, light layers et cookies, chemin de rendu (cluster light loop, native render pass, normales G-buffer), rendering layers, LOD cross-fade, sortie alpha, atténuation de la lumière, exposition |
| GI / Sondes | Probe volumes, évaluation SH, mélange, box projection et atlas des reflection probes, échantillonnage bicubique des lightmaps, mixage Shadowmask et Subtractive |
| Renderer Features | Mots-clés qu'active une Renderer Feature : occlusion ambiante et irradiance en espace écran, ombres en espace écran, décalques DBuffer, réflexions en espace écran, brouillard volumétrique |
| Objet / état du moteur | Mots-clés que le moteur fixe à chaque draw : lightmaps sur l'objet, instancing, mode de brouillard, stéréo XR, passe d'ombre des lumières ponctuelles, vues de débogage |
| Matériau | Mots-clés que l'inspecteur du matériau fixe (Lit, SimpleLit, ComplexLit, Terrain, Particles), comme `_NORMALMAP` et `_EMISSION` |
| Shader Graph | Defines que Shader Graph écrit dans les shaders qu'il génère : `SHADERGRAPH_PREVIEW` (toutes les prévisualisations de l'éditeur de graphe) et `SHADERGRAPH_PREVIEW_MAIN` (la prévisualisation principale). Activez-les pour lire un fichier Custom Function tel qu'une prévisualisation le compile. Comme les réglages Unity, ils sont définis même sans déclaration |
| Réglages Unity Player | Defines qu'Unity fixe d'après les réglages Player, pas des mots-clés (espace colorimétrique, encodage des lightmaps et des normal maps, précision des shaders, texturage virtuel, pré-transformation Vulkan). Activés, ils valent 1 même sans déclaration |
| Post-traitement | Mots-clés des passes de post-traitement, final blit, sortie HDR, upscaling et lens flare |
| 2D / Nature / Utilitaires | Mots-clés des lumières et sprites 2D, de SpeedTree, de l'éclairage différé, du SSAO, des réflexions en espace écran, des passes de copie et de blit |
| Vos mots-clés | Noms absents des listes, ajoutés par vous (**Ajouter**). Enregistrés dans ce navigateur |

> D’un groupe (`multi_compile _ A B C`), un seul mot-clé est actif à la fois. **Mots-clés de ce shader** respecte cette règle. Activer plusieurs mots-clés du même groupe dans les autres groupes donne une combinaison qu’Unity ne compile jamais.

## Enregistrer et revenir en arrière

- L’environnement de rendu, les mots-clés et vos propres mots-clés sont enregistrés dans ce navigateur.
- **Exporter les réglages** et **Importer les réglages**, en bas du panneau, enregistrent dans un fichier la combinaison de mots-clés et l’environnement de rendu (plateforme, réglages, hypothèses de scène, mots-clés modifiés) et les rechargent. Importer un ancien fichier sans environnement conserve l’environnement actuel ; les mots-clés qui en diffèrent comptent comme modifiés.
- **Réinitialiser shader et passe** remet le shader et la passe du fichier courant en automatique.
- **Rétablir**, dans le résumé, remet aux valeurs de l’environnement uniquement les mots-clés que vous avez modifiés.
- **Tout réinitialiser**, dans [Réglages](?doc=display-settings), remet tout au départ, mots-clés, préréglages et environnement de rendu compris.
