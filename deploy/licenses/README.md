# Third-party notices

Backplane itself is MIT-licensed (`LICENSE`, here). This folder holds the
notices for everything else in this archive, one folder per component.
`scripts/licenses.sh` in Backplane's repository builds it for each release
(release.yml), and a release that lacks any file listed below is refused.

| Folder | What | Where it is in the archive | Licence |
|---|---|---|---|
| `rust/` | The Rust crates compiled into each program: `hub.txt` (backplane-hub, bp-sh), `guard.txt` (backplane), `voice.txt` (backplane-voice). Made at release time by cargo-about for this platform | the programs | MIT, Apache-2.0, BSD and others, each text in full |
| `altiumsharp/` | AltiumSharp's pad record template and footprint record layouts, ported into the hub's Altium writer (`NOTICE.md`) | backplane-hub | Apache-2.0 |
| `ui/` | T3 Code by T3 Tools, Inc., which the app is derived from (`LICENSE`, `NOTICE.md`), and the packages bundled into it (`third-party-licenses.json`, each with its text) | backplane-hub | MIT; each package's is in the list |
| `bun/` | The Bun runtime, with JavaScriptCore/WebKit and tinycc, in the program built with `bun build --compile` | backplane-browser | MIT; LGPL-2 and LGPL-2.1 (see `NOTICE.md`) |
| `playwright-core/` | Playwright's core library, bundled into the Browser tab's helper | backplane-browser | Apache-2.0 |
| `step2glb/` | Open CASCADE Technology 7.9.2, linked statically into the STEP mesher (`NOTICE.md`: its source and how to relink) | backplane-step2glb | LGPL-2.1 with Open CASCADE's exception |
| `electron/` | Electron (`LICENSE`) and Chromium's own credits for every library it carries (`LICENSES.chromium.html`) | the desktop app | MIT; Chromium's are listed in its credits |
| `silero-vad/` | Silero VAD, the model dictation finds speech with | silero_vad.onnx | MIT |
| `voice-engine/` | Dictation's local engine (sherpa-onnx, ONNX Runtime, the Parakeet models): downloaded when you turn it on, not shipped | not in the archive | Apache-2.0, MIT, CC-BY-4.0 |
| `fonts/` | JetBrains Mono (`OFL.txt`), Spleen (`SPLEEN-LICENSE`) | assets/fonts | OFL-1.1, BSD-2-Clause |
| `fonts/noto-sans-cjk-jp/` | Noto Sans CJK JP, subset to JIS X 0208 and the catalog's Japanese (`OFL.txt`, `SOURCE.txt`) | assets/fonts/noto-sans-cjk-jp | OFL-1.1 |
| `fonts/strokefont-cjk/` | The CJK ideographs of KiCad's newstroke stroke font, drawn from Source Han Sans by Lingdong Huang's code (`strokefont_cjk.LICENSE`): Chinese and Japanese text on Altium and KiCad sheets and boards | compiled into backplane-hub | OFL-1.1, MIT |
| `icons/` | Lucide's icons (`lucide-LICENSE`), drawn from assets/icons.json; simple-icons' provider marks (`simple-icons.md`) | assets/icons.json, assets/providers | ISC (and MIT for the Feather icons); CC0-1.0 |
