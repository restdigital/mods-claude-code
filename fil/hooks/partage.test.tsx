import { expect, mock, test } from 'claude-code/testing'
import type { Engine } from 'claude-code/testing'
import type { On } from 'claude-code'

// Deux conversations : celle-ci (A, dans 01-business) et d'autres qui ont déjà
// écrit leur fichier dans ~/.claude/fil-sessions.
const HOME = 'C:/Users/moi'
const DOSSIER = `${HOME}/.claude/fil-sessions`
const T0 = 1_800_000_000_000

function monde(on: On) {
  const horloge = mock.clock(on, { now: T0 })
  mock.store(on)
  const fichiers = new Map<string, { texte: string; mtime: number }>()
  const cle = (p: string) => p.replace(/\\/g, '/')

  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('session.id', () => ({ value: 'A' }))
  on('session.root', () => ({ value: 'C:/Users/moi/Desktop/Projets/01-business' }))
  on('env.get', (_, e) => ({ value: e.name === 'USERPROFILE' ? HOME : e.name === 'LOCALAPPDATA' ? 'C:\\Users\\moi\\AppData\\Local' : undefined }))
  on('command.register', () => ({ value: { command: 'fil' } }))
  on('fs.read', (_, e) => {
    const f = fichiers.get(cle(e.path))
    if (!f) throw new Error(`absent : ${e.path}`)
    // Comme le moteur : rien au-delà de 4 194 304 octets.
    if (f.texte.length > 4_194_304) throw new Error('the file is over the 4194304-byte limit')
    return { value: f.texte }
  })
  on('fs.write', (_, e) => {
    fichiers.set(cle(e.path), { texte: e.text, mtime: horloge.now() })
    return { value: undefined }
  })
  // Comme le vrai : les enfants directs, fichiers et dossiers.
  on('fs.list', (_, e) => {
    const base = `${cle(e.path ?? '')}/`
    const vus = new Map<string, { name: string; kind: 'file' | 'directory'; size: number; mtimeMs: number; isLink: boolean }>()
    for (const [k, f] of fichiers) {
      if (!k.startsWith(base)) continue
      const [nom, ...reste] = k.slice(base.length).split('/')
      vus.set(nom!, { name: nom!, kind: reste.length ? 'directory' : 'file', size: f.texte.length, mtimeMs: f.mtime, isLink: false })
    }
    return { value: [...vus.values()] }
  })
  on('ui.invalidate', () => ({ value: undefined }))
  const sons: string[] = []
  on('audio.play', (_, e) => {
    sons.push((e as { clip: { asset: string } }).clip.asset)
    return { value: undefined }
  })
  on('tool.call', () => ({ result: {} }))
  on('turn.start', (_, e) => ({ turnId: e.turnId }))
  on('turn.complete', (_, e) => ({ text: e.answer }))
  // Sous Fil, rien d'autre ne dessine dans la bande.
  on('ui.render', ($, e) => {
    const { Box } = $.ui.resolve(e)
    return <Box />
  })

  const ecrire = (id: string, tache: object) =>
    fichiers.set(`${DOSSIER}/${id}.json`, { texte: JSON.stringify(tache), mtime: horloge.now() })
  const ecrireAutre = (id: string, titre: string, debut: number, nom: string, finiA?: number) =>
    ecrire(id, { titre, total: 3, faits: finiA ? 3 : 1, outil: '', debut, maj: debut, agents: {}, nom, finiA })
  return { horloge, fichiers, ecrire, ecrireAutre, sons }
}

// Les lignes principales de la bande, de haut en bas : p-<id> pour une liste de
// tâches, r-<id> pour une réponse sans liste.
async function lignes($: Engine) {
  const ui = await $.ui.mount({
    plugin: 'fil',
    component: 'AbovePrompt',
    surface: 'terminal',
    props: { hasSurvey: false, isWorking: false, maxRows: 20, bodyColumns: 100, scroll: { offset: 0, bodyRows: 20 }, view: {} },
  } as never)
  let arbre = JSON.stringify(await ui.drawn())
  if (arbre.includes('+ ' ) && arbre.includes('fil-plus') && arbre.includes(' autre')) {
    await ui.press({ key: 'fil-plus' })
    await ui.unmount()
    return lignes($)
  }
  await ui.unmount()
  return [...arbre.matchAll(/"key":"([pr]-\w+)"/g)].map(m => m[1])
}

const demarrer = ($: Engine) => $.session.start({ cwd: 'C:/x', surface: 'desktop', isInteractive: true })

test('les barres des autres conversations apparaissent ici, la plus récente en haut', async ($, on) => {
  const w = monde(on)
  w.ecrireAutre('B', 'Écrire la fiche', T0 - 120_000, '02-content')
  w.ecrireAutre('C', 'Corriger le site', T0 - 30_000, '')
  await demarrer($)

  expect(await lignes($)).toEqual(['p-C', 'p-B'])
})

test('le plan de cette conversation va dans son propre fichier et passe au-dessus', async ($, on) => {
  const w = monde(on)
  w.ecrireAutre('B', 'Écrire la fiche', T0 - 60_000, '02-content')
  await demarrer($)
  await $.tool.call({
    tool: 'mcp__ccd_turn__update_plan',
    items: [
      { content: 'Étape un', status: 'in_progress' },
      { content: 'Étape deux', status: 'pending' },
    ],
  } as never)

  const a = JSON.parse(w.fichiers.get(`${DOSSIER}/A.json`)!.texte)
  expect(a.titre).toBe('Étape un')
  expect(a.nom).toBe('01-business')
  // Le fichier de l'autre conversation n'est pas touché.
  expect(JSON.parse(w.fichiers.get(`${DOSSIER}/B.json`)!.texte).titre).toBe('Écrire la fiche')
  expect(await lignes($)).toEqual(['p-A', 'p-B'])
})

test('une conversation muette depuis plus de 2 h est ignorée', async ($, on) => {
  const w = monde(on)
  w.ecrireAutre('B', 'Écrire la fiche', T0 - 60_000, '02-content')
  await w.horloge.advance(3 * 3_600_000)
  await demarrer($)

  expect(await lignes($)).toEqual([])
})

test('une réponse sans liste de tâches s’affiche aussi, ici et ailleurs', async ($, on) => {
  const w = monde(on)
  w.ecrire('B', { titre: '', total: 0, faits: 0, outil: 'Lecture', debut: T0, maj: T0, agents: {}, nom: '02-content', tour: { debut: T0 - 5_000 } })
  await demarrer($)
  await $.turn.start({ text: '', turnId: 't1' } as never)

  expect(JSON.parse(w.fichiers.get(`${DOSSIER}/A.json`)!.texte).tour.debut).toBe(T0)
  expect(await lignes($)).toEqual(['r-A', 'r-B'])

  await w.horloge.advance(3000)
  await $.turn.complete({ answer: 'ok', durationMs: 3000, isAborted: false, turnId: 't1', reason: 'answer' } as never)
  expect(JSON.parse(w.fichiers.get(`${DOSSIER}/A.json`)!.texte).tour.finA).toBe(T0 + 3000)
})

test('une tâche terminée reste visible 5 s, puis /fil vider la ferme partout', async ($, on) => {
  const w = monde(on)
  w.ecrireAutre('B', 'Écrire la fiche', T0 - 7_200_000, '02-content', T0 - 2_000)
  await demarrer($)
  expect(await lignes($)).toEqual(['p-B'])

  const r = await $.command.run({ command: 'fil', args: 'vider', origin: { kind: 'composer' }, presentation: { layout: 'main', columns: 80 } } as never)
  expect(JSON.stringify(r)).toContain('fermée')
  expect(JSON.parse(w.fichiers.get(`${DOSSIER}/_fermes.json`)!.texte)['B:plan']).toBe(T0 - 7_200_000)
  // Le fichier de l'autre conversation n'est pas touché.
  expect(JSON.parse(w.fichiers.get(`${DOSSIER}/B.json`)!.texte).finiA).toBe(T0 - 2_000)
  expect(await lignes($)).toEqual([])
})

