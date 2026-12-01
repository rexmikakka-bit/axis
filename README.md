# Axis

Axis is a free ship-fitting calculator for EVE Online, available on iOS and Android. Build and save fits, compare equipment, and check performance from your phone. Fitting calculations work offline, with no ads or account required.

- [Download on the App Store](https://apps.apple.com/us/app/axis-mobile-fitting-tool/id6798416488)
- [Download the Android APK](https://github.com/rexmikakka-bit/axis/releases)

Android installation may require permission to install apps from outside the Play Store.

Axis is built with substantial help from AI coding tools, including Claude and OpenAI Codex. AI is part of the development process; the app's fitting calculations run locally using its bundled engine and game data.

If you have feedback on Axis please feel free to message me on discord at "rxmk." I greatly appreciate all of your feedback and will actively implement it.

## Guide

Short how-tos for the parts of Axis that aren't obvious from a phone screen. If you know pyfa, start here. The guide is also on the web at [rexmikakka-bit.github.io/axis](https://rexmikakka-bit.github.io/axis/).

- [Importing a fit](docs/importing-fits.md): paste an EFT fit, or pull one from your character.
- [Importing from pyfa](docs/pyfa-import.md): bring your whole pyfa library across from its XML backup.
- [Module states and gestures](docs/module-states.md): tap, double-tap and hold the state dot, and swipe a row to copy or remove it.
- [Stats tab: tap the numbers](docs/stats-toggles.md): damage splits, heat, exact values, ancillary clips and cap views.
- [Where a number comes from](docs/modifier-dropdowns.md): expand any attribute to see every modifier on it.
- [Graphs](docs/graphs.md): plot damage, tank, cap and mobility against range, time or a target.
- [Fleet boosts and other effects](docs/fleet-effects.md): command bursts, projected modules, boosters and system effects.
- [Tags](docs/tags.md): group fits across hulls and find them again.
- [Abyssal modules and Variations tab](docs/abyssals.md): import your rolls, find listings, compare and filter variants, and fit specific modules.
- [Shopping list](docs/shopping-list.md): collect the MutaMarket contracts a fit needs and copy or open them.

Screenshots are taken from the app running in a desktop browser at phone size, so the notch and safe-area spacing look slightly different from a real device.

## Fitting and analysis

Browse ships and structures by class, or search for a hull by name. Fits support high, mid, low, rig, subsystem, and service slots, along with drones, fighters, cargo, implants, and boosters. Modules can be offline, online, active, or overheated. Resource readouts update as you make changes and highlight exceeded limits, including powergrid, CPU, calibration, drone capacity, and bandwidth.

The stats panel shows damage and volley, resistances and effective HP, active tank and passive regeneration, capacitor stability, speed, agility, targeting, sensor strength, scan resolution, warp speed, and align time.

You can also:

- **Compare ammunition.** Preview ammo grades in the Firepower panel before loading them. Missile comparisons use one row per damage type, with shared controls for navy and T2 variants.
- **Plot performance.** Graph damage, EWAR, repairs, and more. Simulate onto another saved fit or a custom target profile.
- **Include fleet support and environment effects.** Apply links, command bursts, remote repairs, webs, neutralizers, target painters, and other EWAR from saved fits. Model wormhole class effects, metaliminal storms, and event beacons.
- **Choose a pilot.** Use all level V skills, an Alpha clone profile, or skills synced from your EVE character. The fit header identifies unmet skill requirements.
- **Work with abyssal modules.** Import owned rolls from linked characters, organize them by character/container, save custom rolls locally, and compare them with MutaMarket listings in Variations.
- **Inspect equipment.** View descriptions, traits, attributes, prices, and T1, T2, faction, storyline, deadspace, and officer variants.
- **Compare costs.** Request market prices for individual items or an entire fit. The price optimizer finds cheaper module variants with identical stats.

## Saving and sharing

Fits are saved on your device. Import and export EFT text, exchange saved fittings with your EVE character through ESI, or share a fit as an image. Saved data can be backed up to a file and restored.

The abyssal shopping list keeps the contracts selected for a fit. Copy its EVE contract links
without connecting a character; links are exported only when their solar system is known.
Copy a single item's link or the entire list. Auction visibility and single-item filtering are
independent; the abyssal price limit does not hide standard module variants. Sorting changes order,
while attribute padlocks explicitly hide rolls worse than the fitted module.
Opening a contract directly in a running EVE client requires the optional contract-window permission.

Fitted rolls are included in fit backups. The separate owned/custom abyssal library, labels,
favorites and saved contract cache are currently local to the device and are not included in those backups.

## Offline use and privacy

Game data, ship and module art, and the fitting engine are bundled with the app. Your fits, skills, and settings remain on your device. Axis has no application server, separate account system, or telemetry.

Network access is used for optional EVE character connections and market-price requests. Character connections use CCP's official login through ESI; prices are fetched when requested. Neither is needed to build or evaluate a fit.

My Abyssals requests optional read-only access to each character's personal assets and item names;
it does not move items or read corporate assets. You choose the locations to import. Complete scans
mark missing items as unavailable while preserving their saved rolls. Unlinking a character does
not automatically erase imported modules; forgetting those records is a separate action.

[MutaMarket](https://mutamarket.com) supplies public abyssal listings without an account or API key.
Axis sends module types and market filters, not your character's inventory. Public ESI contract and
station lookups resolve locations, including Jita 4-4. Listings may be delayed or disappear; saved
prices are not a guarantee that a contract is still available. Estimates, auction bids and bundle
totals are labelled separately and are not counted as a confirmed per-module fit value.

Offline, fitting, imported/custom rolls and saved contract details remain available. Refreshing
assets, fetching new listings and opening an EVE contract window require a connection. Contract-link
export can use previously resolved station information offline; unresolved links are reported and omitted.

## Calculation accuracy

Axis implements EVE's dogma attribute and effect system in JavaScript, including stacking penalties, hull and subsystem bonuses, implant sets, command bursts, environment effects, and overheating.

[pyfa](https://github.com/pyfa-org/Pyfa) master b79cd90, using EVE client build 3687575, is the calculation reference. Discrepancies are investigated against pyfa before changing expected results.

The regression suite includes fit values checked manually against pyfa and through its `eos` engine, as well as checks for fitting rules and application behavior. Automated validation also checks imports, translations, production builds, and offline dependencies.

## Development

Axis is built with React and Vite, with native mobile projects managed through Capacitor.

```sh
npm install
npm run dev
```

Run the full validation suite before submitting changes:

```sh
npm run verify
```

[CLAUDE.md](./CLAUDE.md) contains the project conventions and links to documentation for the calculation engine, data pipeline, and validation tools. See [the release guide](./docs/release.md) for Android and iOS builds.

## Credits and data sources

### EVE Online

EVE Online and related materials are the intellectual property of Fenris Creations. Axis is a free, unofficial fan tool and is not affiliated with or endorsed by Fenris Creations. Game data and art are used under Fenris Creations' developer terms.

### Game data

Item, attribute and effect data is Fenris Creations' static data, taken from the packaged copy pyfa distributes (`eve.db`) and the static data dump in pyfa's repository. Ship and item art comes from Fenris Creations' image server and is bundled so the app works offline.

The static data has no modifiers for environment effects (Effect Beacons: wormhole class effects, metaliminal storms and event beacons). Axis takes them from Fenris Creations' public ESI instead (`/dogma/effects`). ESI leaves out which skill or module group a filtered modifier applies to; those filters are written for Axis in `scripts/system-effect-filters.mjs`, keyed by the effect's own name. So is the incursion system effect, which ESI does not describe at all. `scripts/build-system-effects.mjs` combines the two into `src/data/system-effects.json`.

### pyfa

[pyfa](https://github.com/pyfa-org/Pyfa), licensed under GPLv3, is Axis's calculation reference: the regression suite's expected results are checked against it and its `eos` engine. pyfa itself is not redistributed in the repository or the app.

### Market data

Optional market prices are provided by [Fuzzwork](https://market.fuzzwork.co.uk/) and [ceve-market](https://www.ceve-market.org/). Public abyssal module listings come from [MutaMarket](https://mutamarket.com).
