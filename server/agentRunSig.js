import { serverSecret } from './secret.js';
import { createHmac } from 'node:crypto';

/* A 3D agent's run that spends by itself (a canvas step's Generate, MCP
   edit_model; src/backend/model3d/agentRuns.js) is kept on its node, which
   any agent that can edit the canvas can write. So it's signed for the
   person whose money it spends, and their tab has it checked before taking
   it up: nothing else's write can spend it. */
export const agentRunSig = (r) =>
  createHmac('sha256', serverSecret())
    .update(
      ['fil-3d-run', r.id, r.by, r.how, r.most, r.model, r.at, r.words].join(
        '\n',
      ),
    )
    .digest('hex');