// Le texte des barres telles que le bureau les dessine.
async function dessin($: Engine, bodyColumns = 120, tout = true) {
  const ui = await $.ui.mount({
    plugin: 'fil',
    component: 'AbovePrompt',
    surface: 'desktop',
    props: { hasSurvey: false, isWorking: false, maxRows: 20, bodyColumns, scroll: { offset: 0, bodyRows: 20 }, view: {} },
  } as never)
  let arbre = JSON.stringify(await ui.drawn())
  if (tout && arbre.includes('+ ' ) && arbre.includes('fil-plus') && arbre.includes(' autre')) {
    await ui.press({ key: 'fil-plus' })
    await ui.unmount()
    return dessin($, bodyColumns, false)
  }
  await ui.unmount()
  return arbre
}

const plan = (statuts: string[]) =>
  ({ tool: 'mcp__ccd_turn__update_plan', items: statuts.map((status, i) => ({ content: `Étape ${i + 1}`, status })) }) as never

test('temps restant : estimé dès le départ, puis d’après la durée des étapes finies', async ($, on) => {
  const w = monde(on)
  await demarrer($)
  await $.tool.call(plan(['in_progress', 'pending', 'pending', 'pending']))
  // Avant la première étape : 4 × 90 s par défaut, soit environ 6 min.
  expect(await dessin($)).toContain('≈ 6 min')
  // La barre avance pendant l'étape, sans attendre qu'elle soit finie.
  expect(await dessin($)).toContain('>0 %<')
  await w.horloge.advance(60_000)
  expect(await dessin($)).not.toContain('>0 %<')

  // Une étape en 6 min (1 + 5), il en reste 3 : environ 18 min.
  await w.horloge.advance(5 * 60_000)
  await $.tool.call(plan(['completed', 'in_progress', 'pending', 'pending']))
  expect(await dessin($)).toContain('≈ 18 min')

  // 2 min plus tard, l'étape en cours a avancé : environ 16 min.
  await w.horloge.advance(2 * 60_000)
  expect(await dessin($)).toContain('≈ 16 min')

  // Finie : plus d'estimation.
  await $.tool.call(plan(['completed', 'completed', 'completed', 'completed']))
  expect(await dessin($)).not.toContain('≈')
})

test('une réponse qui s’arrête avant la fin de la liste met la barre en pause, avec un son', async ($, on) => {
  const w = monde(on)
  await demarrer($)
  await $.turn.start({ text: '', turnId: 't1' } as never)
  await $.tool.call(plan(['completed', 'in_progress', 'pending']))
  await w.horloge.advance(60_000)
  await $.turn.complete({ answer: 'Tu choisis A ou B ?', durationMs: 60_000, isAborted: false, turnId: 't1', reason: 'answer' } as never)

  const a = JSON.parse(w.fichiers.get(`${DOSSIER}/A.json`)!.texte)
  expect(a.attente).toBe(T0 + 60_000)
  expect(w.sons).toContain('fx/attente.mp3')
  expect(await dessin($)).toContain('à toi')

  // 10 min d'attente : le chrono reste figé, puis ne les compte pas à la reprise.
  await w.horloge.advance(10 * 60_000)
  expect(await dessin($)).toContain('1m 00s')
  await $.turn.start({ text: '', turnId: 't2' } as never)
  const b = JSON.parse(w.fichiers.get(`${DOSSIER}/A.json`)!.texte)
  expect(b.attente).toBeUndefined()
  expect(b.debut).toBe(T0 + 10 * 60_000)
  expect(await dessin($)).not.toContain('à toi')
})

test('une question sonne aussi après une liste finie, ou sans liste', async ($, on) => {
  const w = monde(on)
  await demarrer($)
  await w.horloge.advance(61_000)
  await $.turn.start({ text: '', turnId: 't1' } as never)
  await $.tool.call(plan(['completed', 'completed', 'completed']))
  expect(w.sons).toEqual(['fx/fin.mp3'])
  await w.horloge.advance(5_000)
  await $.tool.call({ tool: 'AskUserQuestion', questions: [] } as never)
  expect(w.sons).toEqual(['fx/fin.mp3', 'fx/attente.mp3'])
  // Liste finie : pas de pause ambre.
  expect(JSON.parse(w.fichiers.get(`${DOSSIER}/A.json`)!.texte).attente).toBeUndefined()

  // Réponse suivante sans liste : la question sonne encore.
  await $.turn.complete({ answer: 'ok', durationMs: 5_000, isAborted: false, turnId: 't1', reason: 'answer' } as never)
  await w.horloge.advance(120_000)
  await $.turn.start({ text: '', turnId: 't2' } as never)
  await $.tool.call({ tool: 'AskUserQuestion', questions: [] } as never)
  expect(w.sons.filter(s => s === 'fx/attente.mp3')).toHaveLength(2)
})

test('les sous-agents ne sonnent jamais, et Claude qui les attend n’est pas « à toi »', async ($, on) => {
  const w = monde(on)
  w.ecrire('A', {
    titre: '', total: 0, faits: 0, outil: '', debut: T0, maj: T0, nom: '01-business',
    agents: { ag1: { n: 1, desc: 'Chercher', modele: 'haiku 5.5', debut: T0 - 5_000, outil: 'Lecture' } },
  })
  await demarrer($)
  await $.turn.start({ text: '', turnId: 't1' } as never)
  await $.tool.call(plan(['completed', 'in_progress', 'pending']))
  await w.horloge.advance(60_000)
  await $.turn.complete({ answer: 'J’attends le sous-agent.', durationMs: 60_000, isAborted: false, turnId: 't1', reason: 'answer' } as never)
  expect(JSON.parse(w.fichiers.get(`${DOSSIER}/A.json`)!.texte).attente).toBeUndefined()
  expect(await dessin($)).not.toContain('à toi')
  await $.turn.complete({ answer: 'fini', durationMs: 5000, isAborted: false, turnId: 'x', reason: 'answer', agentId: 'ag1' } as never)
  expect(w.sons).toEqual([])
})

test('une fin bloquée sur ta réponse sonne l’attente, pas la fin', async ($, on) => {
  const w = monde(on)
  await demarrer($)
  await w.horloge.advance(61_000)
  await $.turn.start({ text: '', turnId: 't1' } as never)
  await $.tool.call(plan(['completed', 'in_progress']))
  await $.tool.call({ tool: 'mcp__ccd_turn__wrap_up', recap: 'r', ask: 'On publie ?', blocked: true } as never)
  expect(w.sons).toEqual(['fx/attente.mp3'])
})

