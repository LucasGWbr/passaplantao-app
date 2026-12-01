const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const babel = require('@babel/core');

function loadServices(supabase, storage, globals = {}) {
  const cache = new Map();
  function load(file) {
    const absolute = path.resolve(file);
    if (cache.has(absolute)) return cache.get(absolute).exports;
    const module = { exports: {} };
    cache.set(absolute, module);
    const code = babel.transformSync(fs.readFileSync(absolute, 'utf8'), {
      filename: absolute, configFile: false, babelrc: false,
      plugins: [require.resolve('@babel/plugin-transform-modules-commonjs')],
    }).code;
    const customRequire = (name) => {
      if (name.endsWith('/lib/supabase')) return { supabase };
      if (name === '@react-native-async-storage/async-storage') return storage;
      return load(path.resolve(path.dirname(absolute), `${name}.js`));
    };
    vm.runInNewContext(code, { module, exports: module.exports, require: customRequire, console, setTimeout, clearTimeout, AbortController, ...globals });
    return module.exports;
  }
  return { load, api: () => load('src/services/api.js') };
}

module.exports = { loadServices };
