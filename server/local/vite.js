/* npm run dev: Fil's server inside Vite's, so the app reloads as you edit it.
   Editing the server's own code needs a restart. */
export default function localServer() {
  return {
    name: 'fil-server',
    apply: 'serve',
    async configureServer(server) {
      const { host, port } = server.config.server;
      // Loaded here, not with the config: a build needs none of it.
      const { openFil, PAGE_HEADERS, workerPolicy } = await import(
        new URL('./app.js', import.meta.url).href
      );
      const fil = await openFil({ origin: `http://${host}:${port}` });
      server.middlewares.use((req, res, next) =>
        fil.handle(req, res, () => {
          for (const [k, v] of Object.entries({
            ...PAGE_HEADERS,
            ...workerPolicy(req.url || ''),
          }))
            res.setHeader(k, v);
          next();
        }),
      );
      // Vite's own socket reloads the page; everything else is ours.
      server.httpServer?.on(
        'upgrade',
        (req, socket, head) => void fil.upgrade(req, socket, head),
      );
      const close = server.close.bind(server);
      server.close = async () => {
        await close();
        await fil.close();
      };
    },
  };
}
