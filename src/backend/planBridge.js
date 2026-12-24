import { createContext } from 'react';

/** What the canvas lets a calendar, task list, post or Slides do, or null
    where it's only read (the Library, a chat): `save(asset, text, note)` saves
    a new version of the file shown (→ its asset, or null), and with `{ guard:
    true }` only on top of `asset` itself (→ the server's answer: `moved` and
    its text when a newer version was saved from it, `behind` when one was saved
    from it a moment earlier); `versionFrom(id)` the file a version was saved
    from (or null); `node(source)` the node a source names ({ id, name }, or
    null), and `open(id)` brings it into view; `docs(asset)` the documents
    feeding its node ({ id, name, text }) and `full(asset)` opens the full view;
    `planEdit(asset, body)` asks a calendar's or task list's agent for its
    changes; `site(url, { width, height, onFramed })` a picture of a web page
    for a slide's browser, kept in the library. A plain module so that hooks
    tested in Node can read it. */
export const PlanBridge = createContext(null);