test('une routine planifiée s’affiche depuis son journal, sans y écrire', async ($, on) => {
  const w = monde(on)
  const LOGS = 'C:/AIOS/luxe/recap'
  w.fichiers.set(`${HOME}/.claude/fil-routines.json`, { texte: JSON.stringify([{ nom: 'VOWD Nuit', dossier: LOGS }]), mtime: T0 })
  const d = new Date(T0 - 10 * 60_000)
  const p = (n: number) => String(n).padStart(2, '0')
  const f = new Date(T0)
  const hf = `${p(f.getMonth() + 1)}/${p(f.getDate())}/${f.getFullYear()} ${p(f.getHours())}:${p(f.getMinutes())}:${p(f.getSeconds())}`
  const h = `${p(d.getMonth() + 1)}/${p(d.getDate())}/${d.getFullYear()} ${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`
  w.fichiers.set(`${LOGS}/log-nuit-x.txt`, { texte: `${h} dÃ©but, C:/claude.exe\n`, mtime: T0 - 10 * 60_000 })
  await demarrer($)
  expect(await dessin($)).toContain('VOWD Nuit')
  expect(await dessin($)).not.toContain('Réponse en cours')
  w.fichiers.set(`${LOGS}/log-nuit-x.txt`, { texte: `${h} dÃ©but, C:/claude.exe\nsortie\n${hf} fin, code 0\n`, mtime: T0 + 1 })
  await w.horloge.advance(2_000)
  expect(await dessin($)).toContain('✓')
  expect([...w.fichiers.keys()].filter(k => k.startsWith(LOGS))).toEqual([`${LOGS}/log-nuit-x.txt`])
})

test('un employé qui escalade vers son supérieur est signalé en ambre', async ($, on) => {
  const w = monde(on)
  w.ecrire('A', {
    titre: '',
    total: 0,
    faits: 0,
    outil: '',
    debut: T0,
    maj: T0,
    nom: '01-business',
    agents: { ag1: { n: 1, desc: 'Résumer les fichiers', modele: 'haiku 5.5', debut: T0 - 5_000, outil: 'Lecture' } },
  })
  await demarrer($)
  await $.turn.complete({
    answer: 'STATUT : ESCALADE → employe-sonnet (il faut corriger du code)\nRÉSUMÉ : …',
    durationMs: 5000,
    isAborted: false,
    turnId: 't2',
    reason: 'answer',
    agentId: 'ag1',
  } as never)

  const a = JSON.parse(w.fichiers.get(`${DOSSIER}/A.json`)!.texte)
  expect(a.agents.ag1.escalade).toBe('sonnet')
  const d = await dessin($)
  expect(d).toContain('↑ sonnet')
  expect(d).toContain('1 ↑ escaladé')
})

