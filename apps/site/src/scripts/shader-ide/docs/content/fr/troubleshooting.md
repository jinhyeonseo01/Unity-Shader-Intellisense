---
title: Dépannage
summary: Problèmes courants et comment les résoudre
section: reference
order: 20
updated: 2026-12-10
---

## « Une nouvelle version du site a été déployée »

L'onglet ouvert utilise encore l'index des sources de la version précédente. Rechargez la page pour la rouvrir avec le nouvel index. Vos onglets ouverts et vos positions reviennent pour la plupart.

## L'index des sources ou les symboles ne se chargent pas

Un problème de réseau a empêché le chargement des fichiers d'index. Cliquez sur **Réessayer** dans l'avis, et si cela ne suffit pas, sur **Recharger**. Vérifiez aussi qu'un réseau d'entreprise ou une extension du navigateur ne bloque pas les fichiers sous `/generated/`.

## Aller à la définition (`F12`) ne fait rien ou mène au mauvais endroit

- Le navigateur peut réserver `F12` à ses outils de développement. Utilisez `Ctrl(Cmd)+Enter` ou `Ctrl(Cmd)`+clic.
- Vérifiez que le curseur n'est pas dans un commentaire ou une chaîne.
- Un nom à l'intérieur d'un bloc `#if` estompé (non compilé) peut mener à la définition d'une autre branche. Changez les mots-clés dans l'[analyseur](?doc=analyzer-keywords) pour que ce bloc soit actif.
- Juste après l'ouverture d'un fichier, les résultats peuvent être incomplets tant que l'analyse n'est pas terminée. La barre d'outils indique ce qui se charge et où en est le chargement (par exemple `16/33 · 48%`). Réessayez quand l'indicateur a disparu.

## Trop de code est estompé

Les mots-clés actuels ne compilent pas ces blocs.

- Pour un fichier `.hlsl`, vérifiez que l'analyseur a choisi le bon **Host .shader** et la bonne **passe**.
- Choisissez un autre préréglage, ou activez des mots-clés individuels.
- Si vous ne voulez pas du tout d'estompage, désactivez **Estomper le code inactif** dans [Réglages](?doc=display-settings).

## L'analyseur ou les réglages sont introuvables

Ouvrez-les avec les boutons sous le séparateur de la barre de gauche. Ils n'existent que sur les pages de code (Shaders, Espaces de travail), pas dans Index, Graphe ou Documents. À 980px de large ou moins, les boutons passent à l'extrémité gauche de la barre d'outils de l'éditeur et s'ouvrent en tiroir par-dessus l'éditeur.

## Je ne peux pas modifier

- Les fichiers de paquet de la page Shaders sont en lecture seule. Clic droit → **Copier dans l'espace de travail** pour en faire une copie et modifier la copie.
- Dans les espaces de travail, vérifiez que le mode de la barre d'outils est **Édition**.

## Un lien partagé n'ouvre pas la même vue

Les messageries et les e-mails coupent souvent les adresses longues. Vérifiez que l'adresse est arrivée en entier, et envoyez un gros espace de travail en ZIP.

## Je veux repartir de zéro

Dans [Réglages](?doc=display-settings), choisissez **Tout réinitialiser** (réglages seulement ; chaque groupe a aussi son propre bouton), **Effacer l'historique** (historique récent seulement) ou **Réinitialiser les données** (fichiers des espaces de travail compris ; irréversible).
