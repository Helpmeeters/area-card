# Technical Reference

This document specifies how **Helpmeet: Area Card** discovers Home Assistant entities, formats dots and subtitles, renders room pages, and persists per-user settings. Contributors should read this before changing `src/sections.ts`, `src/rollups.ts`, or `src/popup-cards.ts`.

## Element Registration

- `custom:area-card` — Area Card
- `custom:floor-card` — Floor Card
- `custom:floors-card` — Floors Card

All three cards ship in one bundle (`area-card.js`), alongside prefixed vendor bundles `area-card-bubble.js` (`area-card-bubble`) and `area-card-mushroom.js` (`area-card-mushroom-*`).

## Area Card

### Area Metadata & Pictures

- Reads the area name, icon, and picture from Home Assistant's area registry, and opens a full-bleed `#area-<area_id>` room page filled from entities assigned to that area.
- The room page uses the selected background (`Area picture`, `Media artwork`, or `Camera` still) when a picture is active, fitted to the page width at the top (no separate hero photo band).
- By default, the collapsed button and room page use a live light-color averaging background (`Light tint`). When configured to use `Area picture`, `Media artwork`, or a `Camera` background, that background applies to the collapsed button (or to the cluster behind pinned rows when pinned rows are showing, giving pinned rows a semi-opaque dark surface) as well as the room page.

### Presence Pill & Bermuda BLE Located Devices

- Collapsed Area Cards display a presence pill next to the room name derived from `sections.occupancy` (replacing the `occupancy` dot):
  - Shows **`Occupied`** when any occupancy sensor in the area is active.
  - Otherwise shows a **relative last-seen** timestamp (e.g., `5m ago`, `2h ago`) based on the most recent occupancy state change, or **`Clear`** when sensors exist without a recorded timestamp.
  - When an area has no occupancy sensors but has a light currently on, shows an **`Occupied?`** pill with a small lightbulb icon (`mdi:lightbulb`), whose hover/focus tooltip shows the `Lights` section.
  - Omitted when the area has no occupancy sensors and no light currently on, or when `occupancy` is listed in `hide_sections`.
  - Hovering or focusing the presence pill shows the `Occupancy` section tooltip (heading and every occupancy row from the room page, plus recognized Frigate identities if present), or the `Lights` section tooltip for a light-inferred `Occupied?` pill.
- When **Bermuda BLE Trilateration** is installed/present in Home Assistant (`platform: bermuda`, `device_class: bermuda__custom_device_class`, or Bermuda `device_tracker.*`), tracked devices currently located in the area (matched via `area_id`, `area_name`, tracker `area`, or area sensor state; deduplicated per device preferring the area sensor over the diagnostic `device_tracker` and excluding floor/global/diagnostic sensors) appear automatically:
  - **Collapsed Area Card**: renders a compact blue device-icon pill (`.area-card-bermuda-pill`) right next to the presence pill (or next to the room name when no presence pill is shown), using semantic icons inferred from the device name (`mdi:watch`, `mdi:tablet`, `mdi:cellphone`, `mdi:laptop`, `mdi:headphones`, `mdi:tag-outline`, `mdi:key-variant`, `mdi:paw`, etc., falling back to `mdi:bluetooth`) and capping at 3 icons + `+N` when more than 4 devices are present. Hovering or focusing the pill shows a **`Located here`** tooltip listing each device and its formatted distance.
  - **Interaction with Occupancy Badges**: Bermuda-located devices never overwrite or fabricate the `Occupied` / `Occupied?` / `Clear` / last-seen badge or binary occupancy rollup counts (so a stationary device like a charging iPad never falsely marks an empty room `Occupied`), and the presence pill tooltip stays focused on occupancy sensors without duplicating Bermuda cards.
  - **Room Page**: listed under **Occupancy** beneath a **`Located here`** group subheading (each row shows the device icon, cleaned name, live distance or `Located here`, and opens `more-info` on tap), plus a **`<N> Located`** status chip.
  - **Configuration**: enabled automatically when Bermuda is present; hidden when `occupancy` is in `hide_sections` or when `show_bermuda: false` is set in YAML.

