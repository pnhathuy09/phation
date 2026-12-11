<p align="center">
  <img src="media/before-after.gif" alt="The same add-to-cart prompt: generic AI output scores 41/100, the same agent with the Phation skill scores 100/100" width="860">
</p>

<h1 align="center">Phation</h1>
<p align="center"><b>Give your AI taste in motion.</b><br>
Ready-made interactions and motion rules for your coding agent, so the motion it writes is right the first time, not the fifth.</p>
<p align="center"><a href="https://phation.app">phation.app</a> · <a href="https://www.npmjs.com/package/phation">npm</a> · <a href="#mcp-tools">MCP tools</a> · <a href="#the-phation-standard">Standard</a></p>

<p align="center"><a href="https://glama.ai/mcp/servers/pnhathuy09/phation"><img src="https://glama.ai/mcp/servers/pnhathuy09/phation/badges/score.svg" alt="pnhathuy09/phation MCP server"></a></p>

---

Ask an agent to "animate the add-to-cart flow" and you usually get hard cuts, linear easing, numbers that swap instead of roll, and nothing for reduced motion. Phation gives the agent two things:

- **The Phation Standard**: a short set of motion rules (springs, curves, durations, stagger, accessibility) that the agent loads in every session.
- **A library of real interactions** it can search, read and drop into your project: React + Motion components with their exact spring and timing values.

It runs as an **MCP server** for Claude Code, Cursor, Codex, Windsurf and VS Code, and as a **CLI**. Both are free to use, no key needed, with 24 components free and MIT, in [`components/`](components).

## Install

```bash
# Claude Code
claude mcp add phation -- npx -y phation mcp

# Cursor · Windsurf · VS Code (MCP config)
{ "command": "npx", "args": ["-y", "phation", "mcp"] }

# No agent: the CLI
npx phation search "price counter"
npx phation add buy-morph          # a free component, no key needed

# Pro, in either: add PHATION_KEY=<license-key> to the environment, or once
npx phation login <license-key>
```

Node 18 or newer.

## The Phation Standard

Install the rules once per project. Every animation your agent writes then uses the same curves, springs, durations and accessibility handling.

```bash
npx phation init claude     # .claude/skills/phation/SKILL.md + a pointer block in CLAUDE.md
npx phation init cursor     # .cursor/rules/phation.mdc
npx phation init codex      # a marked section in AGENTS.md (your own content is kept)
npx phation init windsurf   # .windsurf/rules/phation.md
npx phation init vscode     # .github/instructions/phation.instructions.md
npx phation init all

npx phation standard springs   # print one section
```

Re-running `init` updates only Phation's own files and the block between the `phation:start` / `phation:end` markers. The rules are in [`data/standard`](data/standard).

A taste of what is inside: one spring family for the whole product.

| Spring | Stiffness · damping | Use for |
|---|---|---|
| snap | 420 · 32 | Controls |
| pop | 400 · 20 | Things appearing |
| soft | 170 · 22 | Surfaces |
| follow | 420 · 34 | The pointer |
| bounce | 160 · 14 | Celebrations |

## MCP tools

Free without a key, except where marked Pro.

| Tool | What it does |
|---|---|
| `get_standard` | The Phation Standard: the core rules, or one section |
| `install_standard` | Writes the rules into the project for the agent you use |
| `search_motions` | Finds interactions by what they should do or feel like ("calm bottom sheet", "make the price feel alive") |
| `list_motions` | Every interaction, optionally for one category |
| `get_motion` | Spec, `MOTION` values, dependencies and media of one interaction, about 200 tokens (Pro outside the free list) |
| `add_motion` | Writes the component into your project (Pro for components outside the free list) |
| `animate_ui` (Pro) | Animates your own screens: maps each part of a .jsx/.tsx file to a motion recipe under one Feel |
| `audit_motion` (Pro) | Records a page frame by frame and scores its motion: layout jumps, low contrast, missing reduced motion |

Outputs are kept small on purpose: a typical "add a rolling price to the cart" task costs about 2.8k tokens end to end.

## CLI

```bash
npx phation list [category]          # browse
npx phation search <words>           # find by intent
npx phation show <slug>              # spec + MOTION values (Pro outside the free list)
npx phation init <agent>             # install the Standard
npx phation add <slug>               # write the component into src/motion (free entries: no key)
npx phation add --from "<studio link>"   # with the values you tuned in the Studio
npx phation audit <url> [--do click:#buy]   # Pro: score the motion of a page
npx phation animate <file|folder>    # Pro: plan motion for your own screens
```

## Free components

These ship with their full source under MIT. Use them, change them, ship them.

