import { formatTaskLine, fromGoogleDate, taskLines, toGoogleDue } from "./tasks-md.mjs"

const SOURCE = /^\[\[kb-api:today:([\w-]+)\]\](?:\r?\n|$)/

export function todaySource(task) {
  return SOURCE.exec(task?.notes ?? "")?.[1] ?? null
}

export function calendarDate(time, timeZone) {
  const parts = new Intl.DateTimeFormat("en", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(time)
  const values = Object.fromEntries(parts.map(({ type, value }) => [type, value]))
  return `${values.year}-${values.month}-${values.day}`
}

/** Собирает копии из актуальных оригиналов. Галочка копии относится к самой копии. */
export async function syncToday({ today, google, access, list, sources, copies, content }) {
  const wanted = sources.filter(({ title, due }) => title && due === today)
  if (!list && wanted.length) list = await google.createList(access, "Today")
  const observed = new Map(
    taskLines(content)
      .filter(({ todayCopy }) => todayCopy)
      .map((task) => [task.todayCopy.id, task]),
  )
  const bySource = new Map()
  for (const copy of copies) {
    const source = todaySource(copy)
    if (!bySource.has(source)) bySource.set(source, copy)
  }
  const keeping = new Set()
  const lines = []
  for (const source of wanted) {
    let copy = bySource.get(source.id)
    let done = source.done
    if (!copy) {
      const marker = `[[kb-api:today:${source.id}]]`
      const notes = source.notes ? `${marker}\n${source.notes}` : marker
      copy = await google.createTask(access, list.id, {
        title: source.title,
        due: toGoogleDue(today),
        status: done ? "completed" : "needsAction",
        notes: notes.slice(0, 8192),
      })
    } else {
      const local = observed.get(copy.id)
      const googleDone = copy.status === "completed"
      done = local && local.done !== local.todayCopy.done ? local.done : googleDone
      const patch = {}
      if (copy.title !== source.title) patch.title = source.title
      if (fromGoogleDate(copy.due) !== today) patch.due = toGoogleDue(today)
      if (done !== googleDone) {
        patch.status = done ? "completed" : "needsAction"
        if (!done) patch.completed = null
      }
      if (Object.keys(patch).length) {
        copy = await google.patchTask(access, list.id, copy.id, patch)
      }
    }
    keeping.add(copy.id)
    const line = formatTaskLine({
      done,
      text: source.title,
      due: today,
      doneDate: done ? (fromGoogleDate(copy.completed) ?? today) : null,
    })
    lines.push({ id: copy.id, text: `${line} %%gt-today:${copy.id}:${Number(done)}%%` })
  }
  return { list, lines, stale: copies.filter(({ id }) => !keeping.has(id)) }
}