### Unavailable Areas

- A red `mdi:alert-circle` beside the room name on both the collapsed card and room page flags even a single entity in the `unavailable` state. Hovering, focusing, or tapping it opens a live, alphabetical list of affected devices. The list groups by device ID and prefers the user-assigned device name, then the device name, falling back to the entity name or ID for unnamed or standalone entities.
- The warning uses the entity's area assignment before its device's area. Hidden or disabled registry entries, rows in hidden sections, Bermuda tracking entities, missing states, and `unknown` states do not trigger it. It is independent of whole-room dimming.
- When an area has device entities and every one of them is unavailable, the collapsed button uses the same half-opacity treatment as a Bubble button whose entity is unavailable, and stays on screen.
- Input booleans, input selects, input buttons, timers, and template helpers that are not device entities are ignored when checking availability.
- An area with no device entities, or with at least one available device entity, stays at full opacity.
- An automation that cannot trigger because every trigger depends on an unavailable device does not count as an available entity.

## Sections & Dot Slots

Valid section IDs:

`climate`, `lights`, `media`, `security`, `switches`, `occupancy`, `openings`, `sensors`, `locks`, `vacuums`, `buttons`, `scenes`, `scripts`, `helpers`, `automations`

`media` holds media players and satellites. `security` holds alarm panels (and Alarm.com companions) and cameras. `hide_sections` still accepts `cameras`, `alarms`, and `satellites` to hide only that part. `security` hides cameras and alarms together. `media` hides players and satellites together.

### `hide_sections`

- Sections listed in `hide_sections` are removed from both the collapsed card and the room page.
- A hidden section is fully removed — not left as an invisible spacer — so the dot row is only as wide as the visible sections.
- `climate`, `buttons`, `scenes`, `scripts`, `helpers`, and `automations` are valid `hide_sections` IDs:
  - Hiding `climate` removes its text from the subtitle and the room page section card.
  - Hiding `buttons`, `scenes`, or `scripts` removes that section card from the room page.
  - Hiding `helpers` removes that count from the subtitle and the room page section card.
  - Hiding `automations` removes that piece from the subtitle and the room page section card.
  - None of those six change the dot-row width.
- Hiding `sensors`, `locks`, `security`, or `vacuums` removes both that dot and the room page section card. Hiding `cameras` or `alarms` removes only that part of Security. Hiding `satellites` removes only satellites from Media.

### Collapsed Dot Row

The collapsed button keeps one 15px dot slot for every section except `climate`, `occupancy`, `buttons`, `scenes`, `scripts`, `helpers`, and `automations`, in fixed order so stacked rooms line up:

1. `lights`
2. `media` (media players and satellites)
3. `security` (alarms and cameras)
4. `switches`
5. `openings`
6. `sensors`
7. `locks`
8. `vacuums`

Each dot slot renders in one of three states:

- **Filled with icon**: when the section is active.
- **Hollow ring with icon**: when the section is present in the area (or floor) but nothing is active.
- **Hollow ring without icon**: when the section is absent (unless hidden via `hide_sections` or floor-wide hiding, in which case the slot is omitted).

Active criteria per dotted section:

- **Media** (`media`): filled when a media player is `on`, `playing`, `paused`, or `buffering`, or a satellite's alarm (or companion LED, when the alarm is not on) is `on`. Hollow ring when players or satellites are present and idle. Invisible when the area has neither.
- **Security** (`security`): filled when a camera is `recording` or `streaming`, or an `alarm_control_panel` is not `disarmed`, `unavailable`, or `unknown`. Hollow ring when cameras or panels are present but idle, or when only companion alarm system/keypad devices are present. Invisible when the area has neither cameras nor alarm devices. The status chip keeps the two counts separate, such as `Security 1/1 Armed, 0/2 On`.
- **Other Sensors** (`sensors`): filled when any binary sensor in that section is `on`; hollow ring when present and no binary sensor is `on`; invisible when absent.
- **Locks** (`locks`): filled when any lock is not `locked`, `unavailable`, or `unknown`.
- **Vacuums** (`vacuums`): filled when a vacuum is `cleaning`, `returning`, or `on`.

