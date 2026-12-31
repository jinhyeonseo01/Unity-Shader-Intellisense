---
title: Espaces de travail
summary: Écrivez et modifiez des shaders dans un dossier Assets virtuel, dans le navigateur
section: workspace
order: 10
updated: 2026-12-20
aliases: [workspace-files]
---

Les **Espaces de travail** vous donnent un dossier `Assets/` virtuel dans le navigateur pour y écrire des shaders. Incluez les shaders des paquets : l'accès à la définition, le survol, la complétion et l'analyse des mots-clés fonctionnent comme sur la page Shaders. Aucun vrai projet Unity n'est touché.

[![Modifier un shader dans un espace de travail](/images/ide-help/workspaces.webp)](/images/ide-help/workspaces.webp)

## Premiers pas

1. Ouvrez **Espaces de travail** depuis le menu du haut.
2. Utilisez **Créer un fichier** et **Créer un dossier** dans l'en-tête du panneau Fichiers, ou faites un clic droit sur un dossier. Saisissez le nom dans l'arborescence et appuyez sur `Enter` ; `Esc` annule.
3. Avec le mode de la barre d'outils sur **Édition**, vous pouvez modifier le fichier tout de suite. **Lecture** le met en lecture seule.
4. Les modifications sont enregistrées dans le navigateur au fil de la saisie. `Ctrl(Cmd)+S` enregistre l'état actuel immédiatement.

## Plusieurs espaces de travail

Le nom de l'espace de travail, à droite de la ligne `Assets`, ouvre le menu des espaces de travail. Ce que vous tapez va dans la zone de recherche en haut et filtre la liste. Chaque ligne indique le nombre de fichiers et la dernière modification, l'espace ouvert est coché ; choisissez-en un pour y passer.

- **Créer un espace de travail** : vide, avec un shader de départ (URP Unlit) qui s'ouvre aussitôt, ou rempli depuis un ZIP et nommé d'après le fichier.
- **Dupliquer l'espace de travail** : copie l'espace ouvert sous « <nom> copie » et ouvre le même fichier.
- **Renommer l'espace de travail**, `F2` sur la ligne `Assets` ou **Renommer…** dans son menu contextuel : le nouveau nom se tape à la place du bouton. `Entrée` enregistre, `Échap` annule.
- **Supprimer l'espace de travail** demande d'abord. Il reste toujours au moins un espace de travail.

Un espace vide affiche **Nouveau shader**, **Nouveau modèle** (la liste des modèles) et **Importer un ZIP…** sous la ligne `Assets`, avec un rappel : **Copier dans l'espace de travail** y copie les shaders des paquets.

## Modèles de fichier

