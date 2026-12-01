const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const babel = require('@babel/core');

// Executa componentes e handlers reais. Simula somente hooks e superfícies nativas;
// não valida layout, gestos ou o ciclo de renderização interno do React Native.
function screen(file, props, api) {
  const slots = [];
  const effects = [];
  const appStateListeners = new Set();
  const alerts = [];
  const timers = new Map();
  let cursor = 0, dirty = true, tree;
  const same = (a, b) => a && b && a.length === b.length && a.every((value, index) => Object.is(value, b[index]));
  const react = {
    createElement: (type, attributes, ...children) => ({ type, props: { ...attributes, children } }),
    Fragment: 'Fragment',
    useState(initial) {
      const index = cursor++;
      if (!(index in slots)) slots[index] = typeof initial === 'function' ? initial() : initial;
      return [slots[index], (next) => {
        const value = typeof next === 'function' ? next(slots[index]) : next;
        if (!Object.is(value, slots[index])) { slots[index] = value; dirty = true; }
      }];
    },
    useRef(initial) {
      const index = cursor++;
      if (!(index in slots)) slots[index] = { current: initial };
      return slots[index];
    },
    useMemo(factory, deps) {
      const index = cursor++;
      if (!slots[index] || !same(slots[index].deps, deps)) slots[index] = { deps, value: factory() };
      return slots[index].value;
    },
    useCallback(callback, deps) { return react.useMemo(() => callback, deps); },
    useEffect(callback, deps) {
      const index = cursor++;
      if (!slots[index] || !same(slots[index].deps, deps)) {
        slots[index]?.cleanup?.();
        slots[index] = { deps };
        effects.push(() => { slots[index].cleanup = callback(); });
      }
    },
  };
  const native = new Proxy({
    StyleSheet: { create: (styles) => styles },
    Platform: { OS: 'ios' }, UIManager: {},
    LayoutAnimation: { configureNext() {}, Presets: { easeInEaseOut: {} } },
    Alert: { alert: (...args) => alerts.push(args) },
    AppState: { addEventListener: (_name, callback) => {
      appStateListeners.add(callback);
      return { remove: () => appStateListeners.delete(callback) };
    } },
  }, { get: (target, name) => name in target ? target[name] : name });
  const cache = new Map();
  function load(filename) {
    const absolute = path.resolve(filename);
    if (cache.has(absolute)) return cache.get(absolute).exports;
    const module = { exports: {} };
    cache.set(absolute, module);
    const code = babel.transformSync(fs.readFileSync(absolute, 'utf8'), {
      filename: absolute, configFile: false, babelrc: false,
      plugins: [require.resolve('@babel/plugin-transform-react-jsx'), require.resolve('@babel/plugin-transform-modules-commonjs')],
    }).code;
    const customRequire = (name) => {
      if (name === 'react') return { __esModule: true, default: react, ...react };
      if (name === 'react-native') return native;
      if (name === '@react-navigation/native') return { useFocusEffect: (callback) => react.useEffect(callback, [callback]) };
      if (name === 'react-native-safe-area-context') return { useSafeAreaInsets: () => ({ top: 0, bottom: 0 }) };
      if (name.endsWith('/services/api')) return api;
      const resolved = path.resolve(path.dirname(absolute), name);
      return load(path.extname(resolved) ? resolved : `${resolved}.js`);
    };
    vm.runInNewContext(code, {
      module, exports: module.exports, require: customRequire, console,
      setTimeout: (callback) => { const key = Symbol('timer'); timers.set(key, callback); return key; },
      clearTimeout: (key) => timers.delete(key),
    });
    return module.exports;
  }
  const Component = load(file).default;
  const render = () => {
    if (!dirty) return;
    dirty = false;
    cursor = 0;
    tree = Component(props);
    while (effects.length) effects.shift()();
  };
  const expand = (node) => {
    if (node == null || typeof node === 'boolean') return [];
    if (Array.isArray(node)) return node.flatMap(expand);
    if (typeof node !== 'object') return [node];
    if (typeof node.type === 'function') return expand(node.type(node.props));
    let children = node.props.children;
    if (node.type === 'FlatList') {
      const p = node.props;
      children = [
        typeof p.ListHeaderComponent === 'function' ? p.ListHeaderComponent() : p.ListHeaderComponent,
        p.data.length ? p.data.map((item) => p.renderItem({ item })) : p.ListEmptyComponent,
      ];
    }
    return [{ ...node, children: expand(children) }];
  };
  const nodes = () => {
    render();
    const visit = (node) => typeof node === 'object' ? [node, ...node.children.flatMap(visit)] : [];
    return expand(tree).flatMap(visit);
  };
  const nodeText = (node) => typeof node === 'object' ? node.children.map(nodeText).join(' ') : String(node);
  const flush = async () => {
    for (let round = 0; round < 8; round++) {
      render();
      await new Promise(setImmediate);
      if (!dirty) return;
    }
    throw new Error('Screen did not settle in eight render cycles');
  };
  render();
  return {
    flush, render, nodes, alerts,
    text: () => nodes().filter((node) => node.type === 'Text').map(nodeText).join('\n'),
    button(label) {
      const found = nodes().find((node) => ['TouchableOpacity', 'Pressable'].includes(node.type) && nodeText(node).includes(label));
      if (!found) throw new Error(`Button not found: ${label}`);
      return found;
    },
    active: () => { for (const listener of appStateListeners) listener('active'); },
    unmount: () => { for (const slot of slots) slot?.cleanup?.(); },
  };
}

const deferred = () => {
  let resolve, reject;
  const promise = new Promise((yes, no) => { resolve = yes; reject = no; });
  return { promise, resolve, reject };
};

module.exports = { screen, deferred };