| Component | What it does |
|---|---|
| [`voice-vortex`](components/VoiceVortex.jsx) | A soft spectral ring breathes around the mic |
| [`rotary-deck`](components/RotaryDeck.jsx) | Cards fan on a circle behind the headline and turn slowly |
| [`optical-agent`](components/OpticalAgent.jsx) | Two glass lenses orbit on a figure-eight above a frosted card while a pearl light leak on the left rim follows the pointer |
| [`acrylic-arc`](components/AcrylicArc.jsx) | Sixteen acrylic cards on a curve, out-of-focus by distance |
| [`holo-metrics`](components/HoloMetrics.jsx) | Six gradient glass metric cards ride one continuous position: drag or scroll and it coasts with momentum, drifts on its own, and snaps to the nearest card when drift is off |
| [`point-cloud-morph`](components/PointCloudMorph.jsx) | A 3D cloud of 2,200 points and glowing nodes holds one form at a time: a # of small cubes, a swallowtail butterfly, a faceted bolt, a crystal cluster or your own image |
| [`globe-telemetry`](components/GlobeTelemetry.jsx) | A Fibonacci-lattice globe of 3,200 dots, land kept and the ocean thinned to a graticule, lit and sized by depth |
| [`gooey-voice`](components/GooeyVoice.jsx) | Tap the mic: the light capsule springs out into a live waveform pill while the cancel droplet is pushed out to the right and settles beside it, still joined by a thin liquid neck |
| [`swiss-stack`](components/SwissStack.jsx) | Six photo collection cards in one cascading stack |
| [`thinking-suite`](components/ThinkingSuite.jsx) | Six circular telemetry loaders drawn on canvas: latitude scan, harmonic beads, telemetry pulses, equaliser, orbital aperture and quantum lattice |
| [`light-dimmer`](components/LightDimmer.jsx) | A tall pill slider dims the room photo: fill follows the finger 1:1, the room darkens and warms, and overshoot springs back |
| [`swipe-cards`](components/SwipeCards.jsx) | A deck of profile cards: the front one follows the finger and tilts from a pivot below it, “add” or “nah” blooms in with the drag, and past the threshold it is thrown off along its own arc while the next card rises on a soft spring |
| [`glyph-matrix`](components/GlyphMatrix.jsx) | A subject is sampled for brightness and redrawn every frame out of glyphs |
| [`tilt-glare`](components/TiltGlare.jsx) | A photo card that turns toward the pointer in real 3D |
| [`swipe-confirm`](components/SwipeConfirm.jsx) | Slide to pay |
| [`glass-grid`](components/GlassGrid.jsx) | Three blurred lights sit under 72 frosted tiles and lean toward the pointer |
| [`ai-aura-input`](components/AuraInput.jsx) | The prompt bar glows brightest on one side and that peak swings toward the pointer |
| [`scrub-chart`](components/ScrubChart.jsx) | Drag across the chart and a dot rides the line on a follow spring while the balance, change and date read out live |
| [`snap-slider`](components/SnapSlider.jsx) | Drag the thumb and a value bubble rides above it, leaning into the drag with its speed; the ticks near the thumb grow as it passes |
| [`buy-morph`](components/BuyMorph.jsx) | The button becomes its own progress indicator: it folds into a circle, spins, lands a check with one beat, then opens back into the label |
| [`text-on-path`](components/TextOnPath.jsx) | A line of type that rides a wave |
| [`split-flap`](components/SplitFlap.jsx) | A departures board |
| [`bento-expand`](components/BentoExpand.jsx) | A 2 × 2 bento where the hovered tile takes more of the grid |
| [`donut-explode`](components/DonutExplode.jsx) | Spending as a donut |

Each one needs `react` and `motion`. Add one with `npx phation add <slug>`, or copy the file.

## Free and Pro

| Free | Pro |
|---|---|
| The MCP server and CLI: search the whole library | Spec, `MOTION` values and source of every component |
| The Phation Standard and `init` for every agent | `audit`: score the motion of a page |
| 24 components, with spec, `MOTION` values and source (MIT) | `animate`: motion for your own screens |

This repository contains the CLI, the MCP server, the Standard and the free components. **It ships no Pro component source**: with a license, `add` fetches it from phation.app. Plans are at [phation.app/pricing](https://phation.app/pricing).

```bash
npx phation login <license-key>    # saved to ~/.config/phation/license.json
# or, for CI and agent configs: PHATION_KEY=<license-key>
npx phation whoami
```

## License

The code in this repository is [MIT](LICENSE), including the free components. The Phation name and logo, the media, and the Pro components are not; see [NOTICE.md](NOTICE.md).

Made by [Pham Huy](https://phamhuyds.com).
