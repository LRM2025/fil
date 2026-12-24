# Security

## Report a problem

Please don't open a public issue. On this repository's page on GitHub, open **Security › Report a vulnerability**. It goes to the maintainer in private. Say what you did, what happened and which version you ran. Leave real API keys out of it.

Only the newest version gets fixes.

## What Fil protects, and from whom

Fil is for one person on their own computer. It has no sign-in.

**Don't put it on a public address or a shared network.** Anyone who could open it could use your keys and read your files. It listens on `127.0.0.1` only, and there is no setting to change that.

| From | What stops it |
| --- | --- |
| Another website open in your browser | Requests from any page but Fil's own are refused, and nothing sent back lets another site read it. Requests that use another name for this address are refused too (DNS rebinding) |
| Other computers on your network | Fil doesn't listen to them |
| A page, a drawing or 3D code a model made, or one you imported | Pages and drawings run in a sandboxed frame with an origin of its own. A 3D model's code runs in a worker the browser lets make no requests. What the editors show of a page in Fil's own window is rebuilt from a short list of shapes and text. None of it can read your session, your files or your keys |
| A link you paste | The server fetches public web addresses only. The address is checked as the connection is made and again after each redirect, so a link can't reach your own network |
| An agent connected over MCP | You approve it in Fil first. It has a key of its own, with a daily limit of $5 unless you pick another or none. It never sees a provider key. Take its access away in **Agents** |

**It doesn't protect you from other programs running as you, or from anyone who can open your files.** They can read the `.fil` folder, including the file your keys are sealed with. Another person with an account of their own on the same computer can't open that folder, but can reach `127.0.0.1`: a program of theirs can ask Fil for a session just as its page does. Don't run Fil on a computer you share with people you don't trust.

## Your API keys

- They are sealed with AES-256-GCM in Fil's database. The sealing key is a file of its own, `.fil/vault.key`, which only your account can read.
- Only the server reads a key, when it calls that key's provider. No other host is ever sent it.
- The page gets each key's last four characters and never the key.
- Answers from the studio and to agents, their errors and every log line pass through a filter that takes out any key Fil holds. The database doesn't let the page read saved keys, even sealed. `tests/keys.test.js` saves made-up keys, uses them, then searches everything Fil answered, logged, stored and built for them.
- Following your voice in the teleprompter is the one time the page talks to a provider itself. It gets a pass from ElevenLabs that opens one connection, never your key.
- A key added in Settings is used before one in `.env.local`. Fil doesn't read keys from your shell.
- If a key may have been seen, replace it at its provider first, then in Fil.

Backing up `.fil` copies the sealed keys and the file that opens them. Treat the copy as you would the keys.

## What leaves your computer

A run sends its provider the prompt, the settings and the files wired into it. Those files then stay with the provider for as long as its terms say. Some keep them for hours or days, and some until you delete them there. Check the provider before you send anything private.

A few features load code from a public CDN when you first use them, at a fixed version: picking an object in a picture, face and background detection in the video editor, and the packages your own pages and apps import. The README lists every place Fil contacts.
