const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const { transformSync } = require('@babel/core');

// Exercise event timing and coordinate offsets; native layout still requires a device.
function montar(props = {}) {
  const listeners = new Map();
  const frames = new Map();
  const cleanups = [];
  const chamadas = [];
  let visible = false;
  let frameId = 0;
  const flatten = (value) => Array.isArray(value)
    ? Object.assign({}, ...value.map(flatten)) : value;
  const codigo = fs.readFileSync('src/components/FormScrollView.js', 'utf8')
    .replace(/^import .*$/gm, '').replace('export default ', '');
  const { code } = transformSync(codigo, {
    configFile: false, babelrc: false, plugins: ['@babel/plugin-transform-react-jsx'],
  });
  const Form = vm.runInNewContext(`${code}\nFormScrollView;`, {
    React: { createElement: (tipo, props, ...filhos) => ({ tipo, props, filhos }) },
    KeyboardAvoidingView: 'KeyboardAvoidingView', ScrollView: 'ScrollView', SafeAreaView: 'SafeAreaView',
    StyleSheet: { create: (x) => x, flatten },
    useHeaderHeight: () => 88,
    useSafeAreaInsets: () => ({ top: 44, bottom: 34 }),
    useRef: (current) => ({ current }),
    useCallback: (fn) => fn,
    useEffect: (fn) => cleanups.push(fn()),
    Keyboard: {
      isVisible: () => visible,
      addListener: (name, fn) => {
        listeners.set(name, fn);
        return { remove: () => listeners.delete(name) };
      },
    },
    requestAnimationFrame: (fn) => { frames.set(++frameId, fn); return frameId; },
    cancelAnimationFrame: (id) => frames.delete(id),
  });
  const arvore = Form(props);
  const scroll = arvore.filhos[0].filhos[0];
  scroll.props.ref.current = { scrollResponderScrollNativeHandleToKeyboard: (...args) => chamadas.push(args) };
  const flush = () => { const pending = [...frames.values()]; frames.clear(); pending.forEach((fn) => fn()); };
  return {
    arvore, scroll, chamadas, frames, listeners, flatten, flush,
    focus: (target) => scroll.props.onFocus({ nativeEvent: { target } }),
    show: () => { visible = true; listeners.get('keyboardDidShow')(); },
    hide: () => { visible = false; },
    cleanup: () => cleanups.forEach((fn) => fn()),
  };
}

test('aguarda a abertura do teclado e considera o cabeçalho e a margem inferior', () => {
  const tela = montar({ contentContainerStyle: { padding: 16 } });
  assert.equal(tela.arvore.props.behavior, 'padding');
  assert.equal(tela.arvore.props.keyboardVerticalOffset, 88);
  assert.equal(tela.flatten(tela.scroll.props.contentContainerStyle).paddingBottom, 50);
  tela.focus(7);
  tela.flush();
  assert.equal(tela.chamadas.length, 0);
  tela.show();
  tela.scroll.props.onLayout();
  tela.flush();
  assert.deepEqual(tela.chamadas, [[7, 104, true]]);
});

test('modal usa a origem da janela e mantém botões acionáveis sem duplicar o ajuste do teclado', () => {
  const tela = montar({ modal: true, edges: ['top', 'left', 'right'] });
  assert.equal(tela.arvore.props.keyboardVerticalOffset, 0);
  assert.equal(tela.scroll.props.automaticallyAdjustKeyboardInsets, false);
  assert.equal(tela.scroll.props.keyboardShouldPersistTaps, 'handled');
  tela.focus(9);
  tela.show();
  tela.flush();
  assert.deepEqual(tela.chamadas, [[9, 60, true]]);
});

test('troca de campo, perda de foco e desmontagem descartam rolagens pendentes', () => {
  const tela = montar();
  tela.show();
  tela.focus(1);
  tela.focus(2);
  tela.flush();
  assert.deepEqual(tela.chamadas, [[2, 104, true]]);
  tela.focus(3);
  tela.scroll.props.onBlur();
  tela.flush();
  assert.equal(tela.chamadas.length, 1);
  tela.focus(4);
  tela.hide();
  tela.flush();
  assert.equal(tela.chamadas.length, 1);
  tela.focus(5);
  tela.cleanup();
  assert.equal(tela.frames.size, 0);
  assert.equal(tela.listeners.size, 0);
});
