# Frontend FPR

## Démarrage

1. Installer les dépendances : `npm install`
2. Démarrer l'API FastAPI et configurer `DATABASE_URL` en suivant
   [la documentation backend](../backend/README.md).
3. Lancer le frontend : `npm run dev`

En développement, Vite transmet les requêtes `/api` à `http://127.0.0.1:8000`.
Le formulaire de création FPR est accessible depuis l'option **Création FPR**
de la barre latérale.

Dans **Création FPR**, renseignez d'abord la demande, sa version et sa référence
de changement. Après enregistrement, la fiche de validation s'affiche directement
dans la page, sans téléchargement automatique ni iframe. Les validations du responsable,
de la finance, de la direction et des RH sont enregistrés séparément et apparaissent
sur la fiche au fur et à mesure. Une fois les quatre signatures validées, le bouton
de téléchargement permet d'obtenir la fiche complète au format PDF.
La liste des FPR permet également de rechercher une demande signée, d'en afficher
le PDF dans un iframe ou de le télécharger.

L'option **Recrutement** de la barre latérale affiche les FPR, leur total de CV,
leur statut de suivi et leur état de deadline. Sélectionnez une FPR pour saisir
ou modifier le suivi de ses canaux, entretiens, annulation et clôture.
