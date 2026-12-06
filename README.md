# Welcome+

Plateforme RH interne pour les demandes FPR, le recrutement, les collaborateurs et les outils IT.

## Architecture

- `frontend/` : application React + Vite (interface et interactions).
- `frontend/src/components/` : écrans regroupés par domaine.
- `frontend/src/components/BrandLogo/` : identité Welcome+ réutilisable.
- `frontend/src/branding.js` : nom et signature de la plateforme.
- `backend/` : API FastAPI, authentification, modèles et modules métier.
- `backend/tests/` : tests métier existants.

## Démarrage

1. Installer les dépendances du frontend avec `cd frontend && npm ci`.
2. Lancer le frontend avec `npm run dev`.
3. Dans `backend/`, créer et activer un environnement Python, installer `requirements.txt`, renseigner `DATABASE_URL` dans un fichier `.env` privé puis lancer `uvicorn main:app --reload --port 7001`.
4. Pour lancer les services Docker, adapter les variables d'environnement du `docker-compose.yml` à votre déploiement.

## Vérifications

- `cd frontend && npm run lint`
- `cd frontend && npm run build`
- `cd backend && python -m pytest` (avec les dépendances de test installées)

## Principes

L'identité visuelle est centralisée ; ne pas copier de logos encodés en base64 dans les composants. Préserver les contrôles de rôle et les validations côté backend. Ne jamais versionner les fichiers `.env`, les secrets ou les fichiers `__pycache__`.
