import test from 'node:test'
import assert from 'node:assert/strict'
import {
  ANGLE_KEYS, DEFAULT_POSE, HANDLES, POSES, POSE_IDS, RIG, clampPose, computeJoints, handlePositions, lerpPose, mirrorPose, poseBounds, solveHandle, wrapAngle,
} from '../../src/pizarras/board2d/puppet.js'

const near = (a, b, eps = 1e-9) => Math.abs(a - b) < eps
const HANDLE_KEY = { torso: 'torso', head: 'head', elbowL: 'uaL', wristL: 'faL', elbowR: 'uaR', wristR: 'faR', kneeL: 'thL', ankleL: 'shL', toeL: 'ftL', kneeR: 'thR', ankleR: 'shR', toeR: 'ftR' }

test('de pie: el muñeco mide ~1,75 m, es simetrico y los pies estan bajo la cadera', () => {
  const j = computeJoints(DEFAULT_POSE)
  const height = j.L.toe.y - (j.headCenter.y - RIG.headR)
  assert.ok(height > 1.6 && height < 2.0, `altura ${height}`)
  assert.ok(near(j.L.shoulder.x, -j.R.shoulder.x) && near(j.L.knee.x, -j.R.knee.x) && near(j.L.elbow.x, -j.R.elbow.x))
  assert.ok(j.headCenter.y < j.neckBase.y && j.neckBase.y < j.hip.y) // arriba = y menor
  assert.ok(j.L.ankle.y > j.hip.y + 0.7)
})

test('el angulo positivo abre el miembro hacia fuera en AMBOS lados', () => {
  const j = computeJoints({ ...DEFAULT_POSE, uaL: Math.PI / 2, uaR: Math.PI / 2 })
  assert.ok(j.L.elbow.x < j.L.shoulder.x - 0.25) // el izquierdo va hacia -x
  assert.ok(j.R.elbow.x > j.R.shoulder.x + 0.25) // el derecho hacia +x
  assert.ok(near(j.L.elbow.y, j.L.shoulder.y, 1e-6)) // brazo en cruz: horizontal
})

test('brazo en alto (170 grados) apunta hacia arriba', () => {
  const j = computeJoints({ ...DEFAULT_POSE, uaR: (170 * Math.PI) / 180, faR: 0 })
  assert.ok(j.R.wrist.y < j.neckBase.y)
})

test('el tronco inclinado arrastra cabeza, brazos y piernas con el', () => {
  const upright = computeJoints(DEFAULT_POSE)
  const tilted = computeJoints({ ...DEFAULT_POSE, torso: Math.PI / 2 }) // tumbado hacia +x
  assert.ok(tilted.neckBase.x > 0.45 && Math.abs(tilted.neckBase.y) < 1e-9)
  assert.ok(tilted.headCenter.x > tilted.neckBase.x) // la cabeza sigue al tronco
  assert.ok(tilted.L.ankle.x < -0.5) // las piernas quedan atras (hacia -x)
  assert.ok(upright.neckBase.y < -0.4)
})

test('arrastrar una manija a su propia posicion devuelve el mismo angulo (ida y vuelta) en todas las manijas', () => {
  const pose = { torso: 0.3, head: -0.2, uaL: 0.9, faL: 1.2, uaR: 1.7, faR: 0.4, thL: 0.5, shL: -0.8, ftL: 0.6, thR: 0.2, shR: -0.3, ftR: 0.9 }
  const pos = handlePositions(pose)
  for (const h of HANDLES) {
    const solved = solveHandle(pose, h.id, pos[h.id])
    const key = HANDLE_KEY[h.id]
    assert.ok(near(wrapAngle(solved[key] - pose[key]), 0, 1e-9), `${h.id}: ${solved[key]} vs ${pose[key]}`)
    // y ningun otro angulo cambia
    for (const k of ANGLE_KEYS) if (k !== key) assert.ok(near(solved[k], pose[k]), `${h.id} cambio ${k}`)
  }
})

test('arrastrar la muneca del brazo derecho hacia arriba levanta ese antebrazo y no mueve el codo', () => {
  const pose = { ...DEFAULT_POSE }
  const before = computeJoints(pose)
  const target = { x: before.R.elbow.x + 0.05, y: before.R.elbow.y - 0.25 } // justo encima del codo
  const next = solveHandle(pose, 'wristR', target)
  const after = computeJoints(next)
  assert.ok(near(after.R.elbow.x, before.R.elbow.x) && near(after.R.elbow.y, before.R.elbow.y))
  assert.ok(after.R.wrist.y < after.R.elbow.y) // el antebrazo apunta hacia arriba
})

test('arrastrar el tronco hacia un lado lo inclina; la cabeza conserva su orientacion relativa', () => {
  const next = solveHandle(DEFAULT_POSE, 'torso', { x: 0.5, y: -0.3 })
  assert.ok(next.torso > 0.8 && next.torso < 1.2) // ~59 grados hacia +x
  assert.equal(next.head, DEFAULT_POSE.head)
})

test('espejo: invertir dos veces devuelve la pose original y una vez intercambia lados', () => {
  const p = { ...DEFAULT_POSE, torso: 0.4, uaL: 1.1, thR: 0.7 }
  const m = mirrorPose(p)
  assert.equal(m.uaR, p.uaL)
  assert.equal(m.thL, p.thR)
  assert.equal(m.torso, -0.4)
  assert.deepEqual(mirrorPose(m), { ...DEFAULT_POSE, ...p })
})

test('los limites impiden doblar rodillas y codos al reves y no tocan poses validas', () => {
  const bad = clampPose({ ...DEFAULT_POSE, shR: 1.5, faL: -1.5 })
  assert.ok(bad.shR <= 0.1 && bad.faL >= -0.1)
  for (const id of POSE_IDS) {
    const c = clampPose({ ...DEFAULT_POSE, ...POSES[id].pose })
    for (const k of ANGLE_KEYS) {
      if (k === 'torso') continue
      assert.ok(near(c[k], { ...DEFAULT_POSE, ...POSES[id].pose }[k], 1e-9), `${id}.${k} se sale de los limites`)
    }
  }
})

test('las poses de partida del portero tienen sentido: abierto = brazos en alto/cruz; estirada = tumbado y con brazos por delante', () => {
  const abierto = computeJoints({ ...DEFAULT_POSE, ...POSES.gk_abierto.pose })
  assert.ok(abierto.R.elbow.x > abierto.R.shoulder.x + 0.25 && abierto.L.elbow.x < abierto.L.shoulder.x - 0.25)
  const dive = computeJoints({ ...DEFAULT_POSE, ...POSES.gk_estirada_baja.pose })
  assert.ok(dive.neckBase.x > 0.4 && dive.R.hand.x > dive.neckBase.x) // se lanza hacia +x con las manos mas alla del cuello
  assert.ok(dive.L.ankle.x < 0 && dive.R.ankle.x < 0) // las piernas quedan atras
  assert.ok(POSE_IDS.filter((id) => POSES[id].kind === 'gk').length >= 6)
})

test('lerpPose interpola ida y vuelta y poseBounds contiene al muñeco', () => {
  const a = { ...DEFAULT_POSE }
  const b = { ...DEFAULT_POSE, ...POSES.gk_estirada_baja.pose }
  assert.deepEqual(lerpPose(a, b, 0), lerpPose(a, a, 0))
  assert.ok(near(lerpPose(a, b, 1).torso, b.torso) && near(lerpPose(a, b, 0.5).torso, b.torso / 2))
  const bb = poseBounds(b)
  assert.ok(bb.maxX > bb.minX && bb.maxY > bb.minY)
})