Responsive layout on narrow cards:

- When the room name plus its presence and Bermuda pills will not fit beside the icon bank on one line, the collapsed button expands to a second row and moves the dot bank underneath the title row (aligned to the same right column as single-row cards on a Floor Card, or falling back to the right edge if keeping the floor-chevron offset would overflow the card width).
- When every dot slot on a room is invisible (no visible dots to display), the dot bank collapses instead of reserving empty space or adding a blank second row.

### Dot Tooltips

- Hovering or focusing a collapsed area-card dot shows a tooltip with that section's heading and every row from the room page section, in the same order.
- The tooltip opens centered below the dot, and moves above or inward from either side when it would leave the screen.

## Subtitles

The collapsed button shows a single subtitle line under the room name when any of the following are present (otherwise no subtitle is shown):

1. **Climate**: shows each temperature (`mdi:thermometer`) and humidity (`mdi:water-percent`) sensor icon followed by its formatted state, separated by ` · ` (hovering or focusing shows the full sensor name and value in a tooltip). Thermostats, humidifiers, water heaters, and other environment readings stay off this line.
2. **Helpers**: on/off helpers read `X/Y` followed by the helpers cog icon (tooltip shows `Helpers X/Y On`). (Helper selects and timers stay out of this count.)
3. **Automations**: reads `X/Y` followed by the automations flash icon (tooltip shows the full automation summary).
   - A disabled automation count is appended with `+` and the disabled count struck through: e.g. 1 on, 1 off, 3 disabled reads `1/2+` with `3` struck, then the automations icon; 1 disabled and none on/off reads `0/0+` with `1` struck, then the automations icon. A zero disabled count omits `+0`.

Separators:

- Climate text and the counts piece are separated by ` · `.
- When both helpers and automations counts are present, they follow the climate text as one piece separated by a comma: `1/3` (helpers icon), then `2/3` (automations icon).

## Room Page Structure & Section Rules

