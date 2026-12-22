# 🎄 Makers Trees

Petit jeu de Noël : associer chaque sapin à son maker.

- `index.html` : le jeu (1 essai par personne)
- `leaderboard.html` : classement en direct
- `answers.html` : bonnes réponses, débloquées le 22/12/2026 à 17h (Paris)

Hébergé sur GitHub Pages, backend Supabase (`supabase/schema.sql`).
Les réponses ne sont **jamais** dans ce dépôt : elles sont stockées dans la base et
ne sont renvoyées par `get_answers()` qu'après 17h. Le score est calculé côté serveur.
