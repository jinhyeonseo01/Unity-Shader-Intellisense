---
title: Trouver des fichiers
summary: Recherche et filtres du panneau Fichiers, l'onglet Fichiers et une page pour chaque fichier
section: reading
order: 10
updated: 2026-12-10
---

## Panneau Fichiers

Le panneau Fichiers à gauche est une arborescence par paquet : **URP**, **URP Config**, **Core** et **Built-in** (les anciens `.cginc`), dans cet ordre. Le nombre à côté d'un dossier indique combien de fichiers il contient. Cliquez sur un fichier pour l'ouvrir dans un onglet de l'éditeur. Au clavier, `↑`/`↓` changent de ligne, `→` ouvre un dossier, `←` le referme ou remonte au dossier parent, et `Ctrl(Cmd)+Maj+C` copie le chemin relatif.

## Recherche et filtres

[![Recherche de fichiers et filtres](/images/ide-help/files-filter.webp)](/images/ide-help/files-filter.webp)

- Tapez une partie d'un nom de fichier ou d'un chemin dans le champ de recherche, et l'arborescence devient une liste de résultats. La recherche ignore la casse, et la partie correspondante est surlignée.
- Le bouton de filtre à droite du champ de recherche restreint la recherche par **paquet** et **type de fichier** (`.shader`, `.hlsl`, `.cginc`, `.compute`). Le bouton indique combien de filtres sont actifs.
- Appuyez sur `/` ou `Ctrl(Cmd)+P` n'importe où dans l'éditeur pour passer au champ de recherche.

## Onglets et menu contextuel

- Faites glisser les onglets pour les réordonner. `Ctrl(Cmd)+W` ferme l'onglet actuel.
- Un clic droit sur un onglet ou sur un fichier de la liste propose :
  - **Ouvrir** : ouvre le fichier dans un onglet de l'éditeur (dans la liste des fichiers).
  - **Afficher dans le graphe** : ouvre la page Graph avec ce fichier comme racine.
  - **Copier le chemin relatif** : copie l'étiquette du fichier, par exemple `Packages/com.unity.render-pipelines.universal/ShaderLibrary/Lighting.hlsl`.
  - **Exporter le fichier** : télécharge le fichier.
  - **Copier dans l'espace de travail** : copie un fichier de paquet en lecture seule dans les espaces de travail pour pouvoir le modifier. Voir [Espaces de travail](?doc=workspaces).
  - **Fermer l'onglet actuel**, **Fermer tous les onglets**.
- Un clic droit sur un dossier propose **Copier le chemin relatif**, **Tout replier** et **Tout déplier** (tout ce qui se trouve sous ce dossier).

## Onglet Fichiers

**Fichiers**, à l'extrémité droite du menu du haut, est une page qui liste tous les fichiers source par dossier. Elle permet de parcourir la liste sans l'IDE.

## Une page pour chaque fichier

Chaque fichier de paquet a sa propre adresse. `Lighting.hlsl`, par exemple, est à `/urp/ShaderLibrary/Lighting.hlsl/`. L'ouvrir lance l'IDE avec ce fichier ouvert, et déplier la bande **Full source** en bas affiche toute la source en texte brut. Les moteurs de recherche trouvent les sources grâce à ces adresses. L'adresse est la même dans toutes les langues : l'IDE s'affiche d'abord en anglais, puis dans la dernière langue dans laquelle vous l'avez utilisé.
