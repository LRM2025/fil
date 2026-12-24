/** Copies `text` to the clipboard, or where a browser refuses that (a
    permission turned off, an embedded browser) the older way, from a field
    selected for a moment beside what has focus. Whether it was copied. */
export async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    const was = document.activeElement;
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.cssText =
      'position:fixed;top:0;left:0;width:1px;height:1px;opacity:0;pointer-events:none';
    (was?.closest?.('[role=dialog]') || document.body).append(ta);
    ta.select();
    let ok = false;
    try {
      ok = document.execCommand('copy');
    } catch {
      ok = false;
    }
    ta.remove();
    was?.focus?.({ preventScroll: true });
    return ok;
  }
}
