// Run with: node scan-dependencies.mjs CURRENT_REPO BASE_ARCHIVE
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
const [current, base] = process.argv.slice(2);
const { parseSync } = createRequire(path.join(current, 'frontend/package.json'))('rolldown/utils');
function scan(root) {
  const refs = new Map();
  for (const directory of ['frontend/src', 'frontend/benchmark']) {
    for (const name of fs.readdirSync(path.join(root, directory), { recursive: true })) {
      if (!/\.(?:tsx?|m?js)$/.test(name)) continue;
      const file = directory + '/' + name, targets = [];
      const ast = parseSync(file, fs.readFileSync(path.join(root, file), 'utf8'));
      if (ast.errors.length) throw Error(file + JSON.stringify(ast.errors));
      function visit(node) {
        if (!node || typeof node !== 'object') return;
        let value;
        if (['ExportNamedDeclaration', 'ExportAllDeclaration', 'ImportDeclaration', 'ImportExpression'].includes(node.type)) value = node.source;
        if (node.type === 'TSImportType') value = node.source ?? node.argument?.literal;
        if ((node.type === 'NewExpression' && node.callee.name === 'URL') || (node.type === 'CallExpression' && node.callee.name === 'require')) value = node.arguments[0];
        if (typeof value?.value === 'string' && value.value.startsWith('.')) targets.push(path.normalize(path.join(path.dirname(file), value.value.split('?')[0])));
        for (const child of Object.values(node)) visit(child);
      }
      visit(ast.program); refs.set(file, targets);
    }
  }
  const graph = new Map([...refs.keys()].map(file => [file, new Set()]));
  const unresolved = new Set();
  for (const [file, targets] of refs) for (const target of targets) {
    const candidates = ['', '.ts', '.tsx', '.js', '.mjs', '/index.ts', '/index.tsx'].map(ext => target + ext);
    if (target.endsWith('.js')) candidates.push(target.slice(0, -3) + '.ts', target.slice(0, -3) + '.tsx');
    const destination = candidates.find(candidate => graph.has(candidate));
    if (destination) graph.get(file).add(destination);
    else if (!fs.existsSync(path.join(root, target))) unresolved.add(target);
  }
  const visiting = new Set(), visited = new Set();
  function visit(file) {
    if (visiting.has(file)) throw Error('Dependency cycle: ' + [...visiting, file].join(' -> '));
    if (visited.has(file)) return;
    visiting.add(file); for (const target of graph.get(file)) visit(target);
    visiting.delete(file); visited.add(file);
  }
  for (const file of graph.keys()) visit(file);
  const edges = [...graph].flatMap(([file, targets]) => [...targets].map(target => file + ' -> ' + target));
  const reverse = edges.filter(edge => edge.startsWith('frontend/src/') && edge.includes(' -> frontend/benchmark/'));
  if (reverse.length || unresolved.size) throw Error(JSON.stringify({ reverse, unresolved: [...unresolved] }));
  return { files: graph.size, edges, sorted: visited.size, reverse, unresolved: [...unresolved] };
}
const before = scan(base), after = scan(current);
const added = after.edges.filter(edge => !before.edges.includes(edge)), removed = before.edges.filter(edge => !after.edges.includes(edge));
console.log(JSON.stringify({ before: { ...before, edges: before.edges.length }, after: { ...after, edges: after.edges.length }, added, removed }, null, 2));
