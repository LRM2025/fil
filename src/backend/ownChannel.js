/* A live channel of one view's own. `client.channel(name)` hands back the
   channel already open under that name, and a channel that's subscribed takes
   no more postgres_changes listeners: adding one throws ("cannot add
   `postgres_changes` callbacks for realtime:chat:… after `subscribe()`"). Two
   views can follow the same rows (the chat panel and the video editor's Agent
   tab follow one chat), and React mounts each effect twice in development, so
   every view opens a channel under a name no other uses; removing it when the
   view goes leaves the others live. */
let opened = 0;

/** A new channel on the database client `client` for rows named `name`. */
export const ownChannel = (client, name) =>
  client.channel(`${name}:${++opened}`);
