# Changelog

## 1.1.0 : 2026-12-13
- Jauge+ `0.13.8` et Fil `0.24.1` : versions actuelles, chemins personnels retirés. Fil contient des options liées à l’organisation d’origine ; elles restent inactives sans elle.

## 1.0.6 : 2026-11-21
- Jauge+ `0.13.5` : le relais retrouve la passation dans le `STATE.md` cité par Claude, sinon dans le dernier `STATE.md` qu'il a écrit, sinon à la racine ; il reste sous la racine de la session et refuse les chemins qui en sortent (`..`). Un relais lancé à la main à la racine d'un dossier qui contient plusieurs projets suit donc la passation écrite dans le sous-projet.
- Jauge+ `0.13.x` : repère du relais sur la jauge (60 % par défaut), pourcentage de contexte calculé depuis les jetons et la fenêtre et relu toutes les 5 s (avant : 15 s).
- Jauge+ `0.13.4` : si `messages-utilisateur.md` existe dans le dossier de la passation (`.passations/<date>/`), la reprise le lit en premier (les messages tapés pendant le relais). La reprise demande aussi de renvoyer les captures et images envoyées juste avant le relais.
- Fil `0.12.1`, Cap `0.9.0` et Plume `0.5.0` : inchangés. Les versions de Fil plus récentes dépendent encore de l'organisation du projet d'origine et ne sont pas publiées ici.

## 1.0.5 : 2026-11-10
- Jauge+ `0.10.1` : la jauge se rafraîchit toutes les 15 s pendant une longue réponse, et « dernier échange » suit chaque appel d'outil.
- Fil `0.12.1` : une barre par routine planifiée (Planificateur de tâches Windows), lue dans ses journaux via `~/.claude/fil-routines.json`, sans rien y écrire.

## 1.0.4 : 2026-11-04
- Jauge+ `0.10.0` : un « Relais prêt » écrit par Claude en fin de passation lance seul le contrôle, le vidage du chat et la reprise ; la reprise enchaîne la tâche sans attendre ton accord ; la section « Demandes ouvertes » est acceptée.
- Cap `0.9.0` : la question de fin « Et maintenant, on fait quoi ? » est désactivée par défaut et se rallume avec `/cap question on`.

## 1.0.3 : 2026-11-03
- Jauge+ `0.9.0` : après chaque `/clear` (le tien ou celui du relais), une ligne « Chat vidé » sépare l'ancien chat du nouveau. L'app de bureau garde l'ancien chat et ses boutons à l'écran ; la ligne n'est pas envoyée au modèle.

## 1.0.2 : 2026-11-03
- Jauge+ `0.8.0` : le relais reste automatique. Si tu écris pendant le relais ou si STATE.md change pendant le contrôle, ta demande est inscrite dans STATE.md, le contrôle est refait et le relais continue (avant, il s'annulait). Une passation qui tarde est relancée, deux fois au maximum.

## 1.0.1 : 2026-11-03
- Fil `0.11.2` : toute question de Claude sonne l'attente, même après une liste finie ou sans liste ; la pause ambre reste réservée à une liste en cours.

## 1.0.0 : 2026-11-03
- Première version publique.
- Quatre mods indépendants : Jauge+ `0.7.0` (jauge de contexte, relais), Cap `0.8.0` (suites cliquables), Fil `0.11.1` (barres de progression), Plume `0.5.0` (réécriture de prompt).