The collapsed button and the room page are the same card. Tapping the button or a visible dot navigates to `#area-<area_id>` and opens a full-bleed room page (`position: fixed; inset: 0`, covering Home Assistant's app chrome with its own scroll container and `role="region"` semantics; browser-back and deep links work via the `#area-<area_id>` hash).

Each non-empty section renders as its own card (`custom:area-card-section-card`) in a centered, responsive column layout (1 column below `840px`, 2 columns at `840px–1239px`, and 3 columns at `1240px` and above; capped to the number of cards so sparse rooms remain centered), packing cards shortest-column-first from `POPUP_SECTION_ORDER` (`status`, `climate`, `lights`, `media`, `security`, `switches`, `occupancy`, `openings`, `sensors`, `locks`, `vacuums`, `buttons`, `scenes`, `scripts`, `helpers`, `automations`) so tall cards naturally sit beside multiple stacked short cards without row-height dead space:

- **Full-width bands (12 columns)**: `status` (summary strip across the top of the page) and `security` when it shows more than one camera (those cameras sit side-by-side on wide viewports; alarm panels in the same card stay full width).
- **Column cards**: `security` with one camera or none, and all other sections, flow into the centered 1/2/3-column masonry stack. **Switches** and **Entries** (`openings`) remain separate cards. **Media** is one card (players, then satellites). **Security** is one card (alarms, then cameras).
- Inside each section card, half-width row pairing (`pairHalfWidthCards` and `grid_options.columns: 6`) continues to place two compact rows side-by-side in a 12-column inner grid.
- Empty sections stay off the room page, except empty creatable sections (`scenes`, `scripts`, `helpers`, `automations`), which collapse into a bottom **Add** chip row (see Section Create Actions).

### Status Section

- Heading uses a list icon.
- Lists rollups for active/total counts, such as `Lights 1/4 On`, `Media 1/2 On`, `Security 1/1 Armed, 1/2 On`, `Other Sensors 1/2 On`, `Locks 1/2 Unlocked`, `Vacuums 1/2 Cleaning`.
- Automations status chip reads `Automations 2/3 on, 0 disabled`, or `Automations 1 disabled` when none are on or off. Disabled automations are not part of the fraction.

### Section Headings & Entity Rules

Each section card heading uses its section icon to the left of the title.

- **Climate**: lists temperature and humidity sensors, thermostats, humidifiers, water heaters, and extra environment readings (illuminance, carbon dioxide, carbon monoxide, particulate matter, air quality, volatile organic compounds, moisture, and standalone pressure). Temperature sensors on the same device as a `climate.*` thermostat are omitted from the room's Climate section and collapsed subtitle (since thermostat cards already display the thermostat's temperature), while remaining available for the floor header's median temperature; same-device humidity sensors stay listed. Sensor rows and water heaters are entity cards; thermostats default to the bundled Mushroom climate card (configurable per card instance via **Thermostat Card** in room-page edit mode); humidifiers use the humidifier card with target humidity control. Default thermostats and humidifiers toggle from the icon while the rest of the row opens more-info.
- **Lights**: all lights (both on/off and dimmable/color/light-group rows) toggle from the icon while the rest of the row opens more-info; dimmable lights keep the Mushroom light card controls. A `switch.*_led` on the same device renders as a dot on the right of that light and toggles only the LED. A light (or a member of a light group) listed in an Adaptive Lighting switch's `manual_control`, `manual_control_brightness`, or `manual_control_color` shows a crossed-out sun (`mdi:weather-sunny-off`); clicking it calls `adaptive_lighting.set_manual_control` with `manual_control: false` to release that light. Adaptive Lighting switches (`platform: adaptive_lighting`, or `switch.adaptive_lighting_*`) are swept out of **Switches** and grouped by Adaptive Lighting device into one full-width Adaptive Lighting card per instance at the bottom of **Lights**. Each card shows a Kelvin gradient bar (current `color_temp_kelvin` tick), live Kelvin/brightness readout, a main on/off control, Color / Brightness / Sleep companion toggles with tooltips, and an expandable settings panel (`adaptive_lighting.change_switch_settings`) for min/max brightness, min/max color temp, sleep brightness/color temp, and reset to configuration defaults.
- **Switches & Covers**: switches and `cover.*` openings toggle from the icon while the rest of the row opens more-info.
- **Media**: media players, then satellites, on one card.
  - When the installed Kiosk Satellite Card is loaded, a satellite with a device renders as `custom:kiosk-satellite-card` with `device` set to the satellite device (the old `kiosk-redisplay` name and locally served builds are left unused).
  - `assist_satellite.<name>_assist_satellite` pairs with `media_player.<name>` (even if the player has no area). That player appears under **Media** when Kiosk Satellite Card is not loaded or the satellite has no device. When Kiosk Satellite Card is loaded and showing Now Playing, the paired player is omitted from the player rows (Now Playing remains shown while idle, off, unknown, or unavailable).
  - When **Helpmeet: Bermuda Music** (`custom:bermuda-music-card`) is installed, `media_player` entities backed by Bermuda Music (`platform: bermuda_music`, device model `Bermuda Music`, or `room_allocations` attribute) render using `custom:bermuda-music-card` instead of `media-control` (falling back to `media-control` when Bermuda Music Card is not installed).
