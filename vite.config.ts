import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

export default defineConfig({
  plugins: [react(), tailwindcss()],
  clearScreen: false,
  server: { host: 'localhost', port: 1420, strictPort: true },
  build: {
    target: ['chrome111', 'safari16.4'],
    rolldownOptions: {
      output: {
        codeSplitting: {
          groups: [
            { name: 'react', test: /node_modules[\\/](?:react|react-dom|scheduler)[\\/]/ },
            { name: 'vim', test: /node_modules[\\/]@replit[\\/]/ },
            { name: 'editor', test: /node_modules[\\/](?:@codemirror[\\/](?:state|view|commands|language|search)|@lezer[\\/](?:common|highlight|lr))[\\/]/ },
          ],
        },
      },
    },
  },
})
