import { build } from 'esbuild'
await build({
  entryPoints: ['ui/entry.jsx'],
  bundle: true,
  minify: true,
  define: { 'process.env.NODE_ENV': '"production"' },
  outfile: 'public/app.js',
})
