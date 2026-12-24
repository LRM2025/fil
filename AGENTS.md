# Fil, for coding agents

Fil is a canvas for making images, video, 3D, pages and audio with AI models. It runs on one person's computer, with their own API keys. This file is a map of the code and the rules that keep it safe.

## Run and check

| Command | What it does |
| --- | --- |
| `npm start` | Fil at http://127.0.0.1:4747, built first when the code has changed |
| `npm run dev` | The same, reloading as you edit the client. Restart it after editing `server/` |
| `npm run pretend` | `dev`, with every provider answered by `tests/providers.js`. Nothing is sent or spent |
| `npm test` | Every test, with no network and no keys |
| `npm run check` | The tests, then a build |
| `npm run format` | Prettier |

Set `FIL_DATA` to a folder of its own when you try things, so the owner's `.fil` isn't touched. `PORT` changes the port.

**Never run real providers to test a change.** It spends the owner's money. Use `npm run pretend`.

## The map

**`server/local/`** is what lets Fil run with nothing else installed. `app.js` takes every request. `database.js` runs Postgres in this process (PGlite) with the schema in `server/db/`. `rest.js`, `auth.js`, `storage.js` and `realtime.js` answer as Supabase would, for the parts Fil uses, so both the client and the server talk to it through `supabase-js`. `home.js` is the data folder. `upkeep.js` follows runs that finish later.

**`server/`**

- `studio.js`: the app's one endpoint. A request names an `action`. Runs are priced, checked and started here.
- `jobs.js`: a run from its first request to its saved files.
- `models.js`: every model, with what it takes, what it costs and its settings. The client reads it too.
- One file for each provider: `openai.js`, `google.js`, `anthropic.js`, `byteplus.js`, `kling.js` and so on.
- `keys.js`: the only module that holds provider keys.
- `outgoing.js`: swaps links to local files for the files themselves, on every request to a provider.
- `fetchLink.js`: every fetch of an address someone gave.
- `nodePlan.js`, `planEdit.js`, `chat.js`, `review.js`: Auto, changes to a plan, the canvas chat, and the check of a prompt before its run.
- `mcp.js`, `mcpCatalog.js`, `mcpTools.js`, `mcpAuth.js`: the MCP server, what its tools are called, what they do, and who may use them.

**`src/backend/`** is the app.

- `Workspace.jsx`: the frame around every screen. `WorkspaceCanvas.jsx`: the canvas, its nodes and their runs.
- `design/`: pages and SVG. `designDoc.js` is the file being edited, `ops.js` every change to it, `bridge.js` the same changes inside the page's frame.
- `video/`: `edit.js` is the timeline as data, `player.js` plays it, `render.js` exports it, `ops.js` is the same edits as commands for agents.
- `model3d/`: `scene.js` is the scene and every change to it, `viewport.js` draws it.
- `deck/` and `decks.js`: slides. `draw/`: drawing.
- `workspace.css` and the CSS beside each editor. Colours, type and spacing are variables: use them.

**`src/data/`** is plain lists: providers, icons, colours, templates.

**`tests/`** has two kinds. The files at the top start the whole server on a new folder, with `providers.js` answering for every provider. `tests/parts/` checks one module at a time.

**`plugins/figma`** is a Figma plugin that builds a page copied in Fil as Figma layers.

In saved pages, `facet:asset/<id>` is a file in the library and `facet:slot` a picture still to be chosen. The word is Fil's first name. It stays because files people already have use it.

## Rules that must hold

1. **Keys stay in `server/keys.js`.** Ask for one with `keyFor` where the request is built, and don't keep it. Never put one in an address, an error, a log, a saved row or anything the browser gets. Answers and logs pass through `redact`, but don't lean on it.
2. **A missing key is said, not thrown as a failure.** Use `missingKey(provider, feature)`. The app turns it into a button to add that key.
3. **Addresses people give are fetched through `fetchLink.js` only.** It refuses anything on a private network, and checks again after each redirect.
4. **Pages, drawings and code made by a model run in a sandboxed frame** without `allow-same-origin`. Never put them in the app's own document.
5. **Requests stay local.** The server listens on 127.0.0.1 and turns away other names and other sites. A new route gets the same checks.
6. **Money is asked for first.** Every paid run goes through the quote in `studio.js`, from the app, from chat and over MCP alike. An amount is held in US cents.
7. **Every table has row level security**, and the policies in `server/db/schema.sql` are how a row is kept to its owner. A change to the schema is a new, numbered file in `server/db/migrations/`. Don't edit one that has been released.

## Adding a model

1. Add it to its kind in `server/models.js`: id, name, provider, what it takes, sizes, price, and the page the price came from.
2. Build its request in the provider's file.
3. Teach `tests/providers.js` to answer it. `tests/generate.test.js` then runs it with each kind of input it says it takes.
4. For a new provider, add a row to `src/data/providerKeys.js`: the Settings row, the missing-key button and `.env.local` follow. Add it to `.env.example` and the README's table.

Use the provider's own documentation, not memory, for model names, limits and prices.

## How it should feel

- Plain, short words. Say what happens, not how it works inside.
- A tooltip is a name. Text is 11 px or larger. A focus ring shows only when moving with the keyboard.
- Loading shows what is coming, never an empty state that is about to change.
- An error says what went wrong and what to do next.
