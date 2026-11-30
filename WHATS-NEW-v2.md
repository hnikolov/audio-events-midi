# What's new in v2.0.0

Source material for the v2.0.0 release notes. Compared with v1.5.4.

v2.0.0 is a new mobile interface on the same engine (audio, markers, MIDI, storage, .aem files). Your library, markers, playsets and settings carry over unchanged.

## Layout and navigation

- One player at the bottom with a "now playing" bar (song title, playing indicator). Tapping the title restarts the song.
- The bottom tab bar is gone: a playlist / markers toggle in the song bar switches views. Swiping left or right still works.
- Section headers for the playlist and the marker set: icon, name, count and +. The marker header takes the colour of the device its markers go to.
- Symmetric top bar: settings, Connect, theme.
- Taller list rows with a second line: song length and marker count for songs.
- A left bar marks the current song and the current marker.
- Helpful empty states. "Events" is now called "Markers".
- Every menu is a bottom sheet with icon-and-text rows; Delete is separated and red.
- The app's own name and confirm panels replace the browser's dialogs. Short messages appear as a toast, long ones (for example songs skipped in an import) in a panel.
- On-screen keyboard: panels and text fields stay above it, and the player folds away while you type.

## Player and progress bar

- Captions under the bottom-row buttons (Speed, Once / Loop / Queue, A–B, Sound, Stop), each showing its state. Speed shows the rate when it is not 1.00×; Sound is green while the volume is Auto.
- Larger Previous / Next, new ±10 s icons and a big Play button.
- A 44 px scrub area with a visible thumb and a time bubble while dragging.
- Tap the song length (right of the progress bar) to see the time remaining instead.
- One marker lane per connected device, in that device's colour: up to 6 devices, above, below and inside the bar. Passed ticks are dimmer.
- Loop panel:
  - An amber tray with A and B time pills and a small on/off switch.
  - The A–B button stays amber while a loop exists, even when the panel is closed.
  - Tapping inside the loop band seeks there.
- The Connect button flashes in the colour of the device that received a preset, and only when the send really succeeded.

## Markers

- + while playing adds a marker at once, with the preset that is active at that moment. The new row lights up briefly.
- + while stopped opens the marker editor at the playhead.
- New marker editor:
  - ±0.1 s nudges and "Use playhead".
  - A preset stepper that sends the preset to the amp as you step.
  - Chips for the presets already used in the set.
  - Preset names as on the device, for example P45 or U26-1.
- Edit markers mode, from the marker-set menu: every row becomes an inline editor (time, preset, label, delete).
- Undo after deleting a marker. How long it stays (Off, 3, 5 or 10 s) is set in Settings.
- Marker-set sheet: each set shows the device its markers go to. The assign list shows connected devices with a colour dot and marks a device another set already uses ("used by …"). "Any device" is renamed "Any unassigned device".

## Songs and playsets

- One + to add audio files, import a shared song or import a playset.
- New / edit playset: a name and one checklist of all songs, with Select all.
- Add to playset, from a song's menu: tick the playsets the song belongs to.
- Edit songs mode, from the playlist menu:
  - Tick boxes, and rename in place.
  - Add to…, Remove (with Undo), Share, Export, and Delete (asks first).
  - Playback keeps going while you edit.
- Queue stops after the playset's last song instead of starting over.
- Pause between songs (Off, 2, 5 or 10 s), for Queue and for Loop:
  - The song waits at 0:00 with an amber countdown. Play / pause freezes it; tap the countdown to start now.
  - Seeking (scrub, ±10 s, a marker) ends the pause and plays from there.
  - The song's first preset is sent during the pause, so the amp is ready when the music starts.

## Sound and speed

- EQ and Volume:
  - A response curve above the faders.
  - An Auto / Manual button for the song's volume.
  - Tap a value to reset it (0 for EQ, 1.00 for volume).
  - A second tap on a preset gives its stronger version ("Bass+"); tapping again goes back.
- Speed and Pitch: names the song, adds a 2.00× chip, and shows the pitch signs as drawn icons.

## MIDI devices

- Preset browser as a tall sheet. The device name is a dropdown when several devices are connected, and no device family's page needs scrolling.
- A "Supported MIDI devices" sheet, grouped by vendor, showing the preset range or "Connected" for each model.

## Settings and themes

- A Vintage theme pair (amp-panel dark, botanical light) alongside Studio. The header button switches dark and light within the chosen pair.
- Grouped settings with switches and section lines. The export / import options say in plain words what they do.

## Fixes (data safety and reliability)

- Marker presets were rewritten to the range of whichever device happened to be connected. For example, a Pocket Amp P45 became 7 while only a NUX was connected.
- A bank + program pair (GT-100, Zoom) could interleave with another send and select the wrong preset, and a marker could be sent twice.
- Share song always failed.
- Renaming a song lost its loudness level and manual volume; deleting a song left its settings behind.
- Renaming a song to the name of another song overwrote that song.
- Pressing Esc on the USB output picker locked the Connect button until a reload.
- Unplugging a USB device was not noticed.
- Bluetooth "Disconnected" messages multiplied with each reconnect.
- A Bluetooth link was left open when set-up failed.
- Tapping two songs quickly could leave the wrong one loaded.

## Under the hood

- About 40% smaller: 9,792 → 5,837 lines.
- An automated browser test suite (`tests/`, 90 tests) covers the features above and every fix.
- New storage keys, all ignored by v1.5:
  - `audio_undo_seconds_v1`, `audio_song_gap_v1` and `ui-theme-pair`: the new settings.
  - `audio_duration_map_v1`: song lengths, read once per song in the background.
- Everything v1.5 stored is read and written unchanged.
