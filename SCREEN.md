# Dexed: Bank + Preset screen

Branch `bank-preset-browser`. One page, first in Dexed's page list, replaces both the old **Presets** page and the **Choose Bank** page at the end.

Built as a module-drawn page you can enter (`type: "canvas"`, `as_page`, `enterable`, `page_first`). No Schwung changes needed.

## Page order

1. **Presets** (this screen)
2. **Main** (Output, Octave, Feedback, LFO Spd, LFO PMD, LFO AMD), same knobs as the old first page
3. Global, LFO, Pitch EG, Operators… as now
4. My Presets, Module (added by Schwung)

"Choose Bank" is gone.

## Rows view (what you land on)

```
┌ Dexed · Presets ──────────────┐
│ Bank            Dexed_01      │
│ Preset          SAY AGAIN     │
└───────────────────────────────┘
```

- **Bank:** file name of the loaded bank, without `.syx` and without its folder.
- **Preset:** name of the loaded preset.
- The row cursor is always shown (Schwung doesn't tell a module-drawn page whether it has been entered). The footer says which: **JOG PAGE / CLK ENTER** before, **JOG SEL / BACK OUT** inside. Before you enter, the jog changes page.
- **Click** enters. The jog then moves between the two rows (highlighted).
- **Click on Bank** opens the bank browser.
- **Click on Preset** opens the preset list.
- **Back** leaves the page.

The knobs do nothing on this page (see Notes). Main is one jog step away.

## Bank browser

```
┌ Dexed · Presets ──────────────┐
│ ..                            │
│ [Tim Conrady]          *      │
│ Dexed_01                      │
│ SynprezFM_01                  │
└───────────────────────────────┘
```

- Starts in the folder of the loaded bank, with the cursor on it.
- Folders first (`[name]`), then banks, natural sort (2 before 10), case ignored.
- `..` goes up a folder. Not shown in `banks/` itself.
- **`*`** at the right edge marks the loaded bank, and each folder on the way to it.
- **Jog** moves the cursor (stops at the ends).
- **Click a folder** opens it. **Click a bank** previews it: it loads (first preset playing) and its preset list opens. Nothing is kept until you click a preset there (see Preset list). Clicking the bank that is already loaded just opens its preset list.
- **Back** goes up one folder. In `banks/` itself it goes back to the rows view without changing anything.
- Banks load on click only, never while scrolling the folder list.
- Files that are not a 32-voice DX7 bank (4104 bytes) are not listed. Dot files are hidden.

## Preset list

```
┌ Dexed · Presets ──────────────┐
│ BRASS 1                *      │
│ SAY AGAIN                     │  ← cursor (highlighted)
│ STRINGS 3                     │
└───────────────────────────────┘
```

Opened two ways: from the **Preset** row (the loaded bank), or by clicking a bank in the bank browser (previewing that bank).

- The bank's 32 presets, numbered by position.
- Starts with the cursor on the playing preset (preset 1 when previewing a bank).
- **Jog** moves the cursor and **loads that preset so you hear it** (wraps at the ends, like the old Presets page).
- **`*`** marks the preset Back would put back, so it shows when the list was opened from the Preset row and not when previewing another bank.
- **Click** keeps the preset under the cursor (and the bank it is in) and goes back to the rows view.
- **Back** puts back the sound you had before, including any edits you'd made to it, and its bank. Then it returns to where the list was opened from:
  - opened from a bank in the bank browser: back to the bank browser, same folder, cursor on the bank you just tried, `*` back on the original bank;
  - opened from the Preset row: back to the rows view.
- Putting back another bank reloads it from the card, so there can be a short gap before it sounds.

## Drawing

- Schwung's 5x7 font, 9 px rows, selected row drawn inverted, values right-aligned. Matches Schwung's own lists.
- Long names are cut to fit.
- Up to 5 rows show at once; the list scrolls to keep the cursor visible.

## Saved patches

- Saved Schwung patches store the bank as its path inside `banks/` (e.g. `Tim Conrady/Brass1.syx`), plus the preset number and every edited parameter.
- Older patches stored only the file name. Those still load, because a bank directly in `banks/` has the same path as its name.
- If the saved bank is missing, the patch keeps its saved parameters and the bank stays as it was.

## Leaving the page another way

Shift+jog, or going to another screen, while previewing: whatever is playing (the previewed preset, and bank) stays loaded. Nothing is put back.

## Notes

- **Why the knobs are off on this page.** In List view, Schwung draws a canvas page that has knobs as an ordinary knob list instead of the module's drawing (`knobsAsList()` in `page_controller.mjs` doesn't exclude canvas pages). A level with no knobs avoids it. Worth reporting upstream; once fixed, the Main knobs could move onto this page.
- **Loading banks without audio glitches.** Every DSP call runs on the audio thread, where file reads are not allowed. A click on a bank sends its path to the DSP; a background thread reads the file; the next audio block swaps the 32 voices in. Restoring a saved patch while the module is being loaded (not on the audio thread) reads the file directly.
- **Who reads folders.** The screen's script lists folders itself (it runs in Schwung's UI process, not the audio thread). The DSP only loads the bank you pick and reports the 32 preset names.
- `snapshot` (`take` / `restore`) saves the current sound, edits included, before browsing, and puts it back on Back. Restoring a sound from another bank reloads that bank in the background without touching the sound.
- Old DSP params (`syx_bank_index`, `next_syx_bank`, `prev_syx_bank`, `bank_name`, `preset`) keep working for other screens and controllers.