| Modèle | Point de départ |
|---|---|
| `.shader` (URP Unlit) | Le modèle par défaut pour `.shader`. Un shader non éclairé calqué sur URP Unlit.shader : texture, couleur, alpha clip et brouillard dans une passe forward, la passe GBuffer que dessine le rendu deferred, passes DepthOnly et DepthNormalsOnly |
| `.shader` (URP Unlit, passes séparées) | Le même shader découpé comme dans URP : le `.shader` déclare les passes et inclut `<nom>Input.hlsl`, `<nom>ForwardPass.hlsl` et `<nom>GBufferPass.hlsl` |
| `.shader` (URP Lit, PBR) | Un shader PBR calqué sur URP Lit.shader : passes forward et GBuffer partageant l'étape de sommets, normal map, ombres, lightmaps et GI par sondes, plus les passes ShadowCaster, DepthOnly, DepthNormals et Meta |
| `.shader` (URP Lit, passes séparées) | Le même shader découpé comme dans URP : `<nom>Input.hlsl`, `<nom>PassCommon.hlsl` (l'étape de sommets partagée), `<nom>ForwardPass.hlsl` et `<nom>GBufferPass.hlsl` |
| `.shader` (URP Simple Lit, Blinn-Phong) | Un shader éclairé en forward uniquement avec normal map, ombres, lumières additionnelles, lightmaps et GI par sondes, plus les passes ShadowCaster, DepthOnly, DepthNormalsOnly et Meta |
| `.shader` (uGUI Image / Canvas UI) | Un shader d'UI qui gère le stencil de Mask, `UNITY_UI_CLIP_RECT` et `UNITY_UI_ALPHACLIP` |
| `.shader` (URP Fullscreen Blit / PostFX) | Un effet plein écran sur `Blit.hlsl` de Core (`Vert`, `_BlitTexture`) |
| `.shader` (URP Particles Unlit) | Un shader de particules écrit entièrement dans le fichier : couleur de sommet, mode de mélange, brouillard et particules douces |
| `.urtshader` (Unified RT) | Un point d'entrée Unified Ray Tracing et un fichier HLSL associé. L'analyse utilise le moteur de calcul. |
| `.hlsl` (URP helper include) | Une fonction d'aide pour la lumière principale avec `Core.hlsl` et `Lighting.hlsl` |
| `.hlsl` (Shader Graph Custom Function) | Une fonction personnalisée Shader Graph en mode File (`_float` et `_half`) |
| `.hlsli` / `.cginc` | Une aide partagée avec un include guard |
| `.compute` (RWTexture kernel) | Un exemple de kernel `CSMain` |
| `.txt` | Un fichier vide |

Vous pouvez enregistrer des fichiers `.shader`, `.urtshader`, `.hlsl`, `.hlsli`, `.cginc`, `.compute` et `.txt` ; un nom sans l'une de ces extensions reçoit `.hlsl`. **Nouveau fichier** part du modèle par défaut de l'extension saisie. **Nouveau à partir d’un modèle**, dans le menu contextuel, part de n'importe quel modèle ci-dessus, avec son nom de fichier sélectionné pour le modifier.

Les modèles à passes séparées créent tous leurs fichiers d'un coup, côte à côte. Si un nom est pris, chaque fichier du groupe reçoit le même numéro (`CustomLit_1.shader`, `CustomLit_1Input.hlsl`, …) et les includes le suivent.

## Travailler avec l'arborescence

Quand le panneau Fichiers a le focus :

- `↑`/`↓` changent de ligne, `→` ouvre un dossier, `←` le referme ou remonte au dossier parent (les mêmes touches que le panneau Fichiers de Shaders).
- `F2` renomme sur place (le nom sans son extension est sélectionné).
- `Suppr` ou `Retour arrière` supprime la sélection. Un seul élément part tout de suite, et **Annuler** s'affiche quelques secondes dans la barre d'outils ; plusieurs éléments demandent d'abord.
- `Ctrl(Cmd)+Z` annule le dernier déplacement, renommage ou suppression dans l'arborescence (l'éditeur garde sa propre annulation).
- `Ctrl(Cmd)+C` / `X` / `V` copient, coupent et collent ; `Ctrl(Cmd)+D` duplique.
- `Ctrl(Cmd)+Maj+C` copie le chemin relatif (relatif à `Assets`, par ex. `Shaders/Toon.hlsl`).
- `Ctrl(Cmd)` et `Maj` sélectionnent plusieurs éléments. Supprimer et glisser les prennent tous ; les autres commandes s'appliquent au dernier sélectionné.
- Le menu contextuel propose Ouvrir, Afficher dans le graphe (la page Graph avec ce fichier comme racine), Nouveau fichier, Nouveau depuis un modèle, Nouveau dossier, Couper, Copier, Coller, Dupliquer, Copier le chemin relatif, Renommer, Supprimer, Tout réduire et Tout développer.

Glisser-déposer :