- **Security**: alarm panels and companions first, then cameras. Each camera renders as a `picture-entity` card with `camera_view: auto`, showing its picture rather than only its name; tapping opens more-info.
- **Other Sensors, Locks, Vacuums**: follow Security in that order. An Other Sensors row is an entity card (non-climate `sensor.*` and non-opening/occupancy `binary_sensor.*` entities), grouped by device under a device subheading when assigned to a named device. Lock and vacuum rows are full width. Alarm rows live in **Security** and are full width.
- **Alarms & Companions**: each `alarm_control_panel` renders as a compact full-width `area-card-alarm-panel` card that absorbs the panel's own trouble sensors and related Alarm.com Security System hub entities (Recent Activity as the clickable subtitle, active trouble/battery/warning alerts as compact header pills combining `sensor_low_battery` with `low_battery_count` devices without duplication, a compact 3-way `Disarmed / Home / Away` segmented mode control derived from `supported_features`, and compact `Stop Alarms` / `Clear Alarms In Memory` action buttons on the same control row). When **Alarmo Card** (`custom:alarmo-card`) is installed, `alarm_control_panel` entities backed by the Alarmo integration (`platform: alarmo` or device model `Alarmo`) render using `custom:alarmo-card` instead of `area-card-alarm-panel` (falling back to `area-card-alarm-panel` when Alarmo Card is not installed). Every absorbed entity remains reachable for its individual `more-info` popup — directly via tapping the panel icon/title, Recent Activity subtitle, or warning pills, long-pressing or right-clicking action buttons, or via the header `⋯` entity menu. Orphan Security System hubs without a panel in the same area fall back to standalone cards, Keypad devices render underneath (omitting `None` battery status and debug buttons), and active trouble alerts also surface an `Alarm Alerts` chip in **Status**.
- **Buttons, Scenes, Scripts**: follow Vacuums, before Helpers. Tapping a button or input button presses it (holding opens more-info). Tapping a scene or script turns it on.
- **Helpers & Automations**:
  - `input_boolean` helpers toggle from the icon while the rest of the row opens more-info.
  - Template entities normally stay under **Helpers**, except a template `binary_sensor` whose **Show as** / `device_class` is occupancy (or motion/presence) goes under **Occupancy**, and opening/door/window/garage/etc. goes under **Entries**.
  - Automations assigned to the area, and automations whose name contains the room name, are listed under **Automations**.
  - An automation is **Disabled** when every trigger depends on an unavailable device (time, sun, or other triggers that can still fire keep it enabled). Disabled automations stay in the list, show `Disabled`, and do not count as on.
- **Edit pencils** (admin users, non-demo, normal view only — hidden while the room page is in UI edit mode):
  - Manually created entities show a right-floated pencil that appears on row hover (always visible on touch devices without hover).
  - Automations with a UI editor id, scripts, and scenes with a UI editor id open their full HA editor page (`/config/automation/edit/<id>`, `/config/script/edit/<id>`, `/config/scene/edit/<id>`).
  - UI helpers and other manually created virtual entities without a `device_id` (groups, templates, thresholds, `input_*`, timers, etc.) open the entity **Settings** dialog via `hass-more-info` with `view: "settings"` (there is no dedicated Settings URL).
  - Device-backed entities and YAML-only automations/scenes without an id omit the pencil.

### Section Create Actions

For admin users in non-demo mode (and while the room page is not in edit mode), creatable sections expose Home Assistant create flows:

- **Creatable sections**: `scenes`, `scripts`, `helpers`, and `automations`.
- **Non-empty creatable sections**: a right-floated circled plus (`mdi:plus-circle-outline`) on the section heading opens that section's create page or dialog.
- **Empty creatable sections**: instead of empty headings, those sections collapse into one wrapping bottom row of **Add** chips (`Scene`, `Script`, `Helper`, `Automation`), so several empty sections still share a single row.
- Sections listed in the card's `hide_sections` are omitted from both heading buttons and bottom chips. Floor-wide hiding does not include creatable sections, so empty Scene / Script / Helper / Automation Add chips still appear on every area of the floor.
- Navigation targets:
  - Scenes → `/config/scene/edit/new`
  - Scripts → `/config/script/edit/new`
  - Helpers → `/config/helpers?historyBack=1&area=<area_id>` (opens the helper create dialog)
  - Automations → `/config/automation/edit/new`
