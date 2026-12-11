const esbuild = require('esbuild');
const path = require('path');
const fs = require('fs');
const http = require('http');
const root = path.resolve('.');
const out = path.join(root, 'work/visual-aprovado/web');
(async () => {
  fs.mkdirSync(out, { recursive: true });
  const bundle = await esbuild.context({
    entryPoints: ['tests/visual/entrada.jsx'],
    outfile: path.join(out, 'app.js'),
    bundle: true,
    platform: 'browser',
    resolveExtensions: ['.web.js', '.web.jsx', '.web.ts', '.web.tsx', '.js', '.jsx', '.ts', '.tsx', '.json'],
    mainFields: ['browser', 'module', 'main'],
    loader: { '.js': 'jsx', '.ttf': 'file' },
    define: { 'process.env.NODE_ENV': '"development"', __DEV__: 'true' },
    alias: {
      'react-native': 'react-native-web',
      'react-native-svg': path.join(root, 'node_modules/react-native-svg/src/ReactNativeSVG.web.ts'),
      '@react-native/assets-registry/registry': path.join(
        root,
        'node_modules/react-native-web/asset-registry.js',
      ),
    },
    plugins: [
      {
        name: 'servicos-isolados',
        setup(build) {
          // Metro provides the platform shim for this unused native sound module.
          build.onResolve({ filter: /NativeSvgSoundModule/ }, () => ({
            path: 'svg-sound',
            namespace: 'web-qa',
          }));
          build.onLoad({ filter: /.*/, namespace: 'web-qa' }, () => ({ contents: 'export default null;' }));
          build.onResolve({ filter: /(?:services\/(?:api|relatorios)|context\/AuthContext|lib\/supabase)$/ }, () => ({
            path: path.join(root, 'tests/visual/dados.js'),
          }));
          build.onResolve({ filter: /^@react-navigation\/(native|elements)$/ }, () => ({
            path: path.join(root, 'tests/visual/navegacao.js'),
          }));
        },
      },
    ],
  });
  await bundle.rebuild();
  await bundle.watch();
  const fonts = path.join(root, 'node_modules/@expo-google-fonts/inter');
  const css = [400, 500, 600, 700]
    .map((w, i) => {
      const nome = ['Regular', 'Medium', 'SemiBold', 'Bold'][i];
      return `@font-face{font-family:Inter_${w}${nome};src:url(/fontes/Inter_${w}${nome}.ttf)} `;
    })
    .join('');
  const html = `<!doctype html><html><head><meta name="viewport" content="width=device-width, initial-scale=1"><style>${css}html,body,#root{margin:0;height:100%;width:100%}body{overflow:hidden}#root{display:flex}*{box-sizing:border-box}</style></head><body><div id="root"></div><script src="/app.js"></script></body></html>`;
  http
    .createServer((req, res) => {
      const pathname = new URL(req.url, 'http://localhost').pathname;
      const arquivo = pathname.startsWith('/fontes/')
        ? path.join(fonts, pathname.slice(8))
        : path.join(out, pathname.slice(1));
      if (pathname === '/') {
        res.setHeader('content-type', 'text/html');
        res.end(html);
        return;
      }
      if (!fs.existsSync(arquivo) || !fs.statSync(arquivo).isFile()) {
        res.statusCode = 404;
        res.end('Não encontrado');
        return;
      }
      res.setHeader('content-type', pathname.endsWith('.js') ? 'application/javascript' : 'font/ttf');
      res.end(fs.readFileSync(arquivo));
    })
    .listen(Number(process.env.PP_VISUAL_PORT ?? 4175), '127.0.0.1', () => console.log('QA isolado pronto'));
})();
