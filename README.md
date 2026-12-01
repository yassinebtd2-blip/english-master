# EN master 🇺🇸🇬🇧

Application web (PWA) pour apprendre l'anglais :

- **3000 mots** + **2000 mots additionnels (3001–5000)** parmi les plus utilisés, avec traduction française et phrase d'exemple (6 niveaux de 500)
- **Idioms américains** et **idioms britanniques** les plus courants
- **Expressions américaines** et **britanniques** entendues dans les films américains
- **Prononciation** par synthèse vocale (accent 🇺🇸 ou 🇬🇧, vitesse réglable)
- **Cartes mémoire** avec répétition espacée, **quiz** à choix multiples
- **🎤 Parler** : prononce le mot ou la phrase au micro, l'app vérifie (Chrome, Edge, Safari)
- **🎧 Écoute mains libres** : lecture en boucle anglais → français → phrase, écran maintenu allumé
- **Tableau de bord** : progression par catégorie et par niveau, éléments restants, série de jours
- **Thème** clair, sombre ou automatique
- Installable sur téléphone et utilisable **hors connexion**

La progression est enregistrée dans le navigateur de chaque appareil. Utilise *Exporter / Importer* (Tableau de bord → Réglages) pour la transférer.

## Format des données

- `data/words.txt` et `data/words-5000.txt` : `mot|nature|traduction|exemple|traduction de l'exemple` (ordre de fréquence)
- `data/*.txt` (idioms et expressions) : `expression|sens|exemple|traduction`

## Hébergement

Site statique, sans compilation : activer GitHub Pages sur la branche `main` (dossier racine).
