# Helpmeet: Area Card

![Home Assistant Marketplace / HACS](https://img.shields.io/badge/Marketplace%20%2F%20HACS-Custom-41BDF5.svg?style=flat-square)
![GitHub Release](https://img.shields.io/github/v/release/Helpmeeters/area-card?style=flat-square)
![License: MIT](https://img.shields.io/github/license/Helpmeeters/area-card?style=flat-square)

A [Home Assistant Marketplace](https://www.home-assistant.io/integrations/marketplace/) / [HACS](https://hacs.xyz/) Lovelace plugin for Home Assistant areas and floors — **Area Card** shows an Area, **Floor Card** shows all Areas in a Floor, and **Floors Card** shows all Areas, organized by Floor.

**Floor Card**  
![Floor Card showing Areas, status dots, and pinned entities](https://raw.githubusercontent.com/Helpmeeters/area-card/main/docs/images/floor-card.png)

## Zero-Config Philosophy

Each card requires only the selection of an Area or Floor (or nothing at all for **Floors Card**). Area Card depends heavily on Area hygiene and imagery, so your dashboard stays as well-organized and beautiful as your Home Assistant. All customization happens directly in your dashboard.

## Features

- **Automatic Area Discovery & Full-Page Room View** — Pick an area and the card reads its name, icon, picture, and assigned entities. Tapping the Area Card (or any visible status dot) opens a deep-linkable `#area-<area_id>` full-page room view covering Home Assistant's app chrome, with a leading back button, room title and presence pill, header controls, and each section rendered as its own card in a centered 1-, 2-, or 3-column masonry layout (**Other Sensors** grouped by device; **Switches** and **Entries** as separate cards). Boolean helpers toggle from the row icon, the same way on/off lights do; the rest of the row opens more-info. Template binary sensors respect **Show as** Occupancy / Opening so they land in those sections instead of Helpers.
- **Adaptive Lighting** — Adaptive Lighting switches are swept out of **Switches** into one card per instance at the bottom of **Lights**: a Kelvin bar, live temperature and brightness, Color / Brightness / Sleep toggles with tooltips, and an expandable settings panel for min/max brightness, Kelvin range, and sleep settings. A light that has been manually overridden shows a crossed-out sun; clicking it releases the light back to Adaptive Lighting.
- **Status Dots & Tooltips** — Fixed-slot section dots (`lights`, `media`, `security`, `switches`, `openings`, `sensors`, `locks`, `vacuums`) with hover tooltips listing every row in that section, wrapping cleanly onto a second row on narrow cards. **Media** combines media players and satellites. **Security** combines alarms and cameras.
- **Unavailable Devices** — A red warning icon beside the room name on the Area Card and room page appears when an entity is `unavailable`. Hover, focus, or tap it to see the affected devices. Each device is listed once, and the warning clears automatically when all affected entities recover.
- **Alarm / Security Panels & Alarm.com Companions** — First-class `alarm_control_panel` support (automatically using the installed **Alarmo Card** for Alarmo panels, or our consolidated panel card with a 3-way `Disarmed / Home / Away` toggle, Recent Activity subtitle, compact warning/battery pills, inline `Stop Alarms` / `Clear Alarms In Memory` buttons, and a `⋯` entity menu so every absorbed entity's `more-info` popup remains one click away), plus status dot, tooltip, floor rollup, `While on` pinning, and Keypad cards without clutter or debug noise.
- **Subtitles & Presence Pill** — Compact subtitle with temperature and humidity readings, helper counts, and automation summaries, plus a presence pill (`Occupied`, light-inferred `Occupied?` with a lightbulb icon for rooms without occupancy sensors, recognized person name, relative last-seen, or `Clear`) on collapsed Area Cards and Floor headers with occupancy/lights tooltips.
- **Bermuda BLE Room Tracking** — When [Bermuda BLE Trilateration](https://github.com/agittins/bermuda) is installed in Home Assistant, tracked devices (watches, iPads, iPhones, laptops, tags, etc.) automatically appear in the Area Card for the room in which Bermuda currently locates them — as a compact device-icon pill next to the presence pill (with a live distance tooltip) and under **Occupancy → Located here** on the room page, without altering occupancy sensor rollups or badges.
- **Camera Detections** — Frigate detection count badges, recognized person identities, unreviewed review-queue badges, and active class tooltips overlaid on camera cards while keeping person occupancy linked to area presence.
- **Create & Group Helpers** — Empty Scenes / Scripts / Helpers / Automations collapse into bottom **Add** chips; non-empty creatable sections get a heading plus that opens Home Assistant's create flow. Compatible sections can suggest **Create group** / **Ignore** for ungrouped entities (admin, non-demo).
- **Edit Pencils** — Hover a manually created entity (automation, script, scene, group/template helper, and similar) to reveal a pencil that opens its HA editor page or entity Settings dialog.
- **Pinning, Card Backgrounds & Thermostat Cards** — Pin favorite entities under the area button (**Always** or **While on** with a 2-minute grace window), or pin secondary device sensors onto their singular primary entity's subtitle (**Pin to `<name>` chip**). Collapsed cards default to a live light-color averaging background (`Light tint`), with a separate **Card Background** selector in room-page edit mode (`Light tint`, `Area picture`, `Media: <name>`, or `Camera: <name>`), which also sets the room page background. Areas with thermostats also expose a **Thermostat Card** selector in room-page edit mode that surfaces installed climate cards (such as Temperate) alongside built-in options, with a collapsible **More cards** drawer for generic compatible cards.
- **Battery Overlay** — Toggleable per-area battery badges (**Off**, **Green**, **Yellow**, **Red**) supporting both numeric battery percentages and enum `battery_status` sensors (`Critical`/`Low`/`Medium`/`High`, hiding `None`), synced per user across browsers.
- **Floor & Floors Cards** — Collapsible **Floor Card** with presence, median climate, and the floor options menu on their own row under the floor name so every entity-type dot fits. A pin at the left of those dots is the default and shows pinned entities; clicking a dot shows that entity type on every area card (pinned or not), and clicking it again or the pin returns to pinned entities. The choice, the header options menu (**Areas when collapsed** stepper and **Sort by presence** toggle, falling back to recent light activity for rooms without occupancy sensors), and floor-wide dot alignment are synced per user across browsers — plus **Floors Card** to render every floor in registry order.

## Views

|                                                                                                                                                                                                                                                                                     |                                                                                                                                                                           |
| ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Area Card - Basic** ![Area Card — Basic](https://raw.githubusercontent.com/Helpmeeters/area-card/main/docs/images/area-card-basic.png) **Area Card - With Pins** ![Area Card — With Pins](https://raw.githubusercontent.com/Helpmeeters/area-card/main/docs/images/area-card.png) | **Room Page** ![Room Page showing status chips, section cards, and header controls](https://raw.githubusercontent.com/Helpmeeters/area-card/main/docs/images/area-popup.png) |

## Installation

### Marketplace / HACS (Recommended)

![Open your Home Assistant instance and open a repository inside the Home Assistant Community Store.](https://my.home-assistant.io/badges/hacs_repository.svg)

*(This link opens **Marketplace** on Home Assistant 2026.11+ and **HACS** on earlier versions.)*

#### Home Assistant Marketplace (2026.11+)

1. Go to **Settings → Marketplace**.
2. In the upper-right corner, select **Add from link**.
3. Enter `https://github.com/Helpmeeters/area-card` and select **Add** (if prompted for type, choose **Dashboard**).
4. Open **Helpmeet: Area Card** in the list and select **Install**.

#### HACS (2026.10 and earlier)

1. Open **HACS** in Home Assistant.
2. Click the three-dot menu in the top right and select **Custom repositories**.
3. Enter `https://github.com/Helpmeeters/area-card` and select **Dashboard** (or **Lovelace**) as the category.
4. Click **Add**, then search for **Helpmeet: Area Card** and click **Download**.
5. Refresh your browser when prompted.

## Configuration

### Area Card (`custom:area-card`)

Add **Area Card** from the Home Assistant dashboard card picker and select an **Area**.

```yaml
type: custom:area-card
area: office_of_drew
```

| Option | Type | Required | Description |
| --- | --- | --- | --- |
| `type` | `string` | **Yes** | `custom:area-card` |
| `area` | `string` | **Yes** | Area ID from Home Assistant. |

### Floor Card (`custom:floor-card`)

Displays a collapsible floor header. The floor name and the full row of status dots (with a pin at the left of the dots) sit on the title row; the presence pill, median temperature/humidity, and floor options menu sit on the row below so the dots are not crowded off. The pin is selected by default and each area shows its pinned entities. Clicking a dot shows every entity of that type on each area card, whether or not it is pinned; clicking that dot again or the pin returns to pinned entities. That choice and the options menu (**Areas when collapsed** and **Sort by presence**) are persisted per user. One **Area Card** per area on that floor stays aligned by dot column. Add **Floor Card** from the card picker and select a **Floor**.

```yaml
type: custom:floor-card
floor: downstairs
```

| Option | Type | Required | Description |
| --- | --- | --- | --- |
| `type` | `string` | **Yes** | `custom:floor-card` |
| `floor` | `string` | **Yes** | Floor ID from Home Assistant. |

### Floors Card (`custom:floors-card`)

Renders one **Floor Card** for every floor in Home Assistant, in the floor registry's order, with median climate headers and per-floor options menus.

```yaml
type: custom:floors-card
```

| Option | Type | Required | Description |
| --- | --- | --- | --- |
| `type` | `string` | **Yes** | `custom:floors-card` |

## Advanced Configuration

### Hiding Sections (`area-card`)

Hide specific sections from both the collapsed card and the room page using **Hide sections** in the visual editor or `hide_sections` in YAML:

```yaml
type: custom:area-card
area: office_of_drew
hide_sections:
  - media
  - satellites
```

Valid `hide_sections` IDs: `climate`, `lights`, `media`, `cameras`, `switches`, `occupancy`, `openings`, `satellites`, `sensors`, `locks`, `alarms`, `vacuums`, `buttons`, `scenes`, `scripts`, `helpers`, `automations`.

### Demo Mode (`area-card`)

Enable **Demo** in the visual editor or set `demo: true` in YAML to preview the card using the built-in Demo Room without reading live Home Assistant entities (`area` can be omitted):

```yaml
type: custom:area-card
demo: true
```

| Option | Type | Required | Description |
| --- | --- | --- | --- |
| `hide_sections` | `list` | No | Section IDs to hide from both the collapsed card and the room page. |
| `demo` | `boolean` | No | Fill the card from the built-in Demo Room instead of live Home Assistant entities. |
| `show_bermuda` | `boolean` | No | Show Bermuda BLE Trilateration room-located devices when Bermuda is installed (default `true`). |
| `instance_id` | `string` | No | Optional card instance ID for scoping persisted per-user state (pins, background, battery filter, entity order, ignored group suggestions, and floor options). Auto-generated for new cards added from the card picker; when omitted in YAML, falls back to the dashboard/view path. Supported on `area-card`, `floor-card`, and `floors-card`. |

## Acknowledgments & Inspiration

- **[Advanced Room Card](https://github.com/Lawris/advanced-room-card)** by Lawris — inspiration for live light-color averaging backgrounds, presence badges, floor header median climate, and dynamic presence sorting with collapsed top-N areas.
- **[Bubble Card](https://github.com/Clooos/Bubble-Card)** by Clooos — vendored UI foundation.
- **[Mushroom](https://github.com/piitaya/lovelace-mushroom)** by piitaya — vendored entity and light cards.

## Bundled Dependencies

This card runs private, prefixed copies of:

- [Bubble Card](https://github.com/Clooos/Bubble-Card) v3.4.3 (MIT)
- [Mushroom](https://github.com/piitaya/lovelace-mushroom) v5.2.3 (Apache-2.0)

They are loaded from `vendor/` next to `area-card.js` (or from the same directory when installed via Marketplace / HACS) with prefixed custom element names (`area-card-bubble`, `area-card-mushroom-*`), so separate installs of Bubble Card or Mushroom never conflict and the card picker stays clean. License texts are in `LICENSES/`.

## Technical Reference

For section ordering, dot slot rules, entity classification, subtitle formatting, pinning, battery thresholds, camera backgrounds, and demo room details, see the [Technical Reference](docs/technical-reference.md).

## Contributing

Bug reports and pull requests are welcome. See [CONTRIBUTING.md](CONTRIBUTING.md) for the development setup and what to include in a bug report, and [SECURITY.md](SECURITY.md) for reporting vulnerabilities privately.

## Written with AI assistance

Much of this card's code, tests, and documentation was written with the help of AI coding assistants, then reviewed, tested, and directed by a human maintainer. If something looks wrong, please [open an issue](https://github.com/Helpmeeters/area-card/issues).

## License

[MIT](LICENSE). Area Card is part of Helpmeet, a family of Home Assistant integrations.