- After navigation, the card best-effort prepopulates the Area on the editor/dialog when Home Assistant's current frontend internals allow it; if those internals change, the action still lands on the standard create flow.

### Helper Group Suggestions

- For admin users in non-demo mode, sections that map cleanly to a Home Assistant Group helper surface **`Create group`** and **`Ignore`** actions in the section title whenever at least two non-group entities of the same target domain are not yet members of a related area helper group:
  - **Lights** (`light` group), **Occupancy** (`binary_sensor` group with `device_class: occupancy`), **Switches** (`switch` group), **Entries** (`binary_sensor` group with common opening `device_class` or `cover` group), **Media players** (`media_player` group), and **Locks** (`lock` group).
- Clicking **`Create group`** opens an inline name / `Hide members` / **Save** / **Cancel** bar under the section heading and places a checkbox next to each compatible entity in that section, pre-checking the suggested ungrouped items.
- Saving creates the Home Assistant `group` helper via the config entry flow and assigns the resulting entity to the area (plus `device_class` for Occupancy / Entries binary sensor groups).
- Clicking **`Ignore`** persists a per-card-instance, per-user fingerprint of the section's entities and related helper groups (`area-card-group-ignore:<area_id>@<instance_id>`) so the suggestion stays hidden until the section's entities or related helper groups/memberships change.

### Row Width & Room-Name Stripping

- Entity titles on the room page (including camera titles) drop a leading room name.
- A row sits at half width inside its section card when its title and longest state line both fit beside the icon, so two rows (such as two lights) can share a line. A light's LED dot counts against that fit. Edit pencils overlay on hover and do not change half-row width.
- Status chips, section headings, media players, Kiosk Satellite Cards, cameras, locks, and vacuums stay full width inside their section card. When Security shows more than one camera, those camera cells share the card two-up on wide viewports.
- The room page header and collapsed button keep the full room name.

## Room Page Header, Battery, Pinning & Camera Backgrounds

