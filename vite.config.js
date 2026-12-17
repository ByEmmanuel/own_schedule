import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import leoBridge from './leo-bridge.js'

// https://vite.dev/config/
export default defineConfig(({ command, isPreview }) => ({
  // En GitHub Pages la web vive en /own_schedule/ (se puede cambiar con BASE_PATH)
  base: command === 'build' || isPreview ? (process.env.BASE_PATH ?? '/own_schedule/') : '/',
  plugins: [react(), leoBridge()],
  server: {
    host: '127.0.0.1',
    // la oferta descargada no debe recargar toda la página mientras la usas
    watch: { ignored: ['**/public/oferta/**'] },
  },
}))
