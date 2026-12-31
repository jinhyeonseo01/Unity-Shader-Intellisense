---
title: Lire le code et aller aux définitions
summary: Survol, aller à la définition, structure, ainsi que lien, intégration et export
section: reading
order: 20
updated: 2026-12-20
aliases: [intellisense-basics]
---

Les fichiers de la page Shaders sont en lecture seule, mais tout ce qu'il faut pour les lire fonctionne. Chaque symbole des paquets est indexé à l'avance, si bien que les définitions situées dans d'autres fichiers et d'autres paquets sont trouvées tout de suite.

## Survol

[![Signature et emplacement de la définition au survol](/images/ide-help/editor-hover.webp)](/images/ide-help/editor-hover.webp)

Survolez une fonction, une structure, une macro ou une variable pour voir sa signature (ou le corps de la macro), son type, ainsi que le fichier et la ligne où elle est définie.

Sous la signature, les fonctions, structures, macros et variables courantes d'Unity affichent une courte description en anglais. Un commentaire écrit juste au-dessus de la déclaration s'affiche aussi, en citation sous la description. Dans les espaces de travail, une fonction surchargée indique le nombre de surcharges ; le `+` en bas du survol les liste toutes et `−` replie la liste. Dans les espaces de travail, une macro testée par un `#if` mais non définie avec les mots-clés actuels affiche son `#define` et les conditions qui l'entourent. Là aussi, une fonction HLSL comme `dot` ou `atan2` affiche sa signature avec les types de l'appel, ce qu'elle fait et un lien vers la référence de Microsoft.

Un nom dans le corps d'un `#define` est résolu là où la macro est développée. Si le shader actuel ne développe jamais cette macro, le nom reste relié : à la déclaration qu'il désigne à la fin du code compilé, et le survol indique que la macro n'est pas développée. « Atteindre la définition » mène là où le nom est écrit : un paramètre utilisé dans le corps d'une macro mène à sa déclaration dans ce corps, et un nom qu'écrit une macro mène au texte de la macro, pas à la ligne qui la développe.

## Aide sur les paramètres

Pendant que vous tapez un appel dans un espace de travail, une boîte au-dessus du curseur affiche les paramètres, celui que vous tapez mis en évidence, avec la même description qu'au survol et le commentaire au-dessus de la déclaration. Elle couvre vos fonctions, les macros avec paramètres (`SAMPLE_TEXTURE2D` : toutes les définitions des fichiers inclus, en commençant par celle en vigueur) ainsi que les fonctions intrinsèques HLSL et les méthodes de texture (`lerp`, `tex.Sample`). S'il y a plusieurs surcharges, `↑` / `↓` les parcourent ; la boîte commence par celle qui convient aux arguments déjà tapés. Elle s'ouvre sur `(` et `,`, et `Ctrl(Cmd)+Shift+Space` la rouvre. (`Alt+↑` / `Alt+↓` déplacent la ligne, comme ailleurs dans l'éditeur.)

## Aller à la définition

- `F12`, `Ctrl(Cmd)`+clic, `Ctrl(Cmd)+Enter` : aller à la définition du symbole sous le curseur. Une définition située dans un autre fichier s'ouvre dans un nouvel onglet.
- `Alt+←` / `Alt+→` : revenir là où vous étiez avant le saut, puis repartir en avant. Identique aux boutons fléchés de la barre d'outils.

> Si le navigateur réserve `F12` à ses outils de développement, utilisez `Ctrl(Cmd)+Enter` ou `Ctrl(Cmd)`+clic.

## Structure

Ouvrez-la avec le bouton **Structure** de la barre de gauche (sur écran étroit, à l'extrémité gauche de la barre d'outils de l'éditeur). Elle liste les macros, structures et fonctions du fichier courant avec leurs numéros de ligne, et le champ au-dessus les filtre par nom. Cliquez sur une entrée pour aller à sa ligne.

## Autres fonctions de l'éditeur

- `Ctrl(Cmd)+F` rechercher, `Ctrl(Cmd)+G` aller à la ligne, `F1` liste des commandes.
- Dans les espaces de travail, `Ctrl(Cmd)+Space` propose les sémantiques HLSL, les chemins include, les arguments de pragma et les valeurs et balises ShaderLab. Une ligne vide dans un bloc compatible propose aussi des extraits de code.
  Dans ShaderLab, tapez `[` dans un argument qui accepte une référence de propriété pour afficher les noms du bloc `Properties` du fichier actuel.
- Zoom : `−` / `100%` / `+` à droite de la barre d'état sous l'éditeur, ou `Ctrl(Cmd)`+molette, `Ctrl(Cmd)+=`, `-`, `0`. Le zoom avance par paliers fixes de 50 % à 200 % (dès 25 % sur écran étroit) ; le nombre et `Ctrl(Cmd)+0` reviennent à la valeur par défaut (100 % sur écran large, 50 % sur écran étroit).
- Les blocs `#if` qui ne se compilent pas avec les mots-clés actuels sont estompés. Choisissez les mots-clés dans [Analyseur et mots-clés](?doc=analyzer-keywords).

## Copier le lien, copier l'intégration, exporter

Les trois icônes au milieu de la barre d'outils.

- **Copier le lien** : copie une adresse contenant le fichier courant et la ligne du curseur. Qui l'ouvre arrive au même endroit.
- **Copier l'intégration** : copie un code `<iframe>` à placer sur une autre page. Il n'affiche que la zone de code, en lecture seule. Si vous sélectionnez d'abord plusieurs lignes, l'intégration n'affiche que ces lignes et sa hauteur s'y ajuste.
- **Exporter** (`Ctrl(Cmd)+Shift+S`) : télécharge le fichier courant (dans Documents, le document courant en `.md`). L'espace de travail entier en ZIP se trouve dans le menu **⋯** de l'explorateur des espaces de travail.
