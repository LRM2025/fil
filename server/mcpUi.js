/* What a host shows of a tool beside its answer: the words while it runs,
   and once it has. */

// The words a host shows while a tool runs, and once it has.
const STATUS = {
  list_canvases: ['Finding canvases…', 'Found canvases'],
  create_canvas: ['Making the canvas…', 'Made the canvas'],
  get_canvas: ['Reading the canvas…', 'Read the canvas'],
  generate: ['Starting the run…', 'Run ready'],
  edit_image: ['Setting up the edit…', 'Edit ready'],
  check_node: ['Checking the run…', 'Checked the run'],
  get_site: ['Reading the site…', 'Read the site'],
};
/** A tool's `_meta`: its words while it runs. */
export function toolMeta(name) {
  const words = STATUS[name];
  return words
    ? {
        'openai/toolInvocation/invoking': words[0],
        'openai/toolInvocation/invoked': words[1],
      }
    : null;
}
