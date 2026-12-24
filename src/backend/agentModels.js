/* The Claude an agent asks on: the canvas's chat and the 3D, Slides and
   video editors' agents, each with a list of its own ([id, label, sub]). */

/** The model an agent asks on: `picked`, while it's one of `models`, else
    the first. */
export const agentModel = (picked, models) =>
  models.some(([m]) => m === picked) ? picked : models[0][0];

/** The model menu, with the most a reply can cost on each (`price`). */
export const agentModelMenu = (models, { current, price }) =>
  models.map(([v, label, sub]) => ({
    v,
    label: `Claude ${label}`,
    sub: price(v) ? `${sub} · up to ${price(v)} a reply` : sub,
    on: v === current,
  }));

/** What the agent says of model `id`: its label in `models`. */
export const agentModelName = (id, models) =>
  (models.find(([m]) => m === id) || models[0])[1];
