const test = require('node:test');
const assert = require('node:assert/strict');
const G = require('../src/core/graph.js');

const mk = (id, dependsOn, f) => Object.assign({ id, title: id.toUpperCase(), status: 'todo', dependsOn: dependsOn || [], blockers: [], estimateMin: 10, spentMin: 0 }, f);

test('detección de ciclos al crear una dependencia', () => {
  const tasks = [mk('a', ['b']), mk('b', ['c']), mk('c'), mk('d')];
  assert.deepEqual(G.wouldCreateCycle(tasks, 'c', 'a'), ['c', 'a', 'b', 'c']);
  assert.deepEqual(G.wouldCreateCycle(tasks, 'a', 'a'), ['a', 'a']);
  assert.equal(G.wouldCreateCycle(tasks, 'd', 'a'), null);
  assert.equal(G.wouldCreateCycle(tasks, 'a', 'c'), null, 'arista redundante, sin ciclo');
});

test('orden topológico y ciclos existentes', () => {
  const { order, cyclic } = G.topoSort([mk('a', ['b']), mk('b', ['c']), mk('c')]);
  assert.deepEqual(order, ['c', 'b', 'a']);
  assert.deepEqual(cyclic, []);
  assert.deepEqual(G.cyclicIds([mk('x', ['y']), mk('y', ['x']), mk('z')]).sort(), ['x', 'y']);
});

test('bloqueo: dependencia pendiente o bloqueo externo; completar el prerequisito desbloquea', () => {
  const pre = mk('pre'), dep = mk('dep', ['pre']);
  const tasks = [pre, dep];
  assert.equal(G.isBlocked(dep, tasks), true);
  assert.deepEqual(G.blockReasons(dep, tasks), ['Depende de: PRE']);
  pre.status = 'done';
  assert.equal(G.isBlocked(dep, tasks), false);
  dep.blockers.push({ id: 'blk_1', text: 'Esperando a Ana', resolved: false });
  assert.equal(G.isBlocked(dep, tasks), true);
  dep.blockers[0].resolved = true;
  assert.equal(G.isBlocked(dep, tasks), false);
  assert.equal(G.isBlocked(mk('x', ['borrada']), tasks), false, 'dependencias inexistentes se ignoran');
});

test('ruta crítica = cadena más larga de estimaciones pendientes', () => {
  const tasks = [mk('a', [], { estimateMin: 30 }), mk('b', ['a'], { estimateMin: 60 }), mk('c', ['a'], { estimateMin: 10 }),
    mk('d', ['b', 'c'], { estimateMin: 20 }), mk('e', [], { estimateMin: 100 }), mk('f', ['e'], { status: 'done', estimateMin: 500 })];
  const cp = G.criticalPath(tasks);
  assert.deepEqual(cp.ids, ['a', 'b', 'd']);
  assert.equal(cp.minutes, 110);
  assert.deepEqual(cp.edges, [['a', 'b'], ['b', 'd']]);
});
