# Contributing

Thank you for helping. Small, focused changes are the easiest to review. For anything large, open an issue first so we can agree on the shape before you build it.

## Set up

```bash
npm install
npm run pretend
```

`npm run pretend` runs Fil with every provider answered by a stand-in, so you can try any run without a key and without spending anything. Set `FIL_DATA` to a folder of its own to keep test work apart from yours:

```bash
FIL_DATA=/tmp/fil-try npm run pretend
```

`npm run dev` is the same with real providers.

## Before you open a pull request

```bash
npm run format
npm run check
```

`npm run check` runs the tests and builds the app. The tests use no network and no keys.

- Changed how something looks? Add a screenshot of before and after.
- Added a model or a provider? Add its stand-in to `tests/providers.js`, so the tests run it with every kind of input.
- Read a new secret, or send a request somewhere new? Say so in the pull request. Keys go through `server/keys.js`, and links people paste through `server/fetchLink.js`.
- Added a file you didn't make (a font, a picture, a model, code)? Say where it came from and under which licence, and add it to `THIRD_PARTY_NOTICES.md`. Only things anyone may share again can go in.
- Never commit a key, not even an old one, or anyone's private work.

[AGENTS.md](AGENTS.md) is a map of the code.

## What you agree to

By opening a pull request, you agree to this for everything in it:

1. **It's yours to give.** You wrote it, or you have the right to submit it under these terms, and you've said where anything by others came from. If your employer has rights in what you write, they've agreed.
2. **You keep your copyright.** You aren't handing it over.
3. **It's shared under Fil's licence**, the GNU Affero General Public License v3.0.
4. **You also let the maintainer, Meng To, use it in other versions of Fil.** You grant Meng To a permanent, worldwide, free and irrevocable right to use, copy, change, publish, sublicense and distribute it, under this licence or any other, including in versions of Fil that aren't open source, and a matching right under any patent of yours that it needs.
5. **It comes as it is**, with no warranty.

Point 4 is there because Fil also has a hosted version. If you'd rather not agree to it, open an issue that describes the change instead.
