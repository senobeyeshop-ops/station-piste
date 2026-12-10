# Station Piste

SaaS de gestion de station-service pour le gérant de piste et le chef de piste : rôles, stations, paramétrage de la piste, puis (lots suivants) shifts, relèves d'index, caisse multi-paiements (espèces, Wave, Orange Money, carte), cuves et livraisons. Montants en FCFA.

Spécification : voir le document « Spécification MVP — SaaS de gestion de station-service » du projet.

## Lot 1 (ce dépôt)

- Connexion par e-mail et mot de passe (Supabase Auth), création de l'entreprise au premier accès.
- Multi-entreprises : chaque client ne voit que ses données (sécurité par ligne Postgres).
- Rôles : Propriétaire, Gérant de piste, Chef de piste, Pistard, Comptable ; rôle sur toute l'entreprise ou sur une station.
- Stations (réseau ou marque libre), shifts paramétrables (2 × 12 h par défaut).
- Produits, prix au litre historisés (jamais modifiés, une ligne datée par changement, prix futurs possibles).
- Cuves avec table de barrage (collage depuis Excel, interpolation cm → litres), pompes, pistolets reliés à une cuve, index initial.
- Invitation de l'équipe par e-mail.
- Journal des modifications (prix, cuves, pistolets, stations, membres).

## Démarrer

1. Créer un projet sur [supabase.com](https://supabase.com) (région la plus proche : Europe).
2. Appliquer les migrations de `supabase/migrations/` dans l'ordre (SQL Editor, ou `supabase db push` avec la CLI).
3. Copier `.env.example` en `.env.local` et remplir les clés (Paramètres > API).
4. `npm install` puis `npm run dev`, et ouvrir http://localhost:3000.

## Tests

- `npm test` : tests unitaires (formats FCFA, table de barrage).
- `DATABASE_URL=postgresql:///base_jetable npm run test:db` : applique les migrations sur une base Postgres **jetable** (le schéma public est supprimé) et vérifie la sécurité par ligne (isolation entre entreprises, droits du chef de piste, historique des prix, interpolation).

## Stack

Next.js 16 (App Router, Server Actions), Tailwind 4, Supabase (Postgres, Auth, RLS). Prévu en PWA ; le mode hors ligne arrive au lot 5.

## Mise en ligne (Netlify)

1. Netlify : relier le dépôt GitHub au site (Build & deploy > Link repository), branche `main`. Variables déjà attendues : `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, et `SUPABASE_SECRET_KEY` (secrète) pour les invitations.
2. Supabase > Authentication > URL Configuration : Site URL = l'adresse Netlify.
3. Supabase > Authentication > Email Templates > Invite user : lien
   `{{ .SiteURL }}/auth/confirm?token_hash={{ .TokenHash }}&type=invite&next=/mot-de-passe`
