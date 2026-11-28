import {fileURLToPath} from 'node:url';
import {defineConfig} from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/postcss';
const path=(relative:string)=>fileURLToPath(new URL(relative,import.meta.url));
export default defineConfig(({command})=>({
 base:command==='build'?'/atlas/':'/',
 root:path('./web'),
 publicDir:path('./public'),
 plugins:[react()],
 resolve:{dedupe:['react','react-dom','three'],alias:{'@':path('./')}},
 css:{postcss:{plugins:[tailwindcss()]}},
 server:{watch:{usePolling:true}},
 build:{rollupOptions:{input:{atlas:path('./web/index.html'),acl:path('./web/acl.html')}},outDir:path('./dist'),emptyOutDir:true},
}));