- Déposez des éléments sur un dossier pour les déplacer ; toute la sélection se déplace ensemble. Maintenez `Ctrl` (`Option` sur Mac) pour copier à la place.
- Restez un instant au-dessus d'un dossier fermé pour l'ouvrir. Près du bord haut ou bas, l'arborescence défile.
- Si le nom est déjà pris, choisissez **Remplacer** ou **Conserver les deux** (un nom numéroté).
- Les fichiers et dossiers glissés depuis votre ordinateur sont importés dans ce dossier, et un ZIP est décompressé. Les fichiers non pris en charge sont ignorés.
- Déposez des fichiers de l'arborescence sur l'éditeur ou la barre d'onglets pour les ouvrir.

La racine `Assets` ne peut être ni déplacée ni supprimée ; la renommer renomme l'espace de travail.

## Modifier un fichier de paquet — Copier dans l'espace de travail

Les fichiers de la page Shaders sont en lecture seule. Clic droit sur un onglet ou un fichier de la liste → **Copier dans l'espace de travail** le copie sous `Assets/Localized/...` et passe aux espaces de travail. `Packages/com.unity.render-pipelines.universal/Shaders/Lit.shader`, par exemple, devient `Assets/Localized/com.unity.render-pipelines.universal/Shaders/Lit.shader`. L'original reste tel quel, et vous expérimentez sur la copie.

## Chemins d'include

- Incluez les fichiers de paquet avec le même chemin que dans Unity : `#include "Packages/com.unity.render-pipelines.universal/ShaderLibrary/Lighting.hlsl"`.
- Entre fichiers de l'espace de travail, utilisez un chemin relatif (`#include "ToonLighting.hlsl"`, `"../Common.hlsl"`) ou un chemin `Assets/...`. **Copier le chemin relatif** dans l'arborescence donne le chemin exact.

## Problèmes et corrections rapides

Pendant l'édition, l'éditeur souligne les problèmes du fichier : en rouge le code que le compilateur de Unity refuse (type inconnu, constructeur avec un mauvais nombre de composantes, appel qu'aucune surcharge n'accepte, swizzle que le type n'a pas, membre que la structure ne déclare pas, `#pragma vertex` dont la fonction n'existe pas, fonction qui ne renvoie jamais sa valeur, erreur de syntaxe, nom déclaré deux fois, fonction d'entrée sans ses sémantiques), en jaune les avertissements (nom qu'aucun fichier inclus ne déclare, vecteur tronqué sans le dire, variable locale jamais utilisée). Dans un `.shader`, les noms de `Properties` sont comparés aux variables HLSL qu'ils définissent, par exemple une propriété sans variable, un type qui ne peut pas recevoir la valeur ou un toggle dont aucune passe ne déclare le mot-clé ; le bleu signale ce qui empêche seulement le SRP Batcher de dessiner le shader. Survolez le soulignement pour lire le message. Certains ont une correction : **Quick Fix…** dans l'infobulle, ou l'ampoule en début de ligne. Les habitudes de C# comme `Vector3`, `Mathf.Lerp` et `new float3(...)` sont corrigées en leur forme HLSL, tout comme les noms de GLSL tels que `vec3` et `mix`. Un nom ou un mot de ShaderLab mal orthographié est remplacé par le plus proche, et une variable locale inutilisée est supprimée.

## Exporter et charger un ZIP

- **Exporter en ZIP** (menu **⋯** de l'explorateur) : télécharge tout l'espace de travail en ZIP. Les chemins dans le ZIP omettent `Assets/`.
- **Charger un ZIP** (menu **⋯** de l'explorateur) : choisissez un ZIP, puis les types de fichiers à importer. Les fichiers au même chemin sont écrasés.

## Partager par lien ou intégration

Dans les espaces de travail, **Copier le lien** et **Copier l'intégration** compressent les fichiers de l'espace de travail dans l'adresse : qui l'ouvre obtient les mêmes fichiers. Une intégration est en lecture seule par défaut ; ajoutez `embedMode=editable` à l'adresse pour rendre modifiable l'intégration d'un espace de travail. Un gros espace de travail donne une longue adresse que les messageries peuvent tronquer : envoyez plutôt un ZIP.
