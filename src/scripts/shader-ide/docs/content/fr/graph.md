---
title: Graphe — relations d'include
summary: Voir les relations d'include autour d'un fichier, colonne par colonne
section: reading
order: 40
updated: 2026-12-15
---

**Graphe** place un fichier (le focus) au milieu et montre ses relations `#include` : à droite les fichiers qu'il inclut, à gauche ceux qui l'incluent. Servez-vous-en pour voir quels en-têtes un shader apporte, qui utilise un en-tête et pourquoi un fichier entre.

[![Le voisinage de Lit.shader](/images/ide-help/graph.webp)](/images/ide-help/graph.webp)

## Choisir le focus

- Cliquez sur un fichier dans le panneau Fichiers à gauche pour en faire le focus. Les fichiers de l'espace de travail sont sous `Assets`, en haut.
- Double-cliquez sur un fichier du graphe, ou sélectionnez-le et appuyez sur `Entrée`, pour en faire le nouveau focus. Les fichiers qui restent glissent à leur nouvelle place.
- `‹` `›` à gauche de la barre d'outils (ou `Alt+←` `Alt+→`) parcourent les fichiers déjà mis au centre. À côté figure le chemin du fichier focus.

## Voisinage

- Chaque colonne est une étape. La première colonne à droite contient ce que le focus inclut directement (dans l'ordre des lignes ; le nombre à droite est la ligne de l'include), la première à gauche ce qui l'inclut directement. Au départ, trois étapes du côté des includes et deux du côté de ceux qui l'incluent.
- `← Inclus par 2` et `Inclut 3 →` dans la barre d'outils changent le nombre d'étapes avec `−` `+` (0–6).
- Un badge comme `+3` à côté d'un fichier compte les includes pas encore affichés. Cliquez dessus (ou `Espace`) pour ouvrir la colonne suivante de ce fichier ; `−` la referme.
- Une colonne de plus de 20 fichiers est regroupée par dossier. Cliquez sur un dossier pour afficher 12 fichiers et « N de plus ». **Dossiers** dans la barre d'outils active ou coupe le regroupement ; il est coupé au départ.
- **Redondants** : dessine aussi, en pointillé, les includes directs qu'un autre include apporte également. Coupé, il ne reste que les lignes qu'aucun autre include ne couvre.
- Côté includes, une ligne d'include qui rencontre un fichier déjà inclus (vide à cause de son include guard) est pâle, de même que son numéro de ligne dans la première colonne. Son info-bulle indique par où le fichier est entré d'abord.
- Quand le focus est un `.shader`, la barre d'outils propose une liste de passes. Chaque passe est prétraitée à part ; choisissez-en une pour ne voir que ses includes. Les passes apparaissent avec leur nom et leur tag LightMode, par exemple `ForwardLit (UniversalForward)`.

## Structure entière

- **Structure entière** dans la barre d'outils dispose en couches tous les fichiers que le focus atteint. `Inclus par | Inclut` choisit le côté, `→` `↓` de gauche à droite ou de haut en bas.
- Les lignes redondantes ne participent pas à la disposition : elles sont dessinées par-dessus, donc **Redondants** les montre toutes sans déplacer de fichier. Même coupé, les includes redondants du focus et du fichier sélectionné sont dessinés, ceux du focus avec leur ligne d'include (`:7`).
- Le regroupement par dossier est désactivé au départ. Avec **Dossiers**, les fichiers d'un dossier sont dans une boîte. Au-delà de 150 fichiers, les dossiers commencent fermés ; cliquez sur un dossier pour l'ouvrir. La bande à gauche d'une ligne indique son package (URP, Core, Built-in, espace de travail).
- **Chemins** : clic droit sur un fichier puis **Afficher les chemins vers ce fichier** ne laisse éclairés que les chemins d'include entre le focus et ce fichier — la réponse à « pourquoi ce fichier entre-t-il ? ». **Effacer les chemins** en bas ou `Échap` y met fin. Le chemin que le préprocesseur prend réellement en premier est dessiné plus épais.

## Sélection et menu

- Un clic sur un fichier le garde lumineux avec ses lignes et les fichiers qu'elles atteignent, et estompe le reste. Un clic dans le vide ou `Échap` annule.
- Cliquez dans le graphe, puis passez d'un fichier à l'autre avec les flèches.
- Menu contextuel : centrer sur ce fichier, afficher les chemins vers lui, ouvrir dans Shaders (fichiers de l'espace de travail : Workspaces), copier le chemin.
- Les fichiers de l'espace de travail (`Assets/…`) ont une bande verte à gauche ; leurs lignes d'include suivent les mêmes règles que l'analyse de l'éditeur.

## Hiérarchie des includes

- Sur la page Graphe, la barre de gauche gagne la vue **Includes** : le fichier focus déplié dans l'ordre où le préprocesseur le lit (gardes d'include supposées).
- Un fichier déjà entré plus tôt est grisé ; son info-bulle dit où il est entré d'abord. Un `.shader` a une branche par passe.
- Les boutons du haut passent de l'arbre `Inclut` à l'arbre `Inclus par`. Un clic sur une ligne sélectionne le même fichier dans le graphe, un double-clic en fait le focus. Le nombre à droite ouvre la ligne d'include dans l'éditeur.

## Se déplacer

- Faites glisser le vide pour vous déplacer ; zoomez avec la molette, le pavé tactile ou deux doigts. Un double-clic dans le vide ajuste tout.
- À droite de la barre d'outils : `−` `+` zoom, le pourcentage revient à 100 %, ajuster, centrer le focus.
- La barre du bas dit ce que vous voyez : les includes du focus (combien sont nécessaires directement), ceux qui l'incluent, les fichiers affichés, le fichier sélectionné.
