import { createServer } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import path from 'node:path';
const server = await createServer({ configFile: false, root: 'src/renderer', plugins: [react(), tailwindcss()], resolve: { alias: { '@': path.resolve('src/renderer'), '@shared': path.resolve('src/shared') } }, server: { host: '127.0.0.1', port: 4327, strictPort: true } });
await server.listen();
server.printUrls();
