import { existsSync } from "node:fs"
import path from "node:path"
import { loadTaskConfig } from "./config.mjs"
import { deriveKey } from "./crypto.mjs"
import { GitHub } from "./github.mjs"
import { Google } from "./google.mjs"
import { SecretStore } from "./store.mjs"
import { TaskSync } from "./tasksync.mjs"

const env = process.env

try {
  const cfg = loadTaskConfig(env)
  if (!cfg.googleClientId || !cfg.googleClientSecret || !env.GITHUB_TOKEN) {
    throw new Error("Задайте GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET и GITHUB_TOKEN")
  }
  if ((env.SESSION_SECRET ?? "").length < 32) {
    throw new Error("Для шифрования состояния нужен SESSION_SECRET длиной не меньше 32 символов")
  }
  const stateFile = path.resolve(env.DATA_DIR ?? "./data", "gtasks.enc")
  const hadState = existsSync(stateFile)
  const store = new SecretStore(stateFile, deriveKey(env.SESSION_SECRET, "gtasks"))
  const account = store.get("google")
  if (hadState && !account) {
    throw new Error("Не удалось загрузить подключение из gtasks.enc. Проверьте SESSION_SECRET и DATA_DIR")
  }
  if (!account?.refresh) {
    if (!env.GOOGLE_REFRESH_TOKEN) {
      throw new Error("Для первого запуска нужен GOOGLE_REFRESH_TOKEN или состояние gtasks.enc")
    }
    store.set("google", { owner: account?.owner ?? cfg.repo.split("/")[0], refresh: env.GOOGLE_REFRESH_TOKEN })
  }
  const sync = new TaskSync({
    cfg,
    github: new GitHub(cfg),
    google: new Google(cfg),
    tokens: { get: async () => env.GITHUB_TOKEN },
    store,
  })
  const stats = await sync.run("cli")
  console.log(JSON.stringify(stats))
} catch (error) {
  console.error(`Синхронизация задач: ${error.message}`)
  process.exitCode = 1
}
