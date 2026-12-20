import { existsSync } from 'node:fs'
import { loadEnvFile } from 'node:process'
import { tanstackStart } from '@tanstack/react-start/plugin/vite'
import { defineConfig } from 'vite'
import viteReact from '@vitejs/plugin-react'
import { nitro } from 'nitro/vite'

// Local development reads DATABASE_URL from .env.local or .env (Node's built-in loader;
// real environment variables always win). Hosting providers inject it directly.
function loadLocalEnv() {
  for (const file of ['.env.local', '.env']) {
    if (!existsSync(file)) continue
    try {
      loadEnvFile(file)
    } catch {
      // Ignore a malformed local file; the app still runs without a database.
    }
  }
}

export default defineConfig(() => {
  loadLocalEnv()
  return {
    server: {
      port: 3000,
      host: true,
    },
    resolve: {
      tsconfigPaths: true,
    },
    plugins: [
      tanstackStart({
        srcDirectory: 'src',
        router: {
          routesDirectory: 'routes',
        },
      }),
      viteReact(),
      nitro(),
    ],
  }
})
