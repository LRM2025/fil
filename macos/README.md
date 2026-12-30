# Build and test the macOS app

This optional Apple Silicon build targets macOS 14 and later. It embeds the existing editor in WKWebView with AppKit menus and windows, a SwiftUI chat sidebar, and the same loopback server and Node runtime as the web app.

## From a clean checkout

Use Xcode command line tools, native arm64 Node 24 and npm. From the repository root run

```sh
npm ci --ignore-scripts
npm ci --prefix PenImport --ignore-scripts
bash macos/check.sh
```

This compiles mock client checks, runs both test suites, builds the web app, verifies the Sparkle archive and builds an ad-hoc signed app. The final smoke test starts only the bundled backend on a temporary port, checks authentication boundaries, imports a synthetic Pen file and exports a PDF. The workflow never needs a provider account. Use `bash macos/build.sh` after a successful web build to rebuild just the bundle.

Copy `macos/build/Fil.app` to Applications before launching it. Build locally for personal testing. Public distribution requires the project owner's branding decision and a release process. See [the trademark policy](../TRADEMARKS.md).

## First launch and data

The editor opens on 127.0.0.1:4747. Stop any other Fil service using that port first. This build uses its own folder under ~/Library/Application Support/Fil. It does not import an existing web library automatically. It verifies the local OAuth issuer and compares the served entry page to the bundled file. The managed service may stay running after the last window closes. When changing builds, use the same installation path and a higher numeric BUILD_NUMBER. A managed library is backed up before opening it with a new build.

The runtime restricts writes to the app data directory and permits loopback, DNS resolution and outbound TCP port 443. This is a port rule, not a domain allowlist. External provider requests may incur charges. Use the existing quote and budget controls. The optional CLI launcher is a separate local process on port 4751. The native chat uses the installed codex, claude or agy CLI with the user's own login, an isolated working directory and a minimal environment. Sign in separately. The Claude check expects a personal Max login. Provider policies and quotas apply. Verify the selected client and attached context before sending. The CLI chat does not cover image or video API costs.

## Keyboard and accessibility

| Shortcut | Command |
|---|---|
| ⌘N / ⇧⌘N | New canvas / window |
| ⌘O / ⌘S | Import Pen files / save design |
| ⌘Z / ⇧⌘Z | Undo / redo in the active responder |
| ⌘1 / ⌘2 / ⌘3 / ⌘4 | Home / library / AI apps / chat |
| ⌘, / ⌘W / ⌘M / ⌘Q | Settings / close / minimize / quit |
| ⌥⌘+ / ⌥⌘− / ⌥⌘0 | Interface zoom / reset |
| ⌃⌘F | Full screen |

The shell selects German or English from macOS preferences. Check keyboard focus, VoiceOver, increased contrast, reduced motion and unsaved edits with real assistive technology before a public release. The background tests cover only part of this behavior.

## Updates

