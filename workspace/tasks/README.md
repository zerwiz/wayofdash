# Tasks (`workspace/tasks/`)

**Purpose:** Workspace files for task tracking. The dashboard **TASKS** tab is a **UI on top of** this folder: the board is not a separate database — it reads and writes **`task-lists.json`** (see the blue “Board = UI on a real file” callout in the app).

**Files:**

- **`task-lists.json`** — canonical store: `{ "lists": [ { "id", "name", "todos": [ … ] } ] }`. In dev (`npm run dev`), edits on the board write this file via `POST /api/tasks-data`; opening the file in the UI shows the same data.

**Setup:** None beyond the Way of UI dev server.
