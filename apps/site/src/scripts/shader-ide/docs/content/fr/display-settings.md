---
title: Réglages et réinitialisation
summary: Estompage du code inactif, retour à la ligne, zoom du code, historique, réinitialisation et débogage
section: analysis
order: 20
updated: 2026-12-10
aliases: [intellisense-general-tab, intellisense-cache-and-reset]
---

Ouvrez-les avec le bouton **Réglages** (curseurs) de la barre de gauche. Ils comptent quatre parties : Éditeur, Historique et données, Réinitialiser les réglages et Débogage.

[![Panneau des réglages](/images/ide-help/display.webp)](/images/ide-help/display.webp)

## Éditeur

- **Estomper le code inactif** (activé par défaut) : estompe les blocs `#if` que les mots-clés actuels ne compilent pas et grise leurs symboles. Les blocs compilés suivent [Analyseur et mots-clés](?doc=analyzer-keywords). Le même interrupteur se trouve en haut du panneau de l'analyseur.
- **Intensité de l'estompage** : Légère, Moyenne (par défaut) ou Forte, à quel point le code estompé pâlit. Légère le garde lisible dans ses couleurs.
- **Retour à la ligne** (désactivé par défaut) : les longues lignes se replient à la largeur de l'éditeur, sans défilement horizontal.
- **Zoom du code** : la même commande que le zoom en bas à droite de l'éditeur. Les écrans larges et étroits gardent chacun leur zoom ; cliquez sur le pourcentage pour revenir à la valeur par défaut.

## Historique et données

- **Historique récent** rouvre la prochaine fois vos derniers onglets et l'état de chaque page. Un historique qui ne correspond plus aux données du site (après un déploiement qui a changé des fichiers, par exemple) est abandonné de lui-même. **Effacer l'historique** n'efface que cet historique.
- **Données des espaces de travail** : **Réinitialiser les données** supprime tous les fichiers des espaces de travail, leurs onglets et leurs choix de shader et de passe. Une confirmation est demandée et l'action est irréversible : exportez d'abord en ZIP les fichiers utiles.

## Réinitialiser les réglages

Chaque bouton remet un groupe à ses valeurs par défaut ; **Tout réinitialiser** remet tous les groupes après confirmation. Les fichiers des espaces de travail, l'historique et le débogage ne sont pas touchés. Survolez un bouton pour voir ce qu'il couvre.

- **Éditeur** : estompage et son intensité, retour à la ligne, zoom du code (écrans larges et étroits) et largeur du panneau latéral.
- **Mots-clés** : le préréglage de matériau, l'environnement de rendu (plateforme comprise) et les mots-clés ajoutés.
- **Shader et passe** : le shader et la passe choisis pour chaque fichier. Pour ne réinitialiser que le fichier courant, utilisez **Réinitialiser shader et passe** dans le panneau de l'analyseur.

## Débogage : Runtime Trace

Pour les développeurs. Activé, il consigne dans la console du navigateur ce que font la page et le worker d'analyse. Il s'applique aussitôt sans rechargement, et la réinitialisation n'y touche pas. Quand vous signalez un problème, un journal de console aide beaucoup à en trouver la cause.
