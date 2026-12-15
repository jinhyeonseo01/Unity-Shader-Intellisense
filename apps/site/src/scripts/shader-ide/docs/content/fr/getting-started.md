---
title: Pour commencer
summary: Ce que fait cet IDE et comment l'écran est organisé
section: start
order: 10
updated: 2026-12-15
aliases: [overview]
---

Cet IDE lit les sources des shaders des paquets Unity 6 URP et Core dans le navigateur, sans rien installer. Survolez un identifiant pour voir où il est défini, et appuyez sur `F12` pour suivre une définition jusque dans un autre fichier. Activez et désactivez des mots-clés (`#pragma multi_compile`), et les blocs `#if` qui ne se compilent pas avec eux s'estompent. Pour essayer vos propres modifications, créez des fichiers dans les **Espaces de travail** ou copiez-y un fichier de paquet.

## Organisation de l'écran

[![Organisation de l'écran de l'IDE](/images/ide-help/layout.webp)](/images/ide-help/layout.webp)

1. **Menu du haut** : Shaders (lire le code), Espaces de travail (modifier vos propres fichiers), Index (recherche de symboles), Graphe (relations d'include), Documents (cette aide), Fichiers (tous les fichiers source). Le choix de la langue est tout à droite.
2. **Boutons de panneau** (en haut de la barre de gauche) : **Fichiers** (l'arborescence par paquet, avec recherche ; voir [Trouver des fichiers](?doc=files-and-search)) et **Structure** (les fonctions, structures et macros du fichier courant).
3. **Boutons d'outils** (sous le séparateur) : l'**Analyseur** (shader hôte, passe, mots-clés) et les **Réglages**.
4. **Panneau latéral** : c'est là que s'ouvre le panneau ou l'outil choisi. Un seul est visible à la fois, et le panneau Fichiers est ouvert au départ. Cliquez de nouveau sur le bouton actif pour le replier.
5. **Barre d'outils de l'éditeur** : précédent et suivant, mode lecture/édition, exporter, copier le lien et copier l'intégration.
6. **Éditeur** : là où vous lisez le code. Le survol, l'accès à la définition et la complétion fonctionnent ici.
7. **Zoom** : à droite de la barre d'état sous l'éditeur. `−` et `+` changent le zoom par paliers ; cliquez sur le nombre pour revenir à la valeur par défaut.

Faites glisser le bord droit du panneau latéral pour le redimensionner (double-clic pour la largeur par défaut).

Une bande sous l'IDE indique la page en cours. Cliquez sur **Afficher la présentation** pour lire une courte présentation et des liens vers les autres pages et les pages de sources.

## Vos cinq premières minutes

1. Dans l'onglet **Pour commencer**, ouvrez un fichier depuis l'une des cartes thématiques (surface shaders, éclairage et BRDF, ombres…). Pour d'autres fichiers, appuyez sur `/` pour passer à la recherche de fichiers.
2. Survolez un nom de fonction pour voir sa signature et l'endroit où elle est définie. Appuyez sur `F12` (ou `Ctrl`+clic) pour y aller, et sur `Alt+←` pour revenir. Cliquer sur l'emplacement dans le survol y mène aussi.
3. Avec un fichier `.hlsl` ouvert, ouvrez l'**Analyseur** (une loupe) dans la barre de gauche. Le shader et la passe qui incluent le fichier sont choisis pour vous, et changer de préréglage change les blocs qui s'estompent.
4. Pour partager votre position, cliquez sur **Copier le lien** dans la barre d'outils. Le fichier et la ligne sont ajoutés à l'adresse.

## Ce qui est enregistré

- Les onglets ouverts, les positions du curseur, l'état des panneaux et les réglages de l'analyseur sont enregistrés dans ce navigateur et reviennent la prochaine fois que vous ouvrez l'IDE.
- Les fichiers des espaces de travail sont aussi gardés dans le stockage du navigateur. Effacer les données du site les supprime : exportez votre travail important en ZIP.
- Un fichier et une ligne dans l'adresse (`?file=…&line=…`) ou un lien partagé passent avant l'état enregistré.

## Téléphones et écrans étroits

[![Disposition sur téléphone](/images/ide-help/mobile.webp)](/images/ide-help/mobile.webp)

À 980px de large ou moins, la zone de code reçoit le plus de place possible.

- Les boutons de la barre de gauche (Fichiers, Structure, Analyseur, Réglages) passent à l'extrémité gauche de la barre d'outils de l'éditeur. Chacun ouvre sa vue en tiroir par-dessus l'éditeur ; touchez à l'extérieur, ou choisissez un fichier ou un symbole, pour le fermer.
- La minicarte est masquée.
- Avec beaucoup d'onglets ouverts, faites défiler la bande d'onglets latéralement. Le bouton à compteur à son extrémité droite ouvre la liste des onglets ouverts, où vous pouvez passer à l'un d'eux ou le fermer.
- À la largeur d'un téléphone (640px ou moins), le menu du haut se réduit à un bouton portant le nom de la page courante. Touchez-le pour les autres pages.
- Les boutons de zoom flottent en bas à droite de l'éditeur. Les écrans étroits commencent à 50 %, descendent jusqu'à 25 % et gardent leur zoom séparément des écrans larges.
- Sur le code, glisser un doigt fait défiler sans ouvrir le clavier. Un appui sans bouger place le curseur pour saisir. Pincez à deux doigts pour zoomer. Gardez un doigt immobile sur un nom pour afficher son survol ; touchez l'emplacement qu'il indique pour aller à la définition.