The default build has no release feed. To enable Sparkle set BUILD_NUMBER, UPDATE_FEED (HTTPS) and UPDATE_PUBLIC_KEY (the publisher's base64 EdDSA public key) before building. Use the same bundle identifier and a strictly increasing version. Sign each archive and appcast separately with the matching private key in a trusted release job. Verify the signature and test an upgrade on a separate library before publishing. No contributor key, private feed or account is shared. Never run pull request code with release secrets. This CI job checks the candidate and has read-only permissions. It cannot publish a release or install an update on someone's computer.

## Using the sidebar

Open the sidebar with ⌘4. Use the model menu in the composer or Chat Settings (⌘⇧,) to choose a client, model and supported reasoning level. Available choices depend on the installed client and account. A client default can leave the reasoning level unspecified.

- Chat sends messages and explicit attachments. Fil mode adds view metadata, counts, the active canvas ID when available and a list of supported actions. The model does not see a live screenshot. In an active image editor, color requests can use the current selection as described below.
- Use Auto in the composer or Chat Settings to run supported design actions without another prompt. This preference persists locally and starts off on a fresh install. The bridge checks the active view, project and workspace. The + menu still offers a manual project dialog. Inspect the result locally before sharing it with a client.
- Use + to request a Codex image. With Auto enabled the image request starts directly. This uses a separately signed-in Codex client even when another client wrote the prompt. Availability and usage limits depend on that account. External generation APIs have separate costs.
- The control bridge can inspect labeled controls, click buttons, select options and fill supported fields. It does not simulate arbitrary pointer gestures or operate other apps. Unlisted tools, raw UI clicks, deletion and paid generation still require review.

For a regression check, change canvases before accepting a proposal and verify it cannot modify the new canvas. Repeat without switching, save, reopen and inspect the resulting item. The bundle smoke test checks authentication, workspace requirements and a create/read cycle using temporary data. It requires no personal provider login.

### Regression check for project creation with artwork

1. In a disposable workspace, enable Auto and ask for a new project with an original vector logo. A folder by itself is a failure.
2. Open the design, reload and verify that the project contains the SVG and its canvas. Check that the canvas references that asset. Download the SVG and inspect the paths. The PNG is a preview.
3. Repeat with Auto disabled. Check that a proposal stays pending and dismiss it. Switch projects before accepting a new proposal and verify the bridge rejects the stale request.
4. Exercise empty, off-canvas and malformed geometry. Validation must fail before creating a project.

The model provides filled paths with six-digit hex colors in a 512 × 512 viewBox. Fil constructs the SVG locally. The operation combines project creation, upload and canvas creation. It is not a general autonomous tool loop. If storage fails after project creation, inspect the library before retrying.

### Subscription image editing

Under AI Apps → Subscriptions on this Mac, choose Subscription or API for the image editor. The Mac editor defaults to Subscription. API mode keeps the provider price and key checks. An unavailable subscription never triggers a paid retry.

For an SVG consisting of untransformed paths with six-digit fill colors, mark a filled area, type a color request and press Apply. Alternatively use the Fil sidebar while Edit is active. The selected subscription client receives instructions and indexed fill colors. Only validated hex colors for the selected paths are accepted. Fil writes a version using its design history. A mark targets the entire filled path it touches. Unsupported SVG structures need the Design editor.

For a raster image, Apply sends an image copy (up to 2048 pixels on its longest side) and edit instructions to the signed-in Codex client. It creates a separate PNG. Exact masking is not guaranteed. Reference attachments and other media generation workflows still need their own provider support.

Regression check: use a disposable project, close the sidebar, edit a fill, then reopen the canvas. Check the asset version, project membership, unchanged path geometry and the original in history. Switch to API and back. The subscription route must never display a provider-key requirement or price.

### Auto permissions and single SVG canvases

In Fil mode, Auto can list canvases and read the active canvas without a review card. Reading a different canvas still needs review. The sidebar removes signed token URLs from tool output before adding it to the transcript.

For a canvas with one SVG file, try “Change all orange to another color” from the canvas itself. The subscription client receives fill colors and the instruction. Fil checks the workspace, canvas, node and asset again before saving and verifies the new asset ID on the node. Reopen the canvas, then repeat with another color to exercise version lookup. With multiple files, open the target in Edit. Turn Auto off to review edits individually.

### Brush precision

In Edit, the brush and eraser show a two-tone ring at the tool diameter with a center point. The system crosshair stays visible until the preview mounts. Use the size slider or the bracket keys for finer marks. Hold Space to pan a zoomed image.

To check the first mark, fit a square image, hover off-center and click once. The image should stay anchored as the prompt row appears. Repeat at 100% and compare the mask center in screen coordinates to the pointer position. Test the smallest brush and confirm the preview disappears on pointer exit.

### Add selection in image views

In Subscription mode, choose **+ → Add selection** in the sidebar. In View this opens the brush on the displayed image. On a canvas select one image file first, or start with a single image node. In Edit the brush keeps existing marks. Draw a mark and send a short instruction from the Fil sidebar. For supported SVGs only the marked paths are eligible for color changes. Raster editing still has the limitations described above. In Design the same menu item attaches a selected layer.

To check the empty-selection guard, enter a draft before drawing. Verify the draft survives and no edit starts. Mark a single path, use Add selection again and check that only that path is included. Repeat from the canvas and from View.

### Follow-up SVG recoloring

In Fil mode, an active SVG can receive a color edit directly from chat. A request such as “make all orange shades teal so the design is no longer orange” describes a desired result. The editor uses the original instruction and the active asset ID. A model-proposed edit cannot supply a different asset ID. Auto runs the edit directly. Review waits for approval.

For explicit orange-source phrases, the client limits the allowed fills to saturated orange shades and rejects incomplete mappings. This heuristic covers solid hex fills. It does not identify semantic objects or handle arbitrary color names. The image editor still checks the edit token and applies changes to a new version.

Regression check: use an SVG with several orange shades, dark red accents, pale cream and existing teal fills. Ask to recolor the remaining orange shades without marking a region. Reopen the saved version and compare each path and fill with the original. Expect unchanged geometry and non-target colors. Also try a color question, a negated instruction and a canvas inspection. Inspection alone must never report an edit.
