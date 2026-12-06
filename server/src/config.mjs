// Настройки kb-api берутся из переменных окружения (файл /etc/kb-api.env на сервере).

export function loadTaskConfig(env = process.env) {
  const cfg = {
    repo: env.REPO ?? "VLmb/knowledge",
    branch: env.BRANCH ?? "main",
    githubApi: (env.GITHUB_API ?? "https://api.github.com").replace(/\/+$/, ""),
    googleClientId: env.GOOGLE_CLIENT_ID ?? "",
    googleClientSecret: env.GOOGLE_CLIENT_SECRET ?? "",
    googleAuthUrl: env.GOOGLE_AUTH_URL ?? "https://accounts.google.com/o/oauth2/v2/auth",
    googleTokenUrl: env.GOOGLE_TOKEN_URL ?? "https://oauth2.googleapis.com/token",
    googleApi: (env.GOOGLE_API ?? "https://tasks.googleapis.com").replace(/\/+$/, ""),
    inboxPath: env.INBOX_PATH ?? "Inbox.md",
    gtasksFolder: (env.GTASKS_FOLDER ?? "Задачи").replace(/^\/+|\/+$/g, ""),
    gtasksTag: env.GTASKS_TAG ?? "#задача",
    gtasksDefaultList: env.GTASKS_DEFAULT_LIST ?? "",
    gtasksIntervalMin: Math.max(1, Number(env.GTASKS_INTERVAL_MIN ?? 5)),
    gtasksTimeZone: env.GTASKS_TIME_ZONE ?? "Europe/Moscow",
  }
  if (!/^[\w.-]+\/[\w.-]+$/.test(cfg.repo)) throw new Error("REPO должен быть вида owner/name")
  return cfg
}

export function loadConfig(env = process.env) {
  const need = (key) => {
    const v = env[key]
    if (!v) throw new Error(`Не задана переменная окружения ${key}`)
    return v
  }
  const cfg = {
    ...loadTaskConfig(env),
    host: env.HOST ?? "127.0.0.1",
    port: Number(env.PORT ?? 8787),
    clientId: need("GITHUB_CLIENT_ID"),
    clientSecret: need("GITHUB_CLIENT_SECRET"),
    siteOrigin: need("SITE_ORIGIN").replace(/\/+$/, ""),
    allowedUsers: (env.ALLOWED_USERS ?? "")
      .split(",")
      .map((s) => s.trim().toLowerCase())
      .filter(Boolean),
    sessionSecret: need("SESSION_SECRET"),
    dataDir: env.DATA_DIR ?? "./data",
    githubWeb: (env.GITHUB_WEB ?? "https://github.com").replace(/\/+$/, ""),
    secureCookies: (env.COOKIE_SECURE ?? "true") !== "false",
    sessionTtlMs: Number(env.SESSION_TTL_DAYS ?? 365) * 24 * 3600 * 1000,
    maxUploadBytes: Number(env.MAX_UPLOAD_MB ?? 10) * 1024 * 1024,
    trustProxy: (env.TRUST_PROXY ?? "true") !== "false",
  }
  if (cfg.sessionSecret.length < 32) {
    throw new Error("SESSION_SECRET должен быть не короче 32 символов (openssl rand -hex 32)")
  }
  if (cfg.allowedUsers.length === 0) {
    throw new Error("ALLOWED_USERS пуст: укажите логины GitHub, которым можно редактировать")
  }
  return cfg
}
