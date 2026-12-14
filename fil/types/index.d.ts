export type Agent = {
  n: number
  desc: string
  modele: string
  debut: number
  outil: string
  finA?: number
  // Vers qui l'employé a escaladé : 'sonnet' ou 'chef'.
  escalade?: string
}

export type Tache = {
  titre: string
  total: number
  faits: number
  outil: string
  debut: number
  maj: number
  finiA?: number
  // Heure de la dernière étape finie, pour estimer le temps restant.
  faitA?: number
  // Dossier du projet de la conversation, pour la reconnaître depuis une autre.
  nom?: string
  // La dernière réponse de Claude, avec ou sans liste de tâches.
  tour?: { debut: number; finA?: number }
  // Claude attend ta réponse depuis cette heure : la liste est en pause, le chrono figé.
  attente?: number
  // Claude t'a posé une question à cette heure : le son d'attente sonne, liste ou pas.
  question?: number
  // Titre imposé de la ligne de réponse (réveil du watcher, alerte AIOS).
  etiquette?: string
  // Alerte AIOS : ligne ambre, immobile.
  alerte?: boolean
  // Arrêtée sans fin (processus tué) : ligne grise, chrono figé.
  interrompu?: boolean
  // Agent de l'AIOS de cette conversation (réveil ou session épinglée), pour son nom.
  agent?: string
  agents: Record<string, Agent>
}

export type Taches = Record<string, Tache>

declare module 'claude-code' {
  interface PluginState {
    fil: { taches: Shaped<Taches>; moi: string }
  }
}
