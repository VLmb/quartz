import assert from "node:assert/strict"
import { createHash } from "node:crypto"
import test from "node:test"
import { sortTaskBlocks, taskLines, toGoogleDue } from "../src/tasks-md.mjs"
import { TaskSync } from "../src/tasksync.mjs"

const today = "2026-12-06"
const lists = [
  { id: "work", title: "Work" },
  { id: "today", title: "Today" },
]
const date = (day) => toGoogleDue(`2026-12-${day}`)
const task = (id, title, due, status = "needsAction") => ({ id, title, due, status })
const titles = (text) => taskLines(text).map(({ text }) => text)

test("sorting keeps headings, code and subtasks in their original sections", () => {
  const markdown = [
    "---", "tags: [tasks]", "---", "## Work",
    "- [x] Finished 📅 2026-12-01",
    "  - [ ] Child",
    "",
    "- [ ] Undated",
    "- [ ] Later 📅 2026-12-10",
    "- [ ] Earlier 📅 2026-12-06",
    "## Example",
    "```md",
    "- [x] Example finished",
    "- [ ] Example open",
    "```",
    "- [x] Another finished",
    "- [ ] Another open",
  ]
  assert.deepEqual(sortTaskBlocks(markdown), [
    "---", "tags: [tasks]", "---", "## Work",
    "- [ ] Earlier 📅 2026-12-06",
    "",
    "- [ ] Later 📅 2026-12-10",
    "- [ ] Undated",
    "- [x] Finished 📅 2026-12-01",
    "  - [ ] Child",
    "## Example",
    "```md",
    "- [x] Example finished",
    "- [ ] Example open",
    "```",
    "- [ ] Another open",
    "- [x] Another finished",
  ])
})

test("Today copies survive a retry, sync their own checkboxes and expire by Moscow date", async () => {
  const files = new Map([
    ["Задачи/Work.md", [
      "- [x] Finished 📅 2026-12-06 %%gt:finished%%",
      "- [ ] Later 📅 2026-12-07 %%gt:later%%",
      "- [ ] Now 📅 2026-12-06 %%gt:now%%",
    ].join("\n")],
    ["Задачи/Today.md", "- [ ] Manual %%gt:manual%%\n"],
  ])
  const remote = new Map([
    ["work", [
      task("finished", "Finished", date("06"), "completed"),
      task("later", "Later", date("07")),
      task("now", "Now", date("06")),
    ]],
    ["today", [
      { ...task("manual", "Manual", null), notes: "Manual description" },
      { ...task("legacy-now", "Now", date("06")), notes: "[[kb-api:today:now]]\nOriginal description" },
    ]],
  ])
  let timestamp = Date.parse("2026-12-05T22:00:00Z")
  let failCommit = true
  let created = 0
  let commits = 0
  const deleted = []
  const store = new Map([["google", { owner: "owner", refresh: "refresh", access: "access", accessExp: Infinity }]])
  const blobs = new Map()
  const sync = new TaskSync({
    cfg: { gtasksFolder: "Задачи", gtasksTimeZone: "Europe/Moscow" },
    now: () => timestamp,
    store: { get: (name, fallback) => store.get(name) ?? fallback, set: (name, value) => store.set(name, value) },
    tokens: { get: async () => "github" },
    log: { warn() {} },
    github: {
      headSha: async () => "head",
      treeAt: async () => [...files].map(([path, text]) => {
        const sha = createHash("sha1").update(text).digest("hex")
        blobs.set(sha, text)
        return { type: "blob", path, sha }
      }),
      blob: async (_access, sha) => blobs.get(sha),
      commitChanges: async (_access, _head, changes) => {
        if (failCommit) {
          failCommit = false
          throw Object.assign(new Error("conflict"), { status: 422 })
        }
        commits++
        for (const { path, content } of changes) files.set(path, content)
      },
    },
    google: {
      lists: async () => lists,
      tasks: async (_access, list) => structuredClone(remote.get(list)),
      createTask: async (_access, list, fields) => {
        const item = { id: `copy-${++created}`, ...fields }
        remote.get(list).push(item)
        return item
      },
      patchTask: async (_access, list, id, fields) =>
        Object.assign(remote.get(list).find((item) => item.id === id), fields),
      deleteTask: async (_access, list, id) => {
        deleted.push(id)
        remote.set(list, remote.get(list).filter((item) => item.id !== id))
      },
    },
  })

  await assert.rejects(sync.run(), /Заметки изменились/)
  assert.equal(created, 1)
  await sync.run()
  assert.equal(created, 1)
  assert.deepEqual(titles(files.get("Задачи/Work.md")), ["Now", "Later", "Finished"])
  assert.deepEqual(titles(files.get("Задачи/Today.md")), ["Now", "Manual", "Finished"])
  await sync.run()
  assert.equal(commits, 1)

  const copy = remote.get("today").find(({ id }) => id === "legacy-now")
  assert.equal(copy.notes, "Original description")
  assert.equal(remote.get("today").find(({ id }) => id === "manual").notes, "Manual description")
  assert.ok(remote.get("today").every(({ notes }) => !notes?.includes("[[kb-api:today:")))
  assert.match(files.get("Задачи/Today.md"), /- \[ \] Now/)
  files.set("Задачи/Today.md", files.get("Задачи/Today.md").replace("- [ ] Now", "- [x] Now"))
  await sync.run()
  assert.equal(copy.status, "completed")
  assert.equal(remote.get("work").find(({ id }) => id === "now").status, "needsAction")

  timestamp = Date.parse("2026-12-06T22:00:00Z")
  await sync.run()
  assert.equal(created, 2)
  assert.equal(deleted.length, 2)
  assert.deepEqual(new Set(deleted), new Set(["copy-1", "legacy-now"]))
  assert.deepEqual(titles(files.get("Задачи/Today.md")), ["Later", "Manual"])
})
