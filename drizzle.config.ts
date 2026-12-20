import { existsSync } from 'node:fs'
import { loadEnvFile } from 'node:process'
import { defineConfig } from 'drizzle-kit'

// drizzle-kit reads DATABASE_URL from the shell; also accept .env.local / .env.
for (const file of ['.env.local', '.env']) {
  if (existsSync(file)) {
    try {
      loadEnvFile(file)
    } catch {
      // Ignore a malformed local file.
    }
  }
}

export default defineConfig({
  dialect: 'postgresql',
  schema: './src/lib/db/schema.ts',
  out: './drizzle',
  dbCredentials: {
    url: process.env.DATABASE_URL ?? 'postgres://localhost:5432/flowcare_placeholder',
  },
  strict: true,
  verbose: true,
})