// Fenêtre étroite : 95 colonnes ≈ 700 px, 54 colonnes ≈ 400 px (7,4 px par colonne).
test('fenêtre étroite (500 et 400 px) : toutes les lignes en barres, titre sans chevauchement, jamais plus large que la bande', async ($, on) => {
  const w = monde(on)
  w.ecrireAutre('B', 'Retirer l’unité en double (« vues ») sous les grands chiffres', T0 - 60_000, '02-content')
  w.ecrireAutre('C', 'Corriger le site', T0 - 30_000, '')
  await demarrer($)

  const large = await dessin($, 95)
  const largeurs = [...large.matchAll(/"width":(\d+)/g)].map(m => Number(m[1]))
  expect(largeurs.length).toBeGreaterThan(0)
  for (const l of largeurs) expect(l).toBeLessThanOrEqual(Math.round(95 * 7.4) - 76)
  expect(large).toContain('"key":"p-C"')

  // 0.22 : plus de ligne unique sous 600 px (elle cachait les tâches et coupait la jauge).
  for (const cols of [68, 54]) {
    const etroit = await dessin($, cols)
    expect(etroit).not.toContain('fil-compact')
    expect(etroit).toContain('"key":"p-B"')
    expect(etroit).toContain('"key":"p-C"')
    for (const m of etroit.matchAll(/"width":(\d+)/g)) expect(Number(m[1])).toBeLessThanOrEqual(Math.round(cols * 7.4) - 76)
    // 0.23.2 : le titre (largeur estimée par lettre) s'arrête au moins 16 px avant la barre.
    const larg = (t: string) => [...t].reduce((w, c) => w + (/[A-ZÀ-ÖÉ0-9]/.test(c) ? 8.3 : c === ' ' ? 3.8 : /[il.,:;'|!]/.test(c) ? 3.6 : 6.9), 0)
    const svgs = [...etroit.matchAll(/<text x=\\"24\\"[^]*?font-weight=\\"600\\">([^<]*)<\/tspan>[^]*?<rect x=\\"(-?[\d.]+)\\"/g)]
    expect(svgs.length).toBeGreaterThan(1)
    for (const [, titre, x] of svgs) expect(24 + larg(titre!) + 16).toBeLessThanOrEqual(Number(x))
  }
})

test('moteur 2.1.325 : l’app de bureau démarre « non interactive », la bande dessinée rend le son de fin', async ($, on) => {
  const w = monde(on)
  await $.session.start({ cwd: 'C:/x', surface: null, isInteractive: false } as never)
  await dessin($)
  await w.horloge.advance(61_000)
  await $.turn.start({ text: 'Retirer l’unité', turnId: 't1' } as never)
  await w.horloge.advance(40_000)
  await $.turn.complete({ answer: 'ok', durationMs: 40_000, isAborted: false, turnId: 't1', reason: 'answer' } as never)
  expect(w.sons).toEqual(['fx/fin.mp3'])
})

test('les réveils cachés du watcher et les alertes AIOS s’affichent, sans y écrire', async ($, on) => {
  const w = monde(on)
  const R = `${HOME}/Desktop/AIOS/05-outils/routines`
  const d = new Date(T0 - 2 * 60_000)
  const p = (n: number) => String(n).padStart(2, '0')
  const nomR = `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}_${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}-ceo.jsonl`
  const agent = '{"type":"assistant","message":{"content":[{"type":"tool_use","id":"t1","name":"Agent","input":{}}]}}'
  w.fichiers.set(`${R}/runs/${nomR}`, { texte: `{"type":"system"}\n${agent}\n`, mtime: T0 })
  const a = new Date(T0)
  const quand = `${a.getFullYear()}-${p(a.getMonth() + 1)}-${p(a.getDate())} ${p(a.getHours())}:${p(a.getMinutes())}:${p(a.getSeconds())}`
  // Lignes copiées du vrai alertes.log : l'en-tête contient des « | », deux alertes à la même seconde.
  const al = (boite: string, de: string, objet: string) =>
    `${quand} | ${boite} | ## 2026-11-13 22:08 | DE : ${de} | À : ${boite} | PRIORITÉ : haute | nouveau | ${objet}`
  w.fichiers.set(`${R}/alertes.log`, {
    texte: `﻿${al('agent-chef', 'ceo', 'mission du soir')}\n${al('agent-chef', 'intendant', 'réveils visibles')}\n${al('user', 'intendant', 'TEST alerte watcher')}\n`,
    mtime: T0,
  })
  await demarrer($)
  const avant = await dessin($)
  expect(avant).toContain('>CEO<')
  expect(avant).toContain('1 sous-agent')
  // Point 2 : « Alerte AGENT » (l'expéditeur qui attend), jamais le texte du message.
  expect(avant).toContain('>Alerte INTENDANT<')
  expect(avant).toContain('>Alerte CEO<')
  for (const x of ['TEST alerte watcher', 'mission du soir', 'réveils visibles', 'nouveau', 'DE : ']) expect(avant).not.toContain(x)
  // Vraie ligne de fin (le type n'est pas en tête), suivie d'autres lignes système.
  w.fichiers.set(`${R}/runs/${nomR}`, {
    texte: `${agent}\n{"duration_api_ms":36114,"stop_reason":"end_turn","is_error":false,"type":"result","subtype":"success","result":"ok"}\n{"type":"system","subtype":"ui_invalidate"}\n`,
    mtime: T0 + 1,
  })
  // Les réveils sont relus toutes les 5 s : la fin est vue à 5 s, avant le retrait.
  await w.horloge.advance(5_000)
  expect(await dessin($)).toContain('✓')
  await w.horloge.advance(20 * 60_000)
  const apres = await dessin($)
  expect(apres).not.toContain('>CEO<')
  // 0.24 : l'alerte quitte la bande 10 s après son heure.
  expect(apres).not.toContain('Alerte INTENDANT')
  expect([...w.fichiers.keys()].filter(k => k.startsWith(R)).length).toBe(2)
})

test('la barre d’un réveil porte le nom de l’agent, et ses sous-agents « agent › tâche »', async ($, on) => {
  const w = monde(on)
  const R = `${HOME}/Desktop/AIOS/05-outils/routines`
  const d = new Date(T0 - 2 * 60_000)
  const p = (n: number) => String(n).padStart(2, '0')
  const nomR = `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}_${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}-installateur.jsonl`
  const S = 'fedfab38-55df-4ca8-ab4c-35b1f9ba4eb8'
  // Première ligne copiée d'un vrai runs/*.jsonl.
  w.fichiers.set(`${R}/runs/${nomR}`, {
    texte: `{"type":"system","subtype":"hook_started","hook_id":"2834576f-06f2-44f2-9e08-93e2e6052469","hook_name":"SessionStart:startup","hook_event":"SessionStart","uuid":"c23f2951-70ff-46fe-bc39-4a10014dad8a","session_id":"${S}"}\n`,
    mtime: T0,
  })
  // Fichier Fil réel d'un réveil : nom = dossier « AIOS ».
  w.ecrire(S, {
    titre: '', total: 0, faits: 0, outil: 'Sous-agent', debut: T0 - 60_000, maj: T0 - 1_000,
    agents: {
      a1: { n: 1, desc: 'HOCS correctif mods', modele: 'opus 5.5', debut: T0 - 30_000, outil: 'Commande' },
      a2: { n: 2, desc: 'installateur › déjà préfixé', modele: 'opus 5.5', debut: T0 - 20_000 },
    },
    tour: { debut: T0 - 60_000 }, nom: 'AIOS',
  })
  w.ecrire('B', { titre: '', total: 0, faits: 0, outil: '', debut: T0 - 60_000, maj: T0 - 1_000, agents: { b1: { n: 1, desc: 'relire le site', modele: 'sonnet', debut: T0 - 30_000 } }, tour: { debut: T0 - 60_000, finA: T0 - 2_000 }, nom: 'AIOS' })
  await demarrer($)
  const t = await dessin($)
  expect(t).toContain('>INSTALLATEUR<')
  expect(t).toContain('INSTALLATEUR › HOCS correctif mods')
  expect(t).not.toContain('INSTALLATEUR › INSTALLATEUR ›')
  // Une vraie conversation (pas un réveil) : plus jamais « AIOS » (l’utilisateur, 14/11).
  expect(t).not.toContain('AIOS')
  expect(t).toContain('relire le site')
  expect(t).not.toContain('AIOS › ')
})

test('les lignes fermées par × restent fermées, même au-delà de 50 fermetures (vraies lignes « Réponse terminée »)', async ($, on) => {
  const w = monde(on)
  // 40 réponses finies d'autres conversations, comme les vrais fichiers de fil-sessions (total 0, tour fini).
  for (let i = 0; i < 40; i++) {
    const d = T0 - 15 * 60_000 + i * 10_000
    w.ecrire(`S${i}`, { titre: '', total: 0, faits: 0, outil: '', debut: d, maj: d + 30_000, agents: {}, nom: 'AIOS', tour: { debut: d, finA: T0 - 1_000 } })
  }
  // Une fermeture vieille de 25 h, qui doit être purgée à la prochaine écriture.
  w.fichiers.set(`${DOSSIER}/_fermes.json`, { texte: JSON.stringify({ 'vieux:tour': T0 - 25 * 3_600_000 }), mtime: T0 })
  await demarrer($)
  expect((await lignes($)).length).toBe(40)
  await $.command.run({ command: 'fil', args: 'vider', origin: { kind: 'composer' }, presentation: { layout: 'main', columns: 80 } } as never)
  expect(await lignes($)).toEqual([])
  await w.horloge.advance(10 * 60_000)
  expect(await lignes($)).toEqual([])
  // Une fermeture de plus de 24 h est purgée, les autres restent.
  const f = JSON.parse(w.fichiers.get(`${DOSSIER}/_fermes.json`)!.texte)
  expect(f['vieux:tour']).toBeUndefined()
  expect(Object.keys(f).length).toBe(80)
})

test('la barre porte le titre de la conversation (customTitle du transcript), sinon le dossier', async ($, on) => {
  const w = monde(on)
  // Ligne copiée d'un vrai transcript (session lancée avec --name par le watcher).
  w.fichiers.set(`${HOME}/.claude/projects/C--Users-moi-Desktop-Projets-01-business/A.jsonl`, {
    texte: '{"type":"user","message":{"content":"x"}}\n{"type":"custom-title","customTitle":"14 Installateur - reveil 22:48","sessionId":"A"}\n{"type":"custom-title","customTitle":"00 · CEO","sessionId":"A"}\n',
    mtime: T0,
  })
  await demarrer($)
  await $.tool.call(plan(['in_progress', 'pending']))
  expect(JSON.parse(w.fichiers.get(`${DOSSIER}/A.json`)!.texte).nom).toBe('00 · CEO')
})

// --- Fil 0.17 : ligne fantôme, tâche affichée, copie du nom du chat, 3 sons.
const ROUT = `${HOME}/Desktop/AIOS/05-outils/routines`
// Vraies lignes de 05-outils/routines/sessions-epinglees.json (13/11).
const EPINGLES =
  '{\n  "installateur":    { "titre": "14 · CTO › Installateur",      "session": "079f76ce-2532-4db6-878a-c4ae612119cc" },\n  "montage-gta":     { "titre": "20 · CMO › Montage GTA",       "session": "26150fba-c7f0-4a4d-baf9-f3708e688f6a" }\n}'
// Première ligne réelle d'un runs/*.jsonl (réveil montage-gta 21:49), session_id remplacé.
const debutRun = (s: string) =>
  `{"type":"system","subtype":"hook_started","hook_id":"7e7578f0-43f0-4a6b-9f71-744ad5ca44c5","hook_name":"SessionStart:startup","hook_event":"SessionStart","uuid":"2c432f5b-2948-4e05-a79b-b7281717a9b7","session_id":"${s}"}\n`
const p2 = (n: number) => String(n).padStart(2, '0')
const nomRun = (d: Date, agent: string) =>
  `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}_${p2(d.getHours())}${p2(d.getMinutes())}${p2(d.getSeconds())}-${agent}.jsonl`
// Deux blocs réels de _boite/installateur.md (13/11 22:12 et 23:31).
const BOITE =
  '# Boîte de installateur\n\n## 2026-11-13 22:12 | DE : intendant | À : installateur | PRIORITÉ : normale\nSTATUT : fait (accusé de réception, aucune action)\nOBJET : Fil 0.14.0 reçu\n\n## 2026-11-13 23:31 | DE : agent-chef | À : installateur | PRIORITÉ : normale\nSTATUT : pris (installateur 23:5x, Fil 0.17.0 en cours)\nOBJET : Fil : 1) ligne fantôme ; 2) sons distincts (demande de l’utilisateur)\nDEMANDE : 1) BUG\n'
const monter = ($: Engine) =>
  $.ui.mount({
    plugin: 'fil',
    component: 'AbovePrompt',
    surface: 'desktop',
    props: { hasSurvey: false, isWorking: false, maxRows: 20, bodyColumns: 120, scroll: { offset: 0, bodyRows: 20 }, view: {} },
  } as never)
const ligneAlerte = (d: Date) =>
  `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())} ${p2(d.getHours())}:${p2(d.getMinutes())}:${p2(d.getSeconds())} | user | ## 2026-11-13 22:08 | DE : intendant | À : user | PRIORITÉ : haute | nouveau | TEST alerte watcher\n`

test('ligne fantôme : une conversation qui n’écrit plus depuis 20 min sans fin est grise « interrompu », fermable, chrono figé', async ($, on) => {
  const w = monde(on)
  w.fichiers.set(`${ROUT}/sessions-epinglees.json`, { texte: EPINGLES, mtime: T0 })
  // Le vrai fichier Fil du réveil montage-gta 21:49 (tué à 21:55, « Écriture · 96m 46s » à l'écran), dates décalées.
  const S = 'G6460'
  w.fichiers.set(`${ROUT}/runs/${nomRun(new Date(T0 - 35 * 60_000), 'montage-gta')}`, { texte: debutRun(S), mtime: T0 - 20 * 60_000 - 5_000 })
  w.fichiers.set(`${DOSSIER}/${S}.json`, {
    texte: JSON.stringify({ titre: '', total: 0, faits: 0, outil: 'Écriture', debut: T0 - 35 * 60_000, maj: T0 - 20 * 60_000 - 5_000, agents: {}, tour: { debut: T0 - 35 * 60_000 }, nom: 'AIOS' }),
    mtime: T0 - 20 * 60_000 - 5_000,
  })
  // Une conversation vivante (écrit il y a 1 min) reste en cours.
  w.fichiers.set(`${DOSSIER}/V.json`, {
    texte: JSON.stringify({ titre: '', total: 0, faits: 0, outil: 'Commande', debut: T0 - 30 * 60_000, maj: T0 - 60_000, agents: {}, tour: { debut: T0 - 30 * 60_000 }, nom: 'AIOS' }),
    mtime: T0 - 60_000,
  })
  await demarrer($)
  const t = await dessin($)
  expect(t).toContain('MONTAGE-GTA · interrompu')
  expect(t).toContain('interrompu')
  expect(t).toContain('il y a 20 min')
  expect(t).not.toContain('Écriture')
  expect(t).toContain('#8E8A84')
  expect(t).toContain('Commande')
  expect(await lignes($)).toEqual(['r-V', 'r-G6460'])
  // × la ferme pour de bon.
  const ui = await monter($)
  await ui.press({ key: 'x-r-G6460' })
  await ui.unmount()
  expect(await lignes($)).toEqual(['r-V'])
})

test('pas « interrompu » quand la conversation attend l’utilisateur ; une liste tuée ne court plus ; agents tués en gris', async ($, on) => {
  const w = monde(on)
  const vieux = T0 - 20 * 60_000 - 5_000
  // Question posée pendant le tour, rien écrit depuis 40 min : elle attend l’utilisateur.
  w.fichiers.set(`${DOSSIER}/Q.json`, {
    texte: JSON.stringify({ titre: '', total: 0, faits: 0, outil: '', debut: vieux, maj: vieux, agents: {}, tour: { debut: vieux }, question: vieux + 1_000, nom: 'AIOS' }),
    mtime: vieux,
  })
  // Vrai fichier 7151f9f1 (liste de 5 tuée à l'étape 1, un sous-agent lancé), dates décalées.
  w.fichiers.set(`${DOSSIER}/K.json`, {
    texte: JSON.stringify({ titre: 'Lancer scripts de contrôle', total: 5, faits: 1, outil: '', debut: vieux, maj: vieux, agents: { adb: { n: 1, desc: 'Relecture indépendante des passations', modele: 'sonnet 5.5', debut: vieux, outil: 'Commande' } }, tour: { debut: vieux - 3_000 }, nom: 'AIOS', faitA: vieux }),
    mtime: vieux,
  })
  await demarrer($)
  const t = await dessin($)
  expect(await lignes($)).toEqual(['r-Q', 'r-K'])
  expect(t).toContain('interrompu')
  expect(t).toContain('interrompus')
  expect(t).not.toContain('"key":"p-K"')
  // La ligne Q court toujours (pas grise) : une seule ligne interrompue.
  expect([...t.matchAll(/"alt":"[^"]* · interrompu · /g)].length).toBe(1)
})

test('une conversation épinglée porte son titre ; sans conversation de l’app, ni ⧉ ni clic', async ($, on) => {
  const w = monde(on)
  w.fichiers.set(`${ROUT}/sessions-epinglees.json`, {
    texte: '{\n  "qg":              { "titre": "12 · CTO › QG",                "session": "f5650f2c-19cb-4bee-b4e9-7d6668cf6f43" }\n}',
    mtime: T0,
  })
  w.fichiers.set(`${DOSSIER}/f5650f2c-19cb-4bee-b4e9-7d6668cf6f43.json`, {
    texte: JSON.stringify({ titre: '', total: 0, faits: 0, outil: 'Lecture', debut: T0 - 60_000, maj: T0, agents: {}, tour: { debut: T0 - 60_000 }, nom: 'AIOS', tache: 'Refais le QG' }),
    mtime: T0,
  })
  w.ecrire('B', { titre: '', total: 0, faits: 0, outil: 'Lecture', debut: T0 - 60_000, maj: T0, agents: {}, tour: { debut: T0 - 60_000 }, nom: 'AIOS', tache: 'Autre chose' })
  await demarrer($)
  const t = await dessin($)
  expect(t).toContain('>QG<')
  expect(t).not.toContain('Refais le QG')
  expect(t).not.toContain('"key":"c-r-')
  expect(t).not.toContain('"key":"o-r-')
})

// Vrais fichiers de 00:55 le 14/11 (capture de l’utilisateur) : fil-sessions et Claude-Data, ids gardés.
const EPINGLES_VRAIES =
  '{\n  "ceo":             { "titre": "00 · CEO",                    "session": "ed31ff85-1675-4a0f-b8fe-b15ac5e5d2df" },\n  "dev-diffusion":   { "titre": "10 · CTO › Dev Diffusion",     "session": "0cfddb42-35df-4eef-ac18-a77809a4f9d1" },\n  "qg":              { "titre": "12 · CTO › QG",                "session": "f5650f2c-19cb-4bee-b4e9-7d6668cf6f43" }\n}'
const BUREAU = 'C:/Users/moi/AppData/Local/Claude-Data/claude_pzs8sxrjxfjjc/claude-code-sessions/6ad34011-82ac-4b4f-b1ef-7cb55a1d8cd4/15a28d3a-3b7e-418b-9555-72bb127f2ea2'

function monde018(on: On) {
  const w = monde(on)
  const lances: string[][] = []
  const sortie = { stdout: '' }
  on('process.run', (_, e) => {
    lances.push((e as { argv: string[] }).argv)
    return { value: { exitCode: 0, stdout: sortie.stdout, stderr: '' } }
  })
  w.fichiers.set(`${ROUT}/sessions-epinglees.json`, { texte: EPINGLES_VRAIES, mtime: T0 })
  w.fichiers.set(`${BUREAU}/local_686c2395-27de-40e5-85d8-6f2046428f3e.json`, {
    texte: JSON.stringify({ sessionId: 'local_686c2395-27de-40e5-85d8-6f2046428f3e', cliSessionId: '0cfddb42-35df-4eef-ac18-a77809a4f9d1', title: '10 · CTO › Dev Diffusion', isArchived: false, lastActivityAt: T0 - 1 }),
    mtime: T0,
  })
  w.fichiers.set(`${BUREAU}/local_08cb8502-e6a2-4c59-b6ba-913d9238f897.json`, {
    texte: JSON.stringify({ sessionId: 'local_08cb8502-e6a2-4c59-b6ba-913d9238f897', cliSessionId: 'ed31ff85-1675-4a0f-b8fe-b15ac5e5d2df', title: '00 · CEO', isArchived: false, lastActivityAt: T0 - 1 }),
    mtime: T0,
  })
  return { ...w, lances, sortie }
}

test('les vrais noms de 00:55 (« 12 QG - reveil 00:36 », « Tu es le CEO ») donnent l’agent', async ($, on) => {
  const w = monde018(on)
  w.ecrire('d4ac2f8e-4225-4429-9f3d-c58d3e8d29c1', { titre: '', total: 0, faits: 0, outil: '', debut: T0 - 60_000, maj: T0 - 1_000, agents: {}, tour: { debut: T0 - 60_000, finA: T0 - 1_000 }, nom: '12 QG - reveil 00:36', tache: "Tu es 12 QG de l'AIOS (C:\Users\moi\Desktop\AIOS). Reveil " })
  w.ecrire('X', { titre: '', total: 0, faits: 0, outil: '', debut: T0 - 60_000, maj: T0 - 1_000, agents: {}, tour: { debut: T0 - 60_000, finA: T0 - 1_000 }, nom: 'AIOS', agent: 'ceo' })
  w.ecrire('Y', { titre: '', total: 0, faits: 0, outil: '', debut: T0 - 60_000, maj: T0 - 1_000, agents: {}, tour: { debut: T0 - 60_000, finA: T0 - 1_000 }, nom: 'AIOS', tache: 'Range le dossier' })
  await demarrer($)
  const t = await dessin($)
  expect(t).toContain('>QG<')
  expect(t).toContain('>CEO<')
  expect(t).not.toContain('Range le dossier')
  expect(t).not.toContain('AIOS')
})

test('0.18 : noms sans « AIOS » ni numéro, « DEV-DIFFUSION · 1 agent lancé », réveils sans bouton', async ($, on) => {
  const w = monde018(on)
  // Vrai fichier 118f3083 (réveil dev-diffusion 00:47, runs/ illisible) et ed48e331 (réveil CEO 00:46), dates décalées.
  w.ecrire('118f3083-65c6-404d-88b0-c95fc513c9b9', {
    titre: '', total: 0, faits: 0, outil: 'Commande', debut: T0 - 60_000, maj: T0 - 1_000, nom: 'AIOS',
    agent: 'dev-diffusion',
    agents: { a1: { n: 1, desc: 'dev-diffusion › HOCS contrôle', modele: 'opus 5.5', debut: T0 - 30_000 } },
    tour: { debut: T0 - 60_000 },
  })
  w.ecrire('ed48e331-9e35-4e2e-ade2-407bf899ce31', {
    titre: '', total: 0, faits: 0, outil: '', debut: T0 - 90_000, maj: T0 - 2_000, nom: '00 CEO - reveil 00:46',
    tache: "Tu es le CEO de l'AIOS (C:\\Users\\moi\\Desktop\\AIOS). Reveil", agents: {}, tour: { debut: T0 - 90_000, finA: T0 - 2_000 },
  })
  await demarrer($)
  const t = await dessin($)
  expect(t).not.toContain('AIOS')
  expect(t).not.toContain('Tu es')
  expect(t).not.toContain('00 CEO')
  expect(t).toContain('>DEV-DIFFUSION<')
  expect(t).toContain('>CEO<')
  expect(t).toContain('DEV-DIFFUSION · 1 agent lancé')
  expect(t).toContain('DEV-DIFFUSION › HOCS contrôle')
  // 0.19 : réveils (claude -p) = pas une conversation de l'app : aucun bouton, ni ↗ ni ⧉.
  expect(t).not.toContain('"key":"o-')
  expect(t).not.toContain('"key":"c-')
})


test('un réveil de plus de 4 Mo ne casse plus la lecture des autres (limite de $.fs.read)', async ($, on) => {
  const w = monde018(on)
  const R = `${HOME}/Desktop/AIOS/05-outils/routines`
  const gros = 'S-GROS'
  const petit = 'S-PETIT'
  const d = new Date(T0 - 5 * 60_000)
  // Le gros (13,8 Mo comme 2026-11-14_000103-qg) passe en premier dans la liste.
  w.fichiers.set(`${R}/runs/${nomRun(d, 'qg')}`, { texte: 'x'.repeat(4_194_305), mtime: T0 })
  w.fichiers.set(`${R}/runs/${nomRun(new Date(T0 - 2 * 60_000), 'dev-diffusion')}`, { texte: debutRun(petit), mtime: T0 })
  w.sortie.stdout = debutRun(gros)
  w.ecrire(petit, { titre: '', total: 0, faits: 0, outil: '', debut: T0 - 60_000, maj: T0 - 1_000, agents: {}, tour: { debut: T0 - 60_000 }, nom: 'AIOS' })
  w.ecrire(gros, { titre: '', total: 0, faits: 0, outil: '', debut: T0 - 90_000, maj: T0 - 1_000, agents: {}, tour: { debut: T0 - 90_000 }, nom: 'AIOS' })
  await demarrer($)
  const t = await dessin($)
  expect(t).toContain('>DEV-DIFFUSION<')
  expect(t).toContain('>QG<')
})

// Position : la jauge (Jauge+) garde ce qu'elle reçoit de next(e) au-dessus d'elle. Quel que
// soit l'ordre de chargement (jauge dehors ou dedans), Fil doit être au-dessus de « Contexte ».
const jauge = (tier: 'prepend' | 'append') => ({
  name: `jauge-${tier}`,
  tier,
  register(on: On) {
    on('ui.render', { component: 'AbovePrompt' }, async ($, e, next) => {
      const autres = await next(e)
      const { Box, Text } = $.ui.resolve(e)
      return (
        <Box flexDirection="column">
          {autres ?? null}
          <Text key="ctx">Contexte 0 %</Text>
        </Box>
      )
    })
  },
})
for (const tier of ['prepend', 'append'] as const)
  test(`0.19 : chat neuf, jauge ${tier === 'prepend' ? 'dehors' : 'dedans'} : Fil au-dessus de la jauge`, { plugins: [jauge(tier)] }, async ($, on) => {
    const w = monde(on)
    w.ecrireAutre('B', 'Écrire la fiche', T0 - 60_000, '02-content')
    await demarrer($)
    for (const cols of [120, 60]) {
      const t = await dessin($, cols)
      expect(t.indexOf('Écrire la fiche')).toBeGreaterThan(-1)
      expect(t.indexOf('Écrire la fiche')).toBeLessThan(t.indexOf('Contexte 0 %'))
    }
  })

test('0.21 : 8 lignes, 5 visibles + « + 3 autres » ; un clic montre tout, un 2e clic réduit', async ($, on) => {
  const w = monde(on)
  for (let i = 0; i < 8; i++) {
    const d = T0 - 60_000 - i * 1_000
    w.ecrire(`S${i}`, { titre: '', total: 0, faits: 0, outil: '', debut: d, maj: d + 30_000, agents: {}, nom: 'AIOS', tour: { debut: d, finA: T0 - 1_000 } })
  }
  await demarrer($)
  const n = (t: string) => [...t.matchAll(/"key":"r-S\d"/g)].length
  const monter = () =>
    $.ui.mount({
      plugin: 'fil',
      component: 'AbovePrompt',
      surface: 'desktop',
      props: { hasSurvey: false, isWorking: false, maxRows: 20, bodyColumns: 120, scroll: { offset: 0, bodyRows: 20 }, view: {} },
    } as never)
  const clic = async () => {
    const u = await monter()
    await u.press({ key: 'fil-plus' })
    await u.unmount()
  }
  const voir = async () => {
    const u = await monter()
    const t = JSON.stringify(await u.drawn())
    await u.unmount()
    return t
  }
  let t = await voir()
  expect(n(t)).toBe(5)
  expect(t).toContain('+ 3 autres')
  await clic()
  t = await voir()
  expect(n(t)).toBe(8)
  expect(t).toContain('▴ réduire')
  await clic()
  expect(n(await voir())).toBe(5)
})

// --- Fil 0.23 : base 0.14.1 + les 8 points de l’utilisateur (15/11 22:09), rien d'autre.
test('0.23 point 1 : réveil = tâche normale (barre, durée, ✓) au nom de l’agent ; agent lu dans la 1re ligne du prompt ; aucun texte de message', async ($, on) => {
  const w = monde(on)
  w.fichiers.set(`${ROUT}/sessions-epinglees.json`, { texte: EPINGLES_VRAIES, mtime: T0 })
  const run = nomRun(new Date(T0 - 2 * 60_000), 'ceo')
  w.fichiers.set(`${ROUT}/runs/${run}`, { texte: debutRun('R9'), mtime: T0 })
  // Vraie consigne du watcher, 1re ligne seulement lue.
  await demarrer($)
  await $.turn.start({ text: "Tu es 10 Dev Diffusion de l'AIOS (C:\Users\moi\Desktop\AIOS). Reveil automatique\nOBJET : secret du message", turnId: 't1' } as never)
  const t = await dessin($)
  expect(t).toContain('>CEO<')
  expect(t).toContain('>DEV-DIFFUSION<')
  for (const x of ['Tu es', 'Reveil automatique', 'secret du message', 'AIOS']) expect(t).not.toContain(x)
  expect(JSON.parse(w.fichiers.get(`${DOSSIER}/A.json`)!.texte).agent).toBe('dev-diffusion')
  expect(JSON.stringify(JSON.parse(w.fichiers.get(`${DOSSIER}/A.json`)!.texte))).not.toContain('secret')
  // Fin du réveil (vraie ligne result avec un récap) : ✓, et le récap n'apparaît nulle part.
  w.fichiers.set(`${ROUT}/runs/${run}`, {
    texte: `${debutRun('R9')}{"duration_api_ms":36114,"is_error":false,"type":"result","subtype":"success","result":"EN ATTENTE : HOCS\\n- Fait : récap secret\\nMessage envoyé à agent-chef : objet secret"}\n`,
    mtime: T0 + 1,
  })
  // Les réveils sont relus toutes les 5 s : la fin est vue à 5 s, avant le retrait.
  await w.horloge.advance(5_000)
  const f = await dessin($)
  expect(f).toContain('✓')
  for (const x of ['EN ATTENTE', 'récap secret', 'Message envoyé', 'objet secret', '▾', '●']) expect(f).not.toContain(x)
})

test('0.23 point 2 : une alerte = une ligne courte « Alerte AGENT », ambre, sans texte ni son', async ($, on) => {
  const w = monde(on)
  await demarrer($)
  await w.horloge.advance(61_000)
  w.fichiers.set(`${ROUT}/alertes.log`, { texte: ligneAlerte(new Date(T0 + 61_000)), mtime: T0 + 61_000 })
  await w.horloge.advance(6_000)
  const t = await dessin($)
  expect(t).toContain('>Alerte INTENDANT<')
  expect(t).toContain('! à voir')
  expect(t).not.toContain('TEST alerte watcher')
  expect(w.sons).toEqual([])
})

test('0.23 point 7 : à 500 px, chaque ligne garde titre + barre + temps sans débordement, et la bande du dessous reste entière', { plugins: [jauge('append')] }, async ($, on) => {
  const w = monde(on)
  w.ecrireAutre('B', 'Retirer l’unité en double (« vues ») sous les grands chiffres', T0 - 60_000, '02-content')
  await demarrer($)
  const t = await dessin($, 68)
  expect(t).toContain('"key":"p-B"')
  expect(t).toContain('Contexte 0 %')
  expect(t.indexOf('"key":"p-B"')).toBeLessThan(t.indexOf('Contexte 0 %'))
  for (const m of t.matchAll(/"width":(\d+)/g)) expect(Number(m[1])).toBeLessThanOrEqual(Math.round(68 * 7.4) - 76)
  expect(t).not.toContain('fil-compact')
})

test('0.23 point 8 : une tâche de fond (réveil claude -p) sonne le même son de fin ; une question sonne l’attente', async ($, on) => {
  const w = monde(on)
  await $.session.start({ cwd: 'C:/x', surface: 'desktop', isInteractive: false })
  await $.turn.start({ text: 'x', turnId: 't1' } as never)
  await w.horloge.advance(40_000)
  await $.turn.complete({ answer: 'ok', durationMs: 40_000, isAborted: false, turnId: 't1', reason: 'answer' } as never)
  expect(w.sons).toEqual(['fx/fin.mp3'])
  await $.tool.call({ tool: 'AskUserQuestion', questions: [] } as never)
  expect(w.sons).toEqual(['fx/fin.mp3', 'fx/attente.mp3'])
})

test('0.23.1 : sous-agents du Monteur Guess The Artifact = « MONTEUR GUESS THE ARTIFACT › », même après un relais (nouvel id CLI) ; ni « MONTEUR-GTA »', async ($, on) => {
  const w = monde018(on)
  // Épinglé sous l'ancien id (OLD) ; la conversation tourne maintenant sous NEW (relais), même id local.
  w.fichiers.set(`${ROUT}/sessions-epinglees.json`, {
    texte: JSON.stringify({ 'monteur-guess-the-artifact': { titre: 'Monteur Guess The Artifact', nom: 'Monteur Guess The Artifact', session: 'OLD-806ffeb7' }, 'montage-gta': { titre: '20 · CMO › Montage GTA', session: '26150fba' } }),
    mtime: T0,
  })
  w.fichiers.set(`${BUREAU}/local_806ffeb7-ebd1-485f-b337-ece32fcb18d6.json`, {
    texte: JSON.stringify({ sessionId: 'local_806ffeb7-ebd1-485f-b337-ece32fcb18d6', cliSessionId: 'NEW-806ffeb7', previousCliSessionIds: ['OLD-806ffeb7'], title: 'Monteur Guess The Artifact setup', isArchived: false, lastActivityAt: T0 - 1 }),
    mtime: T0,
  })
  w.ecrire('NEW-806ffeb7', {
    titre: '', total: 0, faits: 0, outil: 'Commande', debut: T0 - 60_000, maj: T0 - 1_000, nom: 'AIOS', tache: 'Monte',
    agents: { a1: { n: 1, desc: 'monteur-gta › preview A Frise découpée', modele: 'opus 5.5', debut: T0 - 30_000 }, a2: { n: 2, desc: 'chercheur styles', modele: 'haiku 5.5', debut: T0 - 20_000 } },
    tour: { debut: T0 - 60_000 },
  })
  await demarrer($)
  const t = await dessin($)
  expect(t).toContain('MONTEUR GUESS THE ARTIFACT › preview A Frise découpée')
  expect(t).toContain('MONTEUR GUESS THE ARTIFACT › chercheur styles')
  expect(t).toContain('Agents · MONTEUR GUESS THE ARTIFACT : 2 en cours')
  expect(t).not.toContain('MONTEUR-GTA')
  expect(t).not.toContain('monteur-gta')
  // Les autres agents gardent leur nom : « montage-gta » n'est pas touché.
  expect(t).not.toContain('MONTAGE-GTA')
})


test('0.23.3 : un réveil claude -p (aucun fil dans l’app) n’est pas éclairable, sans bouton ni Svg interactif', async ($, on) => {
  const w = monde018(on)
  w.ecrire('118f3083-65c6-404d-88b0-c95fc513c9b9', {
    titre: '', total: 0, faits: 0, outil: 'Commande', debut: T0 - 60_000, maj: T0 - 1_000, nom: 'AIOS', agent: 'dev-diffusion',
    agents: { a1: { n: 1, desc: 'dev-diffusion › HOCS contrôle', modele: 'opus 5.5', debut: T0 - 30_000 } }, tour: { debut: T0 - 60_000 },
  })
  await demarrer($)
  const sans = await dessin($)
  expect(sans).not.toContain('class=\\"t h\\"')
  expect(sans).not.toContain('"key":"o-')
  expect(sans).not.toContain('"isInteractive":true')
})

test('0.23.4 : aucun anneau de focus (contour bleu) sur « réduire », « + n autres », ✕ ni le titre ; le clic presse toujours', async ($, on) => {
  const w = monde(on)
  on('ui.focus', () => ({}))
  on('ui.focus', { plugin: '*' } as never, () => ({})) // socle de test : sans le hook de Fil, l'anneau serait accordé
  for (let i = 0; i < 8; i++) {
    const d = T0 - 60_000 - i * 1_000
    w.ecrire(`S${i}`, { titre: '', total: 0, faits: 0, outil: '', debut: d, maj: d + 30_000, agents: {}, nom: 'AIOS', tour: { debut: d, finA: T0 - 1_000 } })
  }
  await demarrer($)
  const u = await $.ui.mount({
    plugin: 'fil',
    component: 'AbovePrompt',
    surface: 'desktop',
    props: { hasSurvey: false, isWorking: false, maxRows: 20, bodyColumns: 120, scroll: { offset: 0, bodyRows: 20 }, view: {} },
  } as never)
  // Le moteur propose l'anneau pour chaque bouton de Fil : refusé (sans le hook de Fil, le socle de test l'accorderait).
  const vus: string[] = []
  for (const element of ['fil-plus', 'x-r-S0', 'o-r-S0']) {
    const r = await $.ui.focus({ component: 'AbovePrompt', requestId: 'AbovePrompt', plugin: 'fil', element, key: element, origin: { kind: 'person' } } as never).catch((x: Error) => ({ erreur: x.message }))
    vus.push(JSON.stringify(r))
  }
  // Le clic, lui, agit : « + 3 autres » devient « ▴ réduire ».
  await u.press({ key: 'fil-plus' })
  await u.unmount()
  expect(vus.every(v => v.includes('Fil : pas de contour de focus'))).toBe(true)
  // Les arrêts du moteur (sans élément) et les éléments d'un autre mod gardent leur anneau.
  const autre = await $.ui.focus({ component: 'AbovePrompt', requestId: 'AbovePrompt', plugin: 'jauge-plus', element: 'x', key: 'x', origin: { kind: 'person' } } as never)
  expect(JSON.stringify(autre)).toBe('{}')
})

test('0.23.6 : le dernier agent lancé est en haut', async ($, on) => {
  const w = monde018(on)
  w.ecrire('0cfddb42-35df-4eef-ac18-a77809a4f9d1', {
    titre: '', total: 0, faits: 0, outil: 'Lecture', debut: T0 - 60_000, maj: T0 - 1_000, nom: 'AIOS', tache: 'Corrige Diffusion',
    agents: Object.fromEntries([1, 2, 3].map(n => [`a${n}`, { n, desc: `tâche ${n}`, modele: 'sonnet 5.5', debut: T0 - 60_000 + n * 1_000 }])),
    tour: { debut: T0 - 60_000 },
  })
  await demarrer($)
  const t = await dessin($)
  const pos = (n: number) => t.indexOf(`"key":"ag-0cfddb42-35df-4eef-ac18-a77809a4f9d1-${n}"`)
  expect(pos(3)).toBeGreaterThan(-1)
  expect(pos(3)).toBeLessThan(pos(1))
})

test('0.23.7 : les noms ne sont plus cliquables (aucun bouton ni halo sur le titre) ; ✕ et « + n autres » restent', async ($, on) => {
  const w = monde018(on)
  w.ecrire('0cfddb42-35df-4eef-ac18-a77809a4f9d1', {
    titre: '', total: 0, faits: 0, outil: 'Lecture', debut: T0 - 60_000, maj: T0 - 1_000, nom: 'AIOS', tache: 'Corrige Diffusion',
    agents: { a1: { n: 1, desc: 'HOCS contrôle', modele: 'sonnet 5.5', debut: T0 - 30_000 } }, tour: { debut: T0 - 60_000 },
  })
  await demarrer($)
  const t = await dessin($)
  expect(t).not.toContain('"key":"o-')
  expect(t).not.toContain('class=\\"t h\\"')
  expect(t).not.toContain('"isInteractive":true')
  expect(t).toContain('"key":"x-r-0cfddb42-35df-4eef-ac18-a77809a4f9d1"')
})

test('0.23.8 : après une liste terminée, une réponse longue sans nouvelle liste sonne la fin', async ($, on) => {
  const w = monde(on)
  await $.session.start({ cwd: 'C:/x', surface: 'desktop', isInteractive: true })
  await $.turn.start({ text: 'x', turnId: 't1' } as never)
  await $.tool.call({ tool: 'mcp__ccd_turn__update_plan', items: [{ content: 'a', status: 'in_progress' }] } as never)
  await w.horloge.advance(5_000)
  await $.tool.call({ tool: 'mcp__ccd_turn__wrap_up', recap: 'fin' } as never)
  await $.turn.complete({ answer: 'ok', durationMs: 5_000, isAborted: false, turnId: 't1', reason: 'answer' } as never)
  const avant = w.sons.length
  await w.horloge.advance(120_000)
  await $.turn.start({ text: 'y', turnId: 't2' } as never)
  await w.horloge.advance(40_000)
  await $.turn.complete({ answer: 'ok', durationMs: 40_000, isAborted: false, turnId: 't2', reason: 'answer' } as never)
  expect(w.sons.slice(avant)).toEqual(['fx/fin.mp3'])
})

test('0.24.0 : une tâche finie depuis plus de 5 s quitte la bande seule ; les numéros des sous-agents ne touchent plus le point', async ($, on) => {
  const w = monde(on)
  w.ecrireAutre('V', 'Vieille', T0 - 3 * 3_600_000, 'AIOS', T0 - 6_000)
  w.ecrireAutre('R', 'Récente', T0 - 30 * 60_000, 'AIOS', T0 - 4_000)
  w.ecrire('A', { titre: '', total: 0, faits: 0, outil: '', debut: T0 - 60_000, maj: T0, nom: 'AIOS', agents: { a: { n: 40, desc: 'x', modele: 'sonnet 5.5', debut: T0 - 50_000 } }, tour: { debut: T0 - 60_000 } })
  await demarrer($)
  const l = await lignes($)
  expect(l).toContain('p-R')
  expect(l).not.toContain('p-V')
  const t = await dessin($)
  expect(t).toContain('x=\\"36\\" y=\\"14\\" font-size=\\"11\\" text-anchor=\\"end\\">40<')
})

test('0.24.0 : un sous-agent fini depuis plus de 5 s quitte la bande, celui qui tourne reste', async ($, on) => {
  const w = monde(on)
  w.ecrire('A', {
    titre: '', total: 0, faits: 0, outil: '', debut: T0 - 60_000, maj: T0, nom: 'AIOS', tour: { debut: T0 - 60_000 },
    agents: {
      f: { n: 1, desc: 'fini', modele: 'sonnet 5.5', debut: T0 - 50_000, finA: T0 - 6_000 },
      e: { n: 2, desc: 'en cours', modele: 'sonnet 5.5', debut: T0 - 40_000 },
    },
  })
  await demarrer($)
  const t = await dessin($)
  expect(t).toContain('en cours')
  expect(t).not.toContain('"key":"ag-A-1"')
  expect(t).toContain('"key":"ag-A-2"')
})