- The room page header bar sits pinned at the top of the page (no fill on the room title) with:
  - **Back button** (`mdi:arrow-left`) at the leading edge of the header to return to the dashboard.
  - **Room icon**, **full room name**, and **presence pill** (mirroring the area's occupancy / light-inferred / recognized identity badge).
  - Existing header actions on the right, to the left of close (`×`):
  1. **Battery icon** (left of pencil): opens a menu of **Off**, **Green**, **Yellow**, and **Red**.
     - **Off** (default): shows no battery percentages.
     - **Green**: shows percentages on every row that has a battery (green `>= 70%`, yellow `30%–69%`, red `< 30%`).
     - **Yellow**: hides green percentages.
     - **Red**: hides green and yellow percentages (only red remains).
     - Battery source is the `battery` device-class sensor on that row's device, the row's own `battery_level` attribute, or an enum `battery_status` sensor (`Critical`/`Low` = red, `Medium` = yellow, `High` = green, `None` hidden) when no numeric battery sensor is present.
     - Stored per card instance for the Home Assistant user across browsers.
  2. **Pencil icon** (left of gear): toggles edit mode, exposing:
     - **Card Background** selector (per-card-instance setting, persisted per Home Assistant user across browsers):
       - **`Light tint`** *(default)*: live light-color averaging background on the collapsed card.
       - **`Area picture`**: uses the area's registry picture as the collapsed card background.
       - **`Media: <name>`** *(one option per media player in the area)*: uses that media player's current artwork (`entity_picture`) while `playing`, `buffering`, `on`, `paused`, or `idle`, falling back to the area picture when off or when no artwork is available.
       - **`Camera: <name>`**: replaces the collapsed card background with that camera's muted, autoplaying, cover-cropped live video (no play button). The still stays visible until a frame renders; the area picture stays if the camera has no stream or playback fails. The room page uses the camera still (falling back to the area picture).
     - **Thermostat Card** selector *(shown when the area has at least one `climate.*` entity; per-card-instance setting persisted per Home Assistant user across browsers)*:
       - Lists strongest thermostat-specific hits first: **`Mushroom Climate (default)`**, installed custom climate cards discovered naturally via `getConfigForm()` (`selector.entity` domain/filter for `climate`) or `getStubConfig()` climate probing (supporting both `entity` and `entities: [{ entity }]` / `entities: [entity]` shapes, e.g. `Temperate`), plus built-in **`Thermostat`** and bundled **`Bubble Climate`**.
       - A collapsible **`More cards (N)`** toggle reveals looser compatible options (built-in `Tile` and `Entity`, plus installed custom cards that accept any entity including `climate.*`).
       - Applies to thermostats both inside the **Climate** section and when pinned on the collapsed card.
- **Pin menu button** on each entity row with three options (**Hidden**, **Always**, **While on** — each showing its icon and title), plus a fourth **`Pin to <name> chip`** option on **Other Sensors** rows whose device has a single primary-section entity:
  - **Always**: keeps the row pinned under the collapsed area button.
  - **While on**: shows the row only while that entity is on or playing, and for 2 minutes after it stops (a reload clears the 2-minute grace).
  - **Pin to `<name>` chip**: moves that sensor's reading into the primary entity's subtitle (and removes it from **Other Sensors** when not editing).
  - Choices are stored per Home Assistant user and follow the user across browsers.
  3. **Gear icon** (left of close): opens the area's settings page (`/config/areas/area/<area_id>`).

## Floor Card & Floors Card

### Floor Card (`custom:floor-card`)

- Collapsible floor header in two rows. The title row has the floor name, floor registry icon (omitted if none), a flexible rule, a **pin**, the entity-type dots, and the collapse control. The second row, aligned under the name, has the **presence pill** (rolled up across the floor's occupancy sensors, with an `Occupancy X/Y On` tooltip), **median climate** (median temperature and humidity across the floor's areas), and the floor options menu, so the dot battery keeps every slot.
- Clicking the header collapses or expands the card. Open/closed state is stored per Home Assistant user across browsers (defaults to expanded). The pin and the dots do not collapse the floor.
- When expanded, shows one Area Card per area assigned to the floor (including unavailable areas).
- **Floor options menu** (in the floor header, synced per Home Assistant user across browsers):
  - **Areas when collapsed**: `−` / `+` stepper (default `0`) to keep the top `N` areas (using the active sort order) visible beneath the collapsed header.
  - **Sort by presence**: toggle (default `On`) to order areas by current occupancy first, then most recent presence/last-seen, falling back to alphabetical order (`Off` sorts alphabetically). Areas without occupancy sensors use their lights as a secondary indicator (lights currently on, then when lights were most recently on).
- Header dots sit left of the collapse control and use the same slots as Area Cards (no `climate`, `occupancy`, `buttons`, `scenes`, `scripts`, `helpers`, or `automations` column). A dot is filled if any area on the floor has that section active, hollow if present anywhere on the floor, and invisible otherwise. Tooltips show aggregated counts (e.g., `Lights 3/12 On`).
- A **pin** sits at the left of that dot battery and is the default selection. While it is selected, each area card shows its pinned entities. Clicking another dot switches every area card on the floor to all entities of that type (the same rows as that section of the room page, including entities that are not pinned). Clicking the selected dot again, or the pin, returns to pinned entities. The selection is stored per floor card instance for the Home Assistant user across browsers.
- Area cards on the floor shift their dots left by the width of the collapse control so columns align. On narrow headers, the floor name ellipsizes so every dot slot stays on the title row.
- **Floor-wide section hiding**: sections absent on every area of the floor are hidden across all area cards on that floor so dot rows stay compact and aligned. Sections present on even one area stay visible on every area card of that floor. Creatable sections (`scenes`, `scripts`, `helpers`, `automations`) are not floor-hidden — they stay available for section create actions (heading `+` / bottom Add chips) even when every area on the floor currently has none.

### Floors Card (`custom:floors-card`)

- Renders one Floor Card for every floor in Home Assistant, in the floor registry's order, forwarding `sort_by_presence` (default `true`) and `collapsed_areas` (default `0`).
- A floor with no areas still shows its header.
- When Home Assistant has no floors, displays `"No floors"`.

## Card-Instance State Scoping & Legacy Migration

All per-user persisted settings live in Home Assistant frontend user data (`.storage/frontend.user_data_<user_id>`) and are scoped to each card instance via `@<instance_id>`:

- Area Card keys: `area-card-pinned:<area_id>@<instance_id>`, `area-card-background:<area_id>@<instance_id>`, `area-card-battery:<area_id>@<instance_id>`, `area-card-order:<area_id>@<instance_id>`, `area-card-group-ignore:<area_id>@<instance_id>`, and `area-card-thermostat-card:<area_id>@<instance_id>`.
- Floor Card keys: `area-card-floor-expanded:<floor_id>@<instance_id>`, `area-card-floor-collapsed-areas:<floor_id>@<instance_id>`, `area-card-floor-sort-presence:<floor_id>@<instance_id>`, and `area-card-floor-content:<floor_id>@<instance_id>` (`pinned`, or a dotted section id such as `lights`). Stored `cameras` and `alarms` read back as `security`. Stored `satellites` reads back as `media`.

Instance scope resolution:

- **Explicit `instance_id`**: New cards added from the Lovelace card picker receive a generated `instance_id` via `getStubConfig()`. A `floors-card` propagates its `instance_id` to its child `floor-card`s and grandchild `area-card`s; a `floor-card` propagates its `instance_id` to its child `area-card`s.
- **Fallback location scope**: Cards without an explicit `instance_id` derive a deterministic scope from `window.location.pathname` (`path:<pathname>`, with `:floor` for child areas of an unscoped `floor-card`, `:floors` for an unscoped `floors-card`, and `#2`/`#3` in DOM order when duplicate unscoped cards for the same target appear on the same view). Card editor previews do not shift live ordinals.
- **Room page hash deduplication**: When multiple live Area Cards for the same `area_id` are mounted on the same view, the first card in DOM order keeps `#area-<area_id>` and additional cards receive a suffixed hash (`#area-<area_id>-<suffix>`) so their room pages open independently.
- **Legacy migration**:
  - **Automatic runtime claim**: Pre-upgrade cards without an explicit `instance_id` (excluding demo, card previews, and `-local` dev builds) automatically copy any unclaimed legacy unscoped keys (`area-card-*:<id>`) into their instance-scoped keys once, recording the claim in `area-card-instance-migrations` so other dashboards start clean. Legacy keys are left intact for rollback safety.
  - **One-off dashboard migration script**: `scripts/migrate-instance-state.mjs` assigns explicit `instance_id`s to cards on a storage-mode dashboard (default `--dashboard dynamic-home` for Wonderwood) and migrates legacy unscoped (or runtime path-fallback) keys to `@<instance_id>`. Runs in `--dry-run` mode by default; pass `--apply` to save, and `--user-data-only` to migrate additional Home Assistant users.

## Demo Mode

Setting `demo: true` fills the card from a built-in Demo Room without reading Home Assistant areas, entities, or states (`area` can be omitted; `hide_sections` still applies):

- Named **Demo Room**, icon `mdi:home-assistant`, opens `#area-demo`, no area picture.
- Includes every section: temperature and humidity on the subtitle; thermostat, humidifier, water heater, and illuminance in Climate; one dimmable light on (with LED switch dot) and one on/off light off; one playing media player and one assist satellite in Media; one idle camera and one alarm panel in Security; one switch on and one off; occupancy on; door contact off (82% battery); smoke sensor on (41% battery); one unlocked lock (18% battery) and one locked lock (76% battery); one cleaning vacuum (55% battery); button, input button, scene, and script; helpers (input boolean on, input select, timer); two automations (one on, one off).
- Service calls and more-info actions on demo entities are no-ops; template rows take their visible title and state from the mock.
