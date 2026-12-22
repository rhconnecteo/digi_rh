# Backend FPR

L'API de création FPR est dans `creation_fpr/`. Elle enregistre une demande dans
la table PostgreSQL `creation_fpr` et calcule `date_embauche` côté serveur.

## Configuration locale

Utiliser Python 3.10 ou plus récent.

Depuis PowerShell, dans le dossier `backend` :

```powershell
py -3.10 -m venv .venv
.\.venv\Scripts\python.exe -m pip install --upgrade pip
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
.\.venv\Scripts\python.exe -m uvicorn main:app --host 0.0.0.0 --port 7001 --reload
```

Créez `backend/.env` avec les variables `DATABASE_URL`, `DOCS_USERNAME`,
`DOCS_PASSWORD`, `FPR_ADMIN_USERNAME`, `FPR_ADMIN_PASSWORD` et
`FPR_SESSION_SECRET` (au moins 32 caractères aléatoires). `FPR_ADMIN_EMAIL` est
facultatif ; sans cette variable, l'administrateur initial reçoit une adresse
technique `@fpr.local.invalid`. Pour un lancement local en HTTP, définissez
également `FPR_COOKIE_SECURE=false`; en production HTTPS, gardez
`FPR_COOKIE_SECURE=true`. L'application charge `.env` depuis son propre dossier.
Pour l'envoi des e-mails de préparation RH et de signature, configurez aussi
`SMTP_USERNAME`, `SMTP_PASSWORD` (mot de passe d'application Gmail) et
`FRONTEND_URL` (URL complète de l'interface). `SMTP_FROM_EMAIL` est facultatif et utilise
`SMTP_USERNAME` par défaut. `SMTP_HOST` et `SMTP_PORT` sont également
facultatifs et valent par défaut `smtp.gmail.com` et `587`; l'envoi utilise
STARTTLS. Les adresses des destinataires sont prises dans `utilisateurs`.
L'API accepte les URL
PostgreSQL au format `postgresql://...` ainsi que le format SQLAlchemy
`postgresql+psycopg://...`.

Générez une clé de session avec `py -c "import secrets; print(secrets.token_urlsafe(48))"`
et gardez-la privée dans `backend/.env`.

La documentation interactive est disponible à `http://127.0.0.1:7001/docs`.
Les pages `/docs`, `/redoc` et `/openapi.json` demandent une authentification
HTTP Basic configurée avec `DOCS_USERNAME` et `DOCS_PASSWORD`.

## Développement avec Docker Compose

Renseignez `backend/.env` avec les variables de configuration ci-dessus avant le
démarrage. Compose ne lance pas PostgreSQL : le backend utilise la base indiquée
par `DATABASE_URL`. Le fichier `backend/.env` est ignoré par Git ; ne le publiez
pas.

Si PostgreSQL tourne sur le même ordinateur que Docker, utilisez
`host.docker.internal` comme hôte dans `DATABASE_URL` au lieu de `localhost`
ou `127.0.0.1` : depuis le conteneur, ces adresses pointent vers le conteneur
lui-même. Pour une base distante, gardez son nom d'hôte habituel.

```powershell
docker compose --progress quiet up --build -d
```

L'interface est disponible sur `http://localhost:7002`, l'API sur
`http://localhost:7001` et la documentation protégée sur
`http://localhost:7001/docs`. Le code source backend et frontend est monté
depuis le disque pour le rechargement à chaud. Le mode détaché évite d'afficher
les journaux en continu dans le terminal. Pour les consulter au besoin, utilisez
`docker compose logs -f backend` ou `docker compose logs -f frontend`.

L'authentification lit les comptes dans la table PostgreSQL `utilisateurs`
(colonnes `nom_utilisateur`, `email`, `nom_prenom`, `role`,
`mot_de_passe_hash`, `signature`, `photo_utilisateur` et `pole`). Le backend ajoute également
`is_active` et `session_version` pour la gestion des comptes et des sessions.
La colonne `pole` contient une liste JSON des pôles autorisés parmi `SUPPORT`,
`MVOLA`, `YAS`, `TERSEA`, `COMETE`, `COMEX` et `OPEN FIELD`; la migration ajoute
la colonne si elle n'existe pas. L'administration permet de sélectionner un
ou plusieurs pôles, ou tous les pôles, pour les comptes Demandeur, RH, DIROP,
DG et Finance. Les comptes non-administrateurs ne voient et ne modifient que
les FPR de leurs pôles attribués, y compris via les détails, les PDF, les
signatures et le suivi de recrutement. Seul le rôle RH peut modifier un suivi
de recrutement; les autres rôles autorisés le consultent en lecture seule.
Les comptes Collaborateur n'ont pas besoin de pôle et n'accèdent qu'à leur
propre espace d'identification. Toute fiche affichée dans la barre latérale est
associée par correspondance exacte entre son champ `login` et le
`nom_utilisateur` du compte. Le compte Collaborateur peut créer ou mettre à jour
les informations personnelles de sa fiche; le
rattachement FPR, la date d'embauche, le matricule groupe et le mail CNTO restent
gérés par les équipes concernées. Les comptes IT n'ont pas besoin de pôle et
n'accèdent qu'à l'espace Création Outils. Les comptes administrateurs conservent
l'accès complet. Après cette mise à jour, les anciennes valeurs de pôles qui ne
figurent pas dans cette liste doivent être réattribuées par l'administration.
La migration de la fiche collaborateur ajoute les champs `mail_yas` et
`autre_dialecte`; les langues et niveaux sont sélectionnés dans le formulaire,
avec une saisie libre lorsqu'un choix « Autre » est utilisé.
Au premier démarrage, il crée le compte d'administration défini par
`FPR_ADMIN_USERNAME` et `FPR_ADMIN_PASSWORD`. Connectez-vous, puis utilisez
l'espace Administration pour créer les comptes Demandeur, RH, DIROP, DG,
Finance, Collaborateur et IT. Les mots de passe doivent contenir au moins 12
caractères et sont stockés sous forme de dérivés PBKDF2. Les sessions utilisent un cookie HTTP-only
signé et expirent après huit heures. Les installations existantes migrent les
comptes de `fpr_users` et leurs références de signature vers `utilisateurs`.
Chaque compte peut mettre à jour son nom, son adresse e-mail, sa photo, sa
signature PNG et son mot de passe depuis le bouton de profil en bas de la barre
latérale. Les photos sont limitées à 2 Mo et acceptent PNG, JPEG ou WebP.

`GET /api/creation-fpr` renvoie les demandes aux utilisateurs connectés,
triées par date décroissante. Seul le rôle Demandeur peut appeler
`POST /api/creation-fpr`; le demandeur affiché provient du compte connecté.
Le catalogue des postes est stocké dans `fonction_fpr` (fonction, niveau,
statut, rattachement, pôle). La migration crée cette table si elle n'existe pas.
L'administrateur peut ajouter des fonctions dans l'espace Administration; ces
entrées sont disponibles dans le formulaire Demandeur. Le formulaire sélectionne
la fonction et renseigne automatiquement la direction depuis `rattachement`,
le pôle et le niveau. La référence FPR est générée sous la forme
`F` + initiales des mots de la fonction + mois/année (`MMYY`) + pôle sans
espaces. Par exemple, « CSA Appel entrant MVOLA » pour le pôle MVOLA daté du
25/11/2026 donne `FCAEM1126MVOLA`. Elle est recalculée côté API lors de
l'enregistrement.
La durée est comptée
en jours du lundi au vendredi après `date_demande`; les jours fériés ne sont pas
exclus. Sans durée, `date_embauche` reste `NULL`.

Après création, la FPR apparaît dans la liste sans ouvrir l’étape de signature.
La FPR attend d’abord la préparation RH. À la soumission, les comptes RH actifs
reçoivent un courriel leur demandant de compléter les informations RH manquantes.
Le rôle RH complète les rubriques de la fiche relatives aux résultats attendus,
aux risques, aux effectifs, aux éléments reçus et au budget, puis choisit le
valideur final (DG ou DIROP) via `PUT /api/creation-fpr/{id}/preparation-rh`.
Les signatures ne peuvent démarrer qu’après cette validation. Le circuit comporte
ensuite quatre étapes : Demandeur, Finance, RH, puis le valideur choisi par RH.
Seul le compte du rôle attendu peut signer; l’API refuse les validations hors séquence
et le rôle final non choisi. La décision et le nom du signataire sont reliés au
compte connecté. Chaque signataire peut dessiner sa signature ou importer un
PNG; le PNG est envoyé en Base64. La personne chargée de la validation RH saisit également la date de
réception HRBP, qui reste imprimée dans le PDF. L’écran de signature remplace
la liste et affiche l’aperçu PDF en parallèle. Tous les signataires peuvent
régler la taille et la position de leur signature; le rendu
est prévisualisé et les réglages sont conservés dans le PDF final.

Après les quatre étapes, le statut de la FPR devient `Validée` si toutes les
décisions sont accordées, sinon `Refusée`. `GET /api/creation-fpr/{id}/pdf`
produit le PDF signé en pièce jointe. L’endpoint refuse de générer le document
si une étape est manquante. Dans la liste filtrable, le PDF signé peut aussi être affiché avec
`?disposition=inline` ou téléchargé avec le comportement pièce jointe par défaut.
Quand la préparation RH est terminée, un e-mail est envoyé au compte Demandeur
qui a créé la FPR. Après chaque signature enregistrée, l'étape suivante est
notifiée aux comptes signataires actifs de son rôle; pour la dernière étape, les
comptes DG et DIROP sont tous deux notifiés. Une erreur d'envoi est signalée par
l'API, mais ne supprime pas une signature déjà enregistrée. Après avoir corrigé
la configuration, la RH peut soumettre à nouveau la préparation pour relancer
la notification du Demandeur si celui-ci n'a pas encore signé.

## Suivi recrutement

La table `processus_recrutement` doit être créée dans PostgreSQL selon le schéma
du projet. `GET /api/recrutement` renvoie les suivis associés aux données FPR.
`POST /api/recrutement` crée ou met à jour le suivi du `nom_fpr` sélectionné.
La deadline est calculée en jours calendaires à partir de `date_demande`.
L’étape `Embauche` clôture le suivi et exige une date de clôture. L’annulation
exige un commentaire et date automatiquement `date_annulation` au jour courant.
Un seul suivi par nom FPR est pris en charge ; ce nom doit donc correspondre à
une seule ligne dans `creation_fpr`.

## Création Outils (IT)

Au démarrage, le backend crée le catalogue `catalogue_outils_it`, les dossiers
`dossiers_it` et leurs lignes `dossier_it_outils`. Chaque collaborateur conserve
une fiche de suivi IT unique, liée à `identification_collaborateur` par son
identifiant ; les informations de matricule, fonction, pôle, embauche, login et
e-mail sont lues depuis les tables existantes et ne sont pas dupliquées.
Le catalogue est initialisé avec les outils déjà utilisés et peut être complété
ou désactivé depuis l’espace IT. L’accès aux routes `/api/outils-it` est réservé
aux rôles `it` et `admin`.

La page « Test d’outil et retour » expose les collaborateurs et outils au RH et
à l’IT. Un responsable peut voir et commenter les collaborateurs dont le champ
`superieur_hierarchique` de la FPR correspond de manière non ambiguë au
`nom_prenom` de son compte actif. Les retours courants sont stockés dans
`retours_outils_it` et `retours_mail_connecteo`, avec un état et un commentaire.

Au démarrage, le backend applique des migrations non destructives aux tables
existantes. L'utilisateur configuré dans `DATABASE_URL` doit pouvoir modifier
les tables concernées. Si une table est absente ou si une migration échoue,
Uvicorn affiche l'erreur PostgreSQL et ne démarre pas l'API.

## Matricule et récupération du compte administrateur

Dans backend/.env, configurez FPR_ADMIN_MATRICULE avec le matricule réel de l'administrateur, ainsi que FPR_ADMIN_USERNAME et FPR_ADMIN_PASSWORD (12 caractères minimum). Au démarrage, le compte configuré est recréé s'il est absent. Un compte existant sans matricule reçoit le matricule configuré ; son mot de passe existant n'est pas remplacé. Ne publiez jamais ces secrets. Les autres comptes doivent recevoir un matricule validé par l'administration avant de pouvoir se connecter.

## Migration PostgreSQL : schéma `mouvement_plus`

Au démarrage, avant les migrations des modules, le backend déplace uniquement
les relations recensées dans `schema_migration.APPLICATION_TABLES` (FPR,
recrutement, identification, utilisateurs, outils IT, mouvements, affiliations,
visites, périodes et formation), ainsi que son journal `audit.evenements` vers
`mouvement_plus.evenements`. Les anciennes tables `fpr_users` et
`*_legacy_bigint` sont préservées si elles existent. `public.base` reste la
table partagée de référence ; aucune autre table des applications de la base
n'est déplacée. Les colonnes des tables déplacées partent avec leur table ;
la structure de `public.base` n'est pas changée par le transfert.

Le transfert utilise `ALTER TABLE … SET SCHEMA` dans une seule transaction.
Il conserve les enregistrements, index, contraintes et séquences appartenant
aux tables. Si une relation du même nom existe dans les deux schémas, le
transfert échoue sans écrasement. L'utilisateur PostgreSQL doit être propriétaire
des tables (ou disposer des droits nécessaires), pouvoir créer le schéma et
y avoir les droits USAGE et CREATE. Le chemin de recherche est configuré
uniquement pour les connexions Digi_RH ; aucune modification globale de la
base ni de l'utilisateur PostgreSQL n'est effectuée.

### Déploiement

1. Faire une sauvegarde complète de la base (pgAdmin : clic droit sur la base,
   **Backup**, format Custom), puis restaurer sur une base de test séparée.
2. Arrêter l'ancien backend et éviter les écritures pendant la migration.
   Vérifier auparavant que les scripts ou applications externes ne dépendent
   pas des anciens noms `public.<table>` ou `audit.evenements`.
3. Mettre à jour le code et configurer `DATABASE_URL` sur la base de test.
   Lancer le backend et vérifier les journaux, les écrans et les comptages.
4. Après validation et sauvegarde récente de la production, faire la même
   opération sur la base cible. Avec Docker Compose, depuis le dossier du projet :
   `docker compose stop backend`, `git pull --ff-only origin main`,
   `docker compose up -d --build backend`, puis `docker compose logs -f backend`.
   Les modules ne recréent pas les tables dans public.

Dans pgAdmin, Query Tool sur la base cible, vérifier :

```sql
SELECT table_schema, table_name
FROM information_schema.tables
WHERE table_type = 'BASE TABLE'
  AND table_schema IN ('public', 'mouvement_plus', 'audit')
ORDER BY table_schema, table_name;

SELECT to_regclass('public.base') AS base_partagee;
```

D'autres tables sans rapport avec Digi_RH peuvent rester dans public ou audit.
Les requêtes Power BI ou scripts externes doivent utiliser les nouveaux noms
qualifiés. Sauvegarder avant tout déploiement ; en cas d'erreur, ne pas
supprimer les relations en conflit. Le retour à une ancienne version exige
aussi un retour de schéma contrôlé ou la restauration de la sauvegarde ; un
simple retour du code n'est pas suffisant.
