/* Tests for the app (../index.html). Run: open tests/index.html on localhost (see tests/README.md).
   Tests run in order and share one app instance; the "library" tests seed the songs the later ones use. */

const SONG_A = 'Blues in A.wav', SONG_B = 'Funk jam.wav', SONG_C = 'Ballad.wav';
const MARKERS_A = [{ time: 0, preset: 3, text: 'Intro' }, { time: 4, preset: 7, text: 'Verse' }, { time: 8, preset: 2, text: 'Solo' }, { time: 15, preset: 3, text: '' }];

const playAndWait = async (name) => {
    await app('playSong')(name);        // finished, so it cannot change state under a later test
    await until(() => app('currentFileName') === name && app('dur()') > 0, `${name} loaded`);
};
const seekTo = (t) => { app('audio').pause(); app('audio').currentTime = t; };
/* answer the app's own panel: a string is typed as the name, true confirms, false taps Cancel, null closes the panel */
async function answer(v) {
    await until(() => app('openName') === 'ask', 'the app asks');
    if (v === null) { tap('[data-act="close"]'); return; }
    if (typeof v === 'string') typeIn($('#askVal'), v);
    tap(v === false ? '#sheet [data-act="askno"]' : '#sheet [data-act="askok"]');
}

/* ================= storage compatibility: v2 reads the data v1.5 saved on the user's phone ================= */

test('storage keys and database name are unchanged from v1.5', () => {
    eq(app(`[EVENT_MAP_KEY, VOLUME_MAP_KEY, AB_LOOP_MAP_KEY, SPEED_MAP_KEY, EQ_MAP_KEY, UI_SETTINGS_KEY, PLAY_MODE_KEY,
        NORMALIZATION_MAP_KEY, AUTO_GAIN_ENABLED_STORAGE_KEY, MANUAL_OVERRIDE_MAP_KEY, ORDER_KEY, PLAYSET_STATE_KEY, DB_NAME, STORE_SONGS]`),
    ['audio_events_map_v1', 'audio_volume_map_v1', 'audio_ab_loop_map_v1', 'audio_speed_map_v1', 'audio_eq_map_v1', 'audio_ui_settings_v1',
        'audio_play_mode_v1', 'audio_normalization_map_v1', 'audio_auto_gain_enabled_v1', 'audio_manual_override_map_v1',
        'audio_playlist_order_v1', 'audio_playset_state_v1', 'AudioMasterDB_2026', 'songs'], 'keys');
});

/* ================= engine units ================= */

test('formatClock: m:ss.s and m:ss', () => {
    const f = app('formatClock');
    eq([f(0), f(5.04), f(65.25), f(600), f(-3), f(NaN)], ['0:00.0', '0:05.0', '1:05.3', '10:00.0', '0:00.0', '0:00.0'], 'one decimal');
    eq(f(125.9, 0), '2:06', 'no decimals');
});

test('preset names per device family', () => {
    const fmt = (fam, p) => app('getPresetFormatProfile')(fam).format(p);
    eq([fmt('gt-100', 1), fmt('gt-100', 101), fmt('gt-100', 400)], ['U01-1', 'U26-1', 'P50-4'], 'GT-100');
    eq([fmt('pocket-master', 50), fmt('pocket-master', 51), fmt('smart-box', 100)], ['P50', 'F01', 'F50'], 'Sonicake');
    eq([fmt('thr-ii', 3), fmt('nanocore', 5), fmt('zoom-g1-four', 5), fmt('pocket-amp', 7), fmt('nux', 9)], ['M3', '05', '10', 'P07', '7'], 'others');
});

test('preset ranges and family aliases', () => {
    eq(app('getPresetRangeForFamily')('zoom-g1-four'), { min: 10, max: 59 }, 'zoom');
    eq(app('getPresetRangeForFamily')('nux'), { min: 1, max: 7 }, 'nux');
    eq(app('getPresetRangeForFamily')(null), { min: 1, max: null }, 'unassigned');
    const n = app('normalizeAssignedFamily');
    eq([n('Pocket Master'), n('mighty plug'), n('LIVTRA Nanocore'), n('gt-100'), n(''), n(7)], ['pocket-master', 'nux', 'nanocore', 'gt-100', null, null], 'aliases');
});

test('loudness gain: silence, target, peak limit, clamp', () => {
    const g = (rms, peak) => +app('computeNormalizationGain')(rms, 0.12, peak).gain.toFixed(3);
    eq(g(0, 0), 1, 'silent track keeps unity gain');
    eq(g(0.06, 0.3), 2, 'quiet track is raised to the target');
    eq(g(0.06, 0.9), 1.089, 'peak limits the gain');
    eq(g(0.01, 0.05), 2, 'gain is clamped to 2');
    eq(g(1, 1), 0.25, 'gain is clamped to 0.25');
});

test('effective gain: Auto uses the analysed gain, Manual the stored volume', () => {
    const name = 'gain-test';
    app('saveJsonMap')(app('NORMALIZATION_MAP_KEY'), { [name]: { gain: 1.5 } });
    app('saveVolumeMap')({ [name]: 0.7 });
    const r = () => { const x = app('resolveEffectiveGain')(name); return [x.modeLabel, x.gain]; };
    app('saveAutoGainEnabled')(true);
    eq(r(), ['AUTO', 1.5], 'auto');
    app('setPerSongManualOverride')(name, true);
    eq(r(), ['MANUAL', 0.7], 'per-song manual');
    app('setPerSongManualOverride')(name, false);
    app('saveAutoGainEnabled')(false);
    eq(r(), ['MANUAL', 0.7], 'auto off in settings');
    app('saveAutoGainEnabled')(true);
});

test('marker data: legacy list becomes the default set', () => {
    const d = app('normalizeMarkerDataModel')([{ time: 2, preset: 4, text: 'x' }]);
    eq(d.activeId, 'default', 'active set');
    eq(d.sets.default.events.map((e) => [e.time, e.preset, e.text]), [[2, 4, 'x']], 'events');
});

test('playlist order: keeps order, drops missing songs, appends new ones', () => {
    app('savePlaylistOrder')(['b', 'gone', 'a']);
    eq(app('reconcileOrderWithSongs')([{ name: 'a' }, { name: 'b' }, { name: 'c' }]), ['b', 'a', 'c'], 'order');
    app('savePlaylistOrder')([]);
});

/* ================= library and playback (UI) ================= */

test('library: added songs are listed in the playlist view', async () => {
    await until(() => app('LIB.ready'), 'library');
    await app('putSongs')([wavFile(SONG_A, 20, 220), wavFile(SONG_B, 12, 330), wavFile(SONG_C, 10, 440)]);
    const map = app('loadJsonMap')(app('EVENT_MAP_KEY'));
    map[SONG_A] = { activeId: 'default', sets: { default: { name: 'Default Set', events: MARKERS_A, assignedFamily: null } } };
    app('saveJsonMap')(app('EVENT_MAP_KEY'), map);
    await app('renderPlaylist')();
    eq($$('#v-playlist .row .t1').map((e) => e.textContent), [SONG_C, SONG_A, SONG_B], 'new songs arrive sorted by name');
    app('savePlaylistOrder')([SONG_A, SONG_B, SONG_C]);
    await app('renderPlaylist')();
    eq($$('#v-playlist .row .t1').map((e) => e.textContent), [SONG_A, SONG_B, SONG_C], 'saved order is used');
    eq($('#v-playlist .count').textContent, '3 songs', 'count');
    ok($$('#v-playlist .row .t2')[0].textContent.endsWith('4 markers'), 'marker count');
});

test('playlists: playset create, add, rename, remove, delete', () => {
    const id = app('createPlayset')('Gig', [SONG_A, 'not in library']);
    ok(id, 'created');
    eq(app('createPlayset')('Gig'), null, 'duplicate name is refused');
    eq(app('getSongsForList')(id), [SONG_A], 'only library songs are kept');
    ok(app('addSongToPlayset')(id, SONG_C), 'add');
    app('renameSongReferencesInPlaysets')(SONG_C, 'renamed');
    eq(app('getSongsForList')(id), [SONG_A, 'renamed'], 'rename follows');
    app('removeSongReferencesFromPlaysets')('renamed');
    eq(app('getSongsForList')(id), [SONG_A], 'removed');
    app('setSelectedListId')(id);
    ok(app('deletePlayset')(id), 'delete');
    eq(app('getSelectedListId()'), app('ALL_SONGS_LIST_ID'), 'selection falls back to All songs');
});

test('tapping a song loads it: title, current row, markers view', async () => {
    tap($$('#v-playlist .row')[0]);
    await until(() => app('currentFileName') === SONG_A && app('dur()') > 0, 'song loaded');
    eq($('#npTitle').textContent, SONG_A, 'now playing');
    eq($('#v-playlist .row.cur .t1').textContent, SONG_A, 'current row');
    eq($$('#v-markers .mk').length, 4, 'marker rows');
    eq($$('#ticks .tick').length, 4, 'ticks');
    app('audio').pause();
});

test('view toggle switches between playlist and markers', () => {
    tap('#navT');
    ok($('#v-markers').classList.contains('on') && !$('#v-playlist').classList.contains('on'), 'markers shown');
    tap('#navT');
    ok($('#v-playlist').classList.contains('on'), 'playlist shown');
});

test('next and previous follow the playlist order and wrap', async () => {
    tap('[data-act="next"]'); await until(() => app('currentFileName') === SONG_B, 'next');
    tap('[data-act="next"]'); await until(() => app('currentFileName') === SONG_C, 'next');
    tap('[data-act="next"]'); await until(() => app('currentFileName') === SONG_A, 'wraps to first');
    await until(() => app('dur()') > 0, 'metadata');
    seekTo(0);
    tap('[data-act="prev"]'); await until(() => app('currentFileName') === SONG_C, 'previous wraps to last');
    await playAndWait(SONG_A);
    seekTo(5);
    tap('[data-act="prev"]');
    near(app('audio').currentTime, 0, 'after 3 s, previous restarts the song');
    eq(app('currentFileName'), SONG_A, 'same song');
    app('audio').pause();
});

test('repeat button cycles Once, Loop, Queue and is saved', () => {
    const label = () => $('[data-act="repeat"] .c').textContent;
    eq(label(), 'Once', 'start');
    tap('[data-act="repeat"]');
    eq([label(), app('playMode'), app('audio').loop, localStorage.getItem(app('PLAY_MODE_KEY'))], ['Loop', 'loop', true, 'loop'], 'loop');
    tap('[data-act="repeat"]');
    eq([label(), app('playMode'), app('audio').loop], ['Queue', 'queue', false], 'queue');
    tap('[data-act="repeat"]');
    eq([label(), app('playMode')], ['Once', 'none'], 'once');
});

test('remaining time toggles on the length label', () => {
    seekTo(5);
    app('update')();
    eq($('#tDur').textContent, '0:20', 'length');
    tap('#tDur');
    eq($('#tDur').textContent, '−0:15', 'remaining');
    tap('#tDur');
});

/* ================= A-B loop ================= */

test('A-B: panel opens, A and B are set and saved', () => {
    tap('[data-act="ab"]');
    ok($('#abRow').classList.contains('open'), 'panel open');
    ok($('[data-act="ab"]').classList.contains('amber'), 'Section is amber while open');
    seekTo(5); tap('[data-act="abset"][data-k="a"]');
    seekTo(9); tap('[data-act="abset"][data-k="b"]');
    const ab = app('abLoop');
    eq([ab.a, ab.b, ab.enabled, ab.visible], [5, 9, true, true], 'loop');
    eq(app('loadJsonMap')(app('AB_LOOP_MAP_KEY'))[SONG_A], { enabled: true, visible: true, a: 5, b: 9 }, 'saved as before');
    eq($('#abRange').style.display, 'block', 'band shown');
    eq($('[data-act="abset"][data-k="a"]').textContent, '0:05.0', 'A label');
});

test('A-B: playback wraps from B back to A', () => {
    app('audio').currentTime = 9.1;
    app('audio').dispatchEvent(new W.Event('timeupdate'));
    near(app('audio').currentTime, 5, 'back at A');
    app('audio').pause();
});

test('A-B: switch off hides the band and stops wrapping; on again restores it', () => {
    tap('[data-act="abon"]');
    eq([app('abLoop.visible'), $('#abRange').style.display], [false, 'none'], 'off');
    app('audio').currentTime = 9.2;
    app('audio').dispatchEvent(new W.Event('timeupdate'));
    near(app('audio').currentTime, 9.2, 'no wrap while off');
    tap('[data-act="abon"]');
    eq($('#abRange').style.display, 'block', 'on again');
});

test('A-B: rewind to A', () => {
    seekTo(12);
    tap('[data-act="abgo"]');
    near(app('audio').currentTime, 5, 'at A');
});

test('loop and speed are per song: they come back with the song', async () => {
    tap('[data-act="speed"]');
    tap('#sheet [data-act="rate"][data-r="1.25"]');
    tap('[data-act="close"]');
    await playAndWait(SONG_B);
    eq([app('audio').playbackRate, app('abLoop.a'), app('S.abOpen')], [1, null, false], 'song B has its own settings');
    await playAndWait(SONG_A);
    eq([app('audio').playbackRate, app('abLoop.a'), app('abLoop.b'), app('S.abOpen')], [1.25, 5, 9, true], 'song A restored, panel open');
    app('audio').pause();
});

test('A-B: clear removes both points', () => {
    tap('[data-act="abclear"]');
    eq([app('abLoop.a'), app('abLoop.b'), app('abLoop.enabled')], [null, null, false], 'cleared');
    eq($('#abRange').style.display, 'none', 'band hidden');
    tap('[data-act="ab"]');
    ok(!$('#abRow').classList.contains('open') && !$('[data-act="ab"]').classList.contains('amber'), 'panel closed, chip plain');
});

/* ================= speed, pitch, volume, EQ ================= */

test('speed: chips set and save the rate; the Speed button shows it', () => {
    tap('[data-act="speed"]');
    eq(app('openName'), 'speed', 'sheet open');
    tap('#sheet [data-act="rate"][data-r="0.8"]');
    eq([app('audio').playbackRate, app('loadJsonMap')(app('SPEED_MAP_KEY'))[SONG_A]], [0.8, 0.8], 'rate');
    ok($('[data-act="speed"]').classList.contains('on'), 'Speed is green');
    eq($('[data-act="speed"] .v').textContent, '0.80×', 'figure');
    ok($('#sheet [data-r="0.8"]').classList.contains('on'), 'chip lit');
});

test('speed: the slider sets the rate live; at 1.00 the button is plain', () => {
    const r = $('#spRng'), slide = (v) => { r.value = v; r.dispatchEvent(new W.Event('input', { bubbles: true })); };
    slide('1.5');
    eq([app('audio').playbackRate, $('#spVal').textContent, $('[data-act="speed"] .v').textContent], [1.5, '1.50×', '1.50×'], 'rate');
    slide('1');
    eq([app('audio').playbackRate, $('#spVal').textContent], [1, '1.00×'], 'back to 1');
    ok(!$('[data-act="speed"]').classList.contains('on'), 'Speed back to plain');
    ok($('[data-act="speed"] svg'), 'gauge icon at 1.00×');
});

test('pitch: a semitone is not saved as the song speed', () => {
    tap('#sheet [data-act="pitch"][data-s="-1"]');
    eq([app('isPitchShiftMode'), app('currentPitchSemitones'), app('audio').playbackRate], [true, -1, 0.944], 'pitch');
    eq(app('loadJsonMap')(app('SPEED_MAP_KEY'))[SONG_A], 1, 'saved speed untouched');
    eq($('[data-act="speed"] .v').textContent, '−1 st', 'button label');
    tap('#sheet [data-act="pitch"][data-s="0"]');
    eq([app('isPitchShiftMode'), app('audio').playbackRate], [false, 1], 'natural');
    tap('[data-act="close"]');
});

test('EQ: presets apply to the filters and are saved per song', () => {
    tap('[data-act="sound"]');
    tap('#sheet [data-act="eqp"][data-k="scooped"]');
    eq(app('loadJsonMap')(app('EQ_MAP_KEY'))[SONG_A], { bass: 4, mid: -4, treble: 4 }, 'saved');
    eq(['bass', 'mid', 'treble'].map((k) => app('audioGraph')[k].gain.value), [4, -4, 4], 'filters');
    ok($('#sheet [data-k="scooped"]').classList.contains('on'), 'preset lit');
    tap('#sheet [data-act="eqreset"][data-k="m"]');
    eq(app('loadJsonMap')(app('EQ_MAP_KEY'))[SONG_A].mid, 0, 'tap the value resets the band');
    tap('#sheet [data-act="eqp"][data-k="flat"]');
});

test('volume: moving it makes the song Manual; Auto switches back', () => {
    ok($('[data-act="sound"]').classList.contains('on'), 'Sound is green in Auto');
    const v = $('#sheet [data-eq="v"]');
    v.value = '0.5'; v.dispatchEvent(new W.Event('input', { bubbles: true }));
    eq(app('loadVolumeMap')()[SONG_A], 0.5, 'volume saved');
    eq(app('loadManualOverrideMap')()[SONG_A], true, 'manual override saved');
    near(app('audioGraph').gain.gain.value, 0.5, 'gain applied', 0.001);
    ok(!$('[data-act="sound"]').classList.contains('on') && !$('#sheet .auto').classList.contains('on'), 'shows Manual');
    v.value = '1.03'; v.dispatchEvent(new W.Event('input', { bubbles: true }));
    eq([app('loadVolumeMap')()[SONG_A], $('#eq-v').textContent], [1, '1.00'], 'snaps to 1.00 near the middle');
    tap('#sheet [data-act="autovol"]');
    eq(app('resolveEffectiveGain')(SONG_A).modeLabel, 'AUTO', 'back to Auto');
    ok($('[data-act="sound"]').classList.contains('on'), 'Sound green again');
    tap('[data-act="close"]');
});

/* ================= sheets, playsets, markers, theme ================= */

test('sheets close with the overlay and with Escape', () => {
    tap('#v-playlist .h-title');
    eq([app('openName'), $('#sheet').classList.contains('open')], ['playsets', true], 'open');
    tap('#overlay');
    eq([app('openName'), $('#sheet').classList.contains('open')], [null, false], 'overlay closes');
    tap('#v-playlist .h-title');
    W.document.dispatchEvent(new W.KeyboardEvent('keydown', { key: 'Escape' }));
    eq(app('openName'), null, 'Escape closes');
});

test('picking a playset shows only its songs', async () => {
    const id = app('createPlayset')('Practice', [SONG_B]);
    tap('#v-playlist .h-title');
    tap(`#sheet [data-act="pickset"][data-id="${id}"]`);
    await until(() => app('LIB.list').length === 1, 'playset list');
    eq([$('#v-playlist .h-title b').textContent, $$('#v-playlist .row .t1').map((e) => e.textContent)], ['Practice', [SONG_B]], 'list');
    tap(`#sheet [data-act="pickset"][data-id="${app('ALL_SONGS_LIST_ID')}"]`);
    await until(() => app('LIB.list').length === 3, 'all songs');
    tap('[data-act="close"]');
});

test('song menu offers the song actions', () => {
    tap($$('#v-playlist [data-act="songmenu"]')[1]);
    eq([app('openName'), app('songCtx')], ['song', SONG_B], 'opened for the song');
    ok(['srename', 'sshare', 'sexport', 'sdelete'].every((a) => $(`#sheet [data-act="${a}"]`)), 'actions present');
    ok(!$('#sheet [data-act="sremove"]'), 'no "remove from playset" in All songs');
    tap('[data-act="close"]');
});

test('tapping a marker jumps there and highlights it', () => {
    tap($$('#v-markers .mk')[2]);
    near(app('audio').currentTime, 8, 'at the marker');
    eq(app('lastTriggeredMarkerIndex'), 2, 'current marker');
    eq($$('#v-markers .mk').map((e) => e.classList.contains('now') ? 'now' : e.classList.contains('past') ? 'past' : '-'), ['past', 'past', 'now', '-'], 'rows');
    eq($$('#ticks .tick').map((e) => e.classList.contains('past')), [true, true, true, false], 'ticks dimmed up to the current one');
    app('audio').pause();
});

/* ================= phase 2: markers ================= */

const events = () => app('getEvents()').map((e) => [e.time, e.preset, e.text]);
const markersView = () => { app('S').tab = 'markers'; app('renderPlayer()'); };

test('marker +, stopped: opens the editor at the playhead with the preset active there', () => {
    markersView(); seekTo(10); app('update()');
    tap('#v-markers .h-add');
    eq([app('openName'), app('D.isNew'), app('D.t'), app('D.p')], ['marker', true, 10, 2], 'new draft');
    $('#mText').value = 'Bridge';
    tap('#sheet [data-act="mp"][data-d="1"]');
    eq(app('D.p'), 3, 'stepped');
    eq($('#mText').value, 'Bridge', 'typed label survives the redraw');
    tap('#sheet [data-act="msave"]');
    eq(app('openName'), null, 'closed');
    eq(events(), [[0, 3, 'Intro'], [4, 7, 'Verse'], [8, 2, 'Solo'], [10, 3, 'Bridge'], [15, 3, '']], 'saved in time order');
    eq([$$('#v-markers .mk').length, $$('#ticks .tick').length], [5, 5], 'rows and ticks');
});

test('marker editor: stepper, typed time, playhead, delete', () => {
    tap($$('#v-markers [data-act="editmk"]')[3]);
    eq([app('D.isNew'), app('D.i'), app('D.t')], [false, 3, 10], 'editing the 0:10 marker');
    tap('#sheet [data-act="mt"][data-d="0.1"]');
    eq($('#mTime').value, '0:10.1', 'stepped');
    const t = $('#mTime'); t.value = '0:11.5'; t.dispatchEvent(new W.Event('change', { bubbles: true }));
    eq([app('D.t'), t.value], [11.5, '0:11.5'], 'typed');
    t.value = 'nonsense'; t.dispatchEvent(new W.Event('change', { bubbles: true }));
    eq(t.value, '0:11.5', 'invalid time falls back');
    seekTo(12.3); tap('#sheet [data-act="mnow"]');
    eq(app('D.t'), 12.3, 'use playhead');
    tap('#sheet [data-act="msave"]');
    eq(events()[3], [12.3, 3, 'Bridge'], 'saved');
    tap($$('#v-markers [data-act="editmk"]')[3]);
    tap('#sheet [data-act="mdel"]');
    eq(events().map((e) => e[0]), MARKERS_A.map((e) => e.time), 'deleted');
});

test('marker +, playing: adds at once with the active preset; a double tap is ignored', () => {
    seekTo(6);
    Object.defineProperty(app('audio'), 'paused', { configurable: true, get: () => false });   // pretend it plays
    try {
        tap('#v-markers .h-add');
        tap('#v-markers .h-add');
    } finally { delete app('audio').paused; }
    eq(app('openName'), null, 'no editor while playing');
    eq(events().filter((e) => e[0] === 6), [[6, 7, '']], 'one marker, preset of the 0:04 marker');
    eq($$('#v-markers .mk.new').map((r) => r.querySelector('.time').textContent), ['0:06.0'], 'the new row lights up');
    app('deleteEvent')(app('getEvents()').findIndex((e) => e.time === 6));
});

/* fake USB MIDI outputs that record what is sent */
const SENT = {};
const fakeOutput = (id, name) => { SENT[id] = []; return { id, name, state: 'connected', connection: 'open', send: (b) => SENT[id].push([...b]) }; };

test('a connected device gets a lane in its colour', async () => {
    await app('connectUsbOutput')(fakeOutput('nux', 'NUX Mighty Plug'));
    eq(app('getConnectedDevices()').length, 1, 'connected');
    ok($('#conn').textContent.includes('NUX Mighty Plug'), 'Connect button shows the device');
    ok($$('#ticks .tick').every((e) => e.classList.contains('full') && e.style.getPropertyValue('--c') === 'var(--set1)'), 'one full-height lane, first device colour');
    eq($('#v-markers .list-head').style.getPropertyValue('--hc'), 'var(--set1)', 'header in the device colour');
});

test('fix (b): reading markers never rewrites presets to the connected device\'s range', async () => {
    const name = app('currentFileName'), map = app('loadJsonMap')(app('EVENT_MAP_KEY'));
    const stored = JSON.parse(JSON.stringify(map[name]));
    map[name].sets.amp = { name: 'Amp', events: [{ time: 2, preset: 45, text: '' }], assignedFamily: 'pocket-amp' };
    app('saveJsonMap')(app('EVENT_MAP_KEY'), map);
    eq(app('getRawMarkerData')(name).sets.amp.events[0].preset, 45, 'read with only a NUX connected');
    eq(app('loadJsonMap')(app('EVENT_MAP_KEY'))[name].sets.amp.events[0].preset, 45, 'storage untouched');
    SENT.nux.length = 0;
    await app('sendPresetToConnection')(app('getConnectedDevices()')[0], 45);
    eq(SENT.nux, [[0xC0, 6]], 'sending limits to the NUX range (7)');
    map[name] = stored; app('saveJsonMap')(app('EVENT_MAP_KEY'), map);
});

test('two devices, two sets: two lanes, set names in each device\'s preset format', async () => {
    const d = app('getRawMarkerData')(app('currentFileName'));
    d.sets.amp = { name: 'Amp', events: [{ time: 2, preset: 45, text: '' }], assignedFamily: 'pocket-amp' };
    app('saveRawMarkerData')(app('currentFileName'), d);
    await app('connectUsbOutput')(fakeOutput('amp', 'M-VAVE Pocket Amp'));
    const lanes = $$('#ticks .tick').map((e) => [e.classList[1], e.style.getPropertyValue('--c')]);
    eq([...new Set(lanes.map(String))], ['top,var(--set1)', 'bot,var(--set2)'], 'lanes above and below the bar');
    tap('#v-markers .h-title');
    eq($$('#sheet .split .pick .grow').map((e) => e.textContent), ['Default Set', 'Amp'], 'sets');
    eq($$('#sheet .split .chip').map((e) => e.textContent.trim()), ['Any unassigned device', 'M-VAVE Pocket Amp'], 'assignments');
    tap('#sheet [data-act="pickmset"][data-id="amp"]');
    eq(app('openName'), 'msets', 'stays open without the one-tap setting');
    tap('[data-act="close"]');
    eq([$('#v-markers .h-title b').textContent, $('#v-markers .badge').textContent], ['Amp', 'P45'], 'Amp set shown, Pocket Amp naming');
    eq($('#v-markers .list-head').style.getPropertyValue('--hc'), 'var(--set2)', 'header in the Pocket Amp colour');
});

test('markers send their preset to the device each set plays on', async () => {
    app('clearMarkerTriggerState()');
    SENT.nux.length = SENT.amp.length = 0;
    seekTo(3);
    app('audio').dispatchEvent(new W.Event('timeupdate'));
    await until(() => SENT.nux.length && SENT.amp.length, 'sends');
    eq(SENT.nux, [[0xC0, 2]], 'NUX: Default Set marker at 0:00, preset 3 = program 2');
    eq(SENT.amp, [[0xC0, 44]], 'Pocket Amp: Amp marker at 0:02, preset 45');
    await until(() => $('#conn').classList.contains('flash'), 'Connect button flash');
});

test('editor: stepping the preset sends it to the set\'s device, within its range', async () => {
    SENT.nux.length = SENT.amp.length = 0;
    tap($$('#v-markers [data-act="editmk"]')[0]);
    tap('#sheet [data-act="mp"][data-d="1"]');
    await until(() => SENT.amp.length, 'send');
    eq([app('D.p'), SENT.amp, SENT.nux], [46, [[0xC0, 45]], []], 'sent to the Pocket Amp only');
    eq($('#mPreName').textContent, 'P46', 'preset name shown');
    const p = $('#mPre'); p.value = '200'; p.dispatchEvent(new W.Event('change', { bubbles: true }));
    eq(app('D.p'), 80, 'limited to the Pocket Amp range');
    tap('[data-act="close"]');
    eq(events(), [[2, 45, '']], 'closing without Save keeps the marker');
});

test('assign sheet: pick the device a set sends to', () => {
    tap('#v-markers .h-title');
    tap('#sheet [data-act="assign"][data-id="amp"]');
    eq([app('openName'), $$('#sheet .arow').length, $('#sheet .arow.cur .grow').textContent], ['assign', 11, 'M-VAVE Pocket Amp'], 'sheet');
    tap('#sheet [data-act="setassign"][data-key=""]');
    eq([app('openName'), app('getRawMarkerData')(app('currentFileName')).sets.amp.assignedFamily], ['msets', null], 'now Any unassigned device');
    tap('#sheet [data-act="assign"][data-id="amp"]');
    tap('#sheet [data-act="setassign"][data-key="pocket-amp"]');
    tap('[data-act="close"]');
});

test('marker set menu: new, duplicate, rename, delete, in the app\'s own name and confirm panels', async () => {
    tap('#v-markers .h-title'); tap('#sheet [data-act="msnew"]');
    await until(() => app('openName') === 'ask', 'name panel');
    eq([$('#sheet h3').textContent, $('#askVal').value, $('#askOk').disabled], ['New marker set', '', true], 'empty name cannot be saved');
    ok(W.document.activeElement === $('#askVal'), 'ready to type');
    await answer('Solo set');
    await until(() => $('#v-markers .h-title b').textContent === 'Solo set', 'created and shown');
    tap('#v-markers .h-title'); tap('#sheet [data-act="msdup"]');
    await until(() => app('openName') === 'ask', 'duplicate panel');
    eq($('#askVal').value, 'Solo set Copy', 'suggested name');
    $('#askVal').dispatchEvent(new W.KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));     // Enter saves
    await until(() => $('#v-markers .h-title b').textContent === 'Solo set Copy', 'duplicated');
    tap('#v-markers .h-title'); tap('#sheet [data-act="msrename"]');
    await answer(null);                                                     // closing the panel changes nothing
    eq($('#v-markers .h-title b').textContent, 'Solo set Copy', 'cancelled');
    tap('#v-markers .h-title'); tap('#sheet [data-act="msrename"]');
    await answer('Solo set 2');
    await until(() => $('#v-markers .h-title b').textContent === 'Solo set 2', 'renamed');
    for (const name of ['Solo set 2', 'Solo set']) {
        const sets = app('getRawMarkerData')(app('currentFileName')).sets;
        app('changeMarkerSet')(Object.keys(sets).find((id) => sets[id].name === name));
        tap('#v-markers .h-title'); tap('#sheet [data-act="msdelete"]');
        await until(() => app('openName') === 'ask', 'confirm panel');
        eq($('#sheet h3').textContent, `Delete "${name}"?`, 'asks about the right set');
        ok($('#sheet .danger-fill'), 'red Delete button');
        await answer(true);
        await wait(20);
    }
    ok(Object.values(app('getRawMarkerData')(app('currentFileName')).sets).some((s) => s.name === 'Default Set'), 'Default Set kept');
    ok(!Object.values(app('getRawMarkerData')(app('currentFileName')).sets).some((s) => s.name.startsWith('Solo')), 'deleted');
});

test('disconnecting removes the device lanes; the song keeps its sets', () => {
    app('disconnectAllConnections()');
    app('changeMarkerSet')('default');
    eq([app('getConnectedDevices()').length, $('#conn').textContent.trim()], [0, 'Connect'], 'disconnected');
    ok($$('#ticks .tick').every((e) => e.classList.contains('full')), 'one lane again');
    const d = app('getRawMarkerData')(app('currentFileName'));
    delete d.sets.amp; app('saveRawMarkerData')(app('currentFileName'), d);
    app('refreshEventUI()');
    eq(events().map((e) => e[0]), MARKERS_A.map((e) => e.time), 'default set intact');
});

/* ================= phase 3: MIDI devices and preset browser ================= */

const labels = (sel) => $$(sel).map((e) => e.textContent.trim());

test('devices sheet with nothing connected offers the supported list; back returns', () => {
    app('openSheet')('devices');
    ok($('#sheet [data-act="supported"]') && !$('#sheet [data-act="presets"]'), 'supported list, no preset browser');
    tap('#sheet [data-act="supported"]');
    eq(labels('#sheet .sup .sec').map((t) => t.split(' ·')[0]), ['NUX', 'Sonicake', 'Yamaha', 'M-VAVE', 'LIVTRA', 'Roland / Boss', 'Zoom', 'Positive Grid'], 'vendors');
    eq($$('#sheet .sup-row').length, 10, 'models');
    ok(!$('#sheet .sup-on'), 'nothing marked connected');
    tap('#sheet [data-act="supback"]');
    eq(app('openName'), 'devices', 'back to devices');
    tap('[data-act="close"]');
});

test('devices sheet lists connected devices in their colours', async () => {
    await app('connectUsbOutput')(fakeOutput('nux', 'NUX Mighty Plug'));
    await app('connectUsbOutput')(fakeOutput('gt', 'BOSS GT-100'));
    await app('connectUsbOutput')(fakeOutput('pm', 'Sonicake Pocket Master'));
    tap('#conn');
    eq(app('openName'), 'devices', 'Connect opens the devices sheet when connected');
    eq(labels('#sheet .sw-row small'), ['USB · NUX Mighty Plug / Plug Pro', 'USB · Boss GT-100', 'USB · Sonicake Pocket Master'], 'devices');
    eq($$('#sheet .sw-row .dot').map((e) => e.style.background), ['var(--set1)', 'var(--set2)', 'var(--set3)'], 'colours');
    ok($('#sheet [data-act="presets"]') && !$('#sheet [data-act="supported"]'), 'preset browser offered');
    app('openSheet')('supported');
    eq(labels('#sheet .sup-on').length, 3, 'three models marked connected');
    tap('[data-act="close"]');
});

test('preset browser: NUX shows 7 coloured buttons and sends program changes', async () => {
    app('openSheet')('devices'); tap('#sheet [data-act="presets"]');
    ok($('#sheet').classList.contains('tall'), 'tall sheet');
    eq(labels('#sheet .pb'), ['1', '2', '3', '4', '5', '6', '7'], 'buttons');
    ok($$('#sheet .pb').every((b) => b.style.getPropertyValue('--nc')), 'coloured like the amp');
    eq(labels('#sheet .pb-dd'), ['NUX Mighty Plug'], 'device dropdown (3 connected)');
    SENT.nux.length = 0;
    tap('#sheet [data-act="sendpreset"][data-p="3"]');
    await until(() => SENT.nux.length, 'send');
    eq(SENT.nux, [[0xC0, 2]], 'preset 3 = program 2');
    ok($('#sheet [data-p="3"]').classList.contains('sel'), 'button highlighted');
    await until(() => $('#conn').classList.contains('flash'), 'flash');
    ok(!$('#sheet').textContent.includes('Sent'), 'no "Sent" text');
});

test('preset browser: GT-100 pages of 40 with U/P and bank stepping', async () => {
    tap('#sheet [data-act="pbmenu"]');
    eq(labels('#sheet .pb-opt'), ['NUX Mighty Plug', 'BOSS GT-100', 'Sonicake Pocket Master'], 'device list');
    tap('#sheet [data-act="pbdev"][data-id="' + app('getConnectedDevices()')[1].id + '"]');
    const page = () => [$('#sheet .pb-range').textContent, $$('#sheet .pb').length, labels('#sheet .pb')[0], labels('#sheet .pb').pop()];
    eq(page(), ['U01–U10', 40, 'U01-1', 'U10-4'], 'first page');
    tap('#sheet [data-act="pbstep"][data-d="1"]');
    eq(page(), ['U11–U20', 40, 'U11-1', 'U20-4'], 'next ten banks');
    tap('#sheet [data-act="pbsec"]');
    eq(page(), ['P11–P20', 40, 'P11-1', 'P20-4'], 'same group in P');
    await wait(150); SENT.gt.length = 0;      // let marker sends for the newly connected devices finish first
    tap($$('#sheet .pb')[0]);
    await until(() => SENT.gt.length === 2, 'bank + program');
    eq(SENT.gt, [[0xB0, 0, 2], [0xC0, 40]], 'P11-1 = bank 2, program 40');
    tap('#sheet [data-act="pbstep"][data-d="-1"]'); tap('#sheet [data-act="pbstep"][data-d="-1"]');
    eq(page()[0], 'U41–U50', 'stepping runs on from P01 back into U');
    tap('#sheet [data-act="pbsec"]'); tap('#sheet [data-act="pbstep"][data-d="1"]');
    eq(page()[0], 'U01–U10', 'and from P41–P50 wraps to U01');
});

test('fix (c): sends to one device never interleave, and a marker is sent once', async () => {
    const gt = app('getConnectedDevices()')[1];
    await wait(150); SENT.gt.length = 0;
    await Promise.all([app('sendPresetToConnection')(gt, 241), app('sendPresetToConnection')(gt, 1)]);   // P11-1 and U01-1 at once
    eq(SENT.gt, [[0xB0, 0, 2], [0xC0, 40], [0xB0, 0, 0], [0xC0, 0]], 'each bank message is followed by its own program');
    app('clearMarkerTriggerState()'); SENT.nux.length = 0;
    seekTo(1);
    app('audio').dispatchEvent(new W.Event('timeupdate'));
    app('audio').dispatchEvent(new W.Event('timeupdate'));
    await wait(100);
    eq(SENT.nux, [[0xC0, 2]], 'the 0:00 marker went out once');
});

test('preset browser: Pocket Master flips between P and F pages', async () => {
    tap('#sheet [data-act="pbmenu"]');
    tap('#sheet [data-act="pbdev"][data-id="' + app('getConnectedDevices()')[2].id + '"]');
    eq([labels('#sheet .pb-flip span'), $$('#sheet .pb').length, labels('#sheet .pb')[0]], [['P01–50', 'F01–50'], 50, 'P01'], 'P page');
    tap('#sheet [data-act="pbpage"]');
    eq(labels('#sheet .pb')[0], 'F01', 'F page');
    SENT.pm.length = 0;
    tap('#sheet [data-act="sendpreset"][data-p="51"]');
    await until(() => SENT.pm.length, 'send');
    eq(SENT.pm, [[0xB0, 1, 51]], 'Pocket Master takes CC 1');
});

test('preset browser: every family shows all its buttons on screen, without scrolling, on a small phone too', async () => {
    for (const [id, name] of [['amp', 'M-VAVE Pocket Amp'], ['nano', 'LIVTRA Nanocore'], ['zoom', 'ZOOM G1X FOUR'], ['thr', 'Yamaha THR30II'], ['spark', 'Spark GO']]) {
        await app('connectUsbOutput')(fakeOutput(id, name));
    }
    const frame = document.getElementById('app'), sheet = $('#sheet');
    sheet.style.transition = 'none';                     // measure the final position, not the slide-in
    const expected = { 'BOSS GT-100': 40, 'NUX Mighty Plug': 7, 'Sonicake Pocket Master': 50, 'M-VAVE Pocket Amp': 40, 'LIVTRA Nanocore': 40, 'ZOOM G1X FOUR': 50, 'Yamaha THR30II': 5, 'Spark GO': 4 };
    try {
        for (const [w, h] of [[390, 844], [360, 640]]) {
            frame.style.width = w + 'px'; frame.style.height = h + 'px';
            await wait(50);
            for (const c of app('getConnectedDevices()')) {
                Object.assign(app('PB'), { id: c.id, page: 0, menu: false }); app('openSheet')('presets');
                const s = sheet.getBoundingClientRect(), pbs = $$('#sheet .pb');
                eq(pbs.length, expected[c.name], `${c.name} buttons`);
                ok(pbs.every((b) => { const r = b.getBoundingClientRect(); return r.top >= s.top && r.bottom <= Math.min(s.bottom, W.innerHeight) + 0.5; }), `${c.name} at ${w}x${h}: all buttons on screen`);
                ok(pbs.every((b) => b.scrollWidth <= b.clientWidth + 1), `${c.name} at ${w}x${h}: labels fit`);
            }
        }
    } finally { frame.style.width = frame.style.height = ''; sheet.style.transition = ''; }
});

test('preset browser falls back to another device when its device disconnects', () => {
    app('disconnectConnectionById')(app('PB').id);
    eq([app('openName'), labels('#sheet .pb-dd')], ['presets', ['NUX Mighty Plug']], 'shows the first remaining device');
    app('disconnectAllConnections()');
    eq(app('openName'), null, 'disconnect all closes the sheet');
});

/* ================= phase 4: library management and settings ================= */

const listNames = () => labels('#v-playlist .row .t1');
const playsetsView = () => { app('S').tab = 'playlist'; app('renderPlayer()'); };
const typeIn = (el, v) => { el.value = v; el.dispatchEvent(new W.Event('input', { bubbles: true })); };
/* drag a row by its grip to just below (or above) another row, then the tap that ends it */
function drag(grip, target, below = true) {
    const g = grip.getBoundingClientRect(), t = target.getBoundingClientRect();
    const ev = (type, y) => grip.dispatchEvent(new W.PointerEvent(type, { bubbles: true, pointerId: 1, clientX: g.left + 5, clientY: y }));
    ev('pointerdown', g.top + g.height / 2);
    ev('pointermove', below ? t.bottom - 2 : t.top + 2);
    ev('pointerup', below ? t.bottom - 2 : t.top + 2);
    grip.click();
}

test('settings: one-tap playlist selection closes the sheet on pick', async () => {
    playsetsView();
    tap('[data-act="settings"]');
    eq(app('openName'), 'settings', 'settings open');
    /* the version shown must match the service worker's cache name: installed phones only update when both change */
    const swVersion = (await (await fetch('../sw.js?fresh=' + Date.now())).text()).match(/CACHE_NAME = 'audio-midi-(v[\d.]+)'/)[1];
    eq([$('#sheet h3 small').textContent, app('APP_VERSION')], [swVersion, swVersion], 'version in step with sw.js');
    tap('#sheet [data-act="setting"][data-k="playsetOneClickSelect"]');
    eq(app('loadUiSettings()').playsetOneClickSelect, true, 'saved');
    ok($('#sheet [data-k="playsetOneClickSelect"]').classList.contains('on'), 'switch on');
    tap('#v-playlist .h-title'); tap(`#sheet [data-act="pickset"][data-id="${app('ALL_SONGS_LIST_ID')}"]`);
    await wait(50);
    eq(app('openName'), null, 'picked and closed');
    app('updateUiSetting')('playsetOneClickSelect', false);
});

test('settings: Auto normalized volume applies to all songs and clears their own choices', () => {
    app('setPerSongManualOverride')(SONG_A, true);
    tap('[data-act="settings"]');
    tap('#sheet [data-act="setting"][data-k="autogain"]');
    eq([app('loadAutoGainEnabled()'), app('loadManualOverrideMap()')], [false, {}], 'off, per-song choices cleared');
    ok(!$('[data-act="sound"]').classList.contains('on'), 'Sound not green (Manual)');
    tap('#sheet [data-act="setting"][data-k="autogain"]');
    ok(app('loadAutoGainEnabled()') && $('[data-act="sound"]').classList.contains('on'), 'on again, Sound green');
});

test('settings: export/import switches enable their bulk buttons; folder row; supported list and back', () => {
    const btn = () => $('#sheet [data-act="bulk"][data-fn="exportAllSongs"]');
    ok(btn().disabled, 'Export all disabled while its switch is off');
    tap('#sheet [data-act="setting"][data-k="overwriteSongsOnExport"]');
    ok(!btn().disabled && app('loadUiSettings()').overwriteSongsOnExport, 'enabled');
    tap('#sheet [data-act="setting"][data-k="overwriteSongsOnExport"]');
    ok(labels('#sheet .sw-row small').includes('Not set · asked for on first use'), 'no folder yet');
    $('#sheet .sh-body').scrollTop = 200;
    const y = $('#sheet .sh-body').scrollTop;
    tap('#sheet [data-act="supported"]'); tap('#sheet [data-act="supback"]');
    eq([app('openName'), $('#sheet .sh-body').scrollTop], ['settings', y], 'back to settings at the same place');
    tap('[data-act="close"]');
});

test('new playset: name, ticked songs in library order, selected after saving', async () => {
    tap('#v-playlist .h-title'); tap('#sheet [data-act="newset"]');
    ok($('#psSave').disabled, 'Save needs a name');
    typeIn($('#psName'), 'Friday gig');
    tap(`#sheet [data-act="pstoggle"][data-n="${SONG_C}"]`); tap(`#sheet [data-act="pstoggle"][data-n="${SONG_A}"]`);
    eq($('#psCount').textContent, '2', 'count');
    tap('#psSave');
    await until(() => app('LIB.list').length === 2, 'playset shown');
    eq([$('#v-playlist .h-title b').textContent, listNames()], ['Friday gig', [SONG_A, SONG_C]], 'selected, library order');
});

test('new playset: a taken name is refused and the sheet stays open', () => {
    tap('#v-playlist .h-title'); tap('#sheet [data-act="newset"]');
    typeIn($('#psName'), 'FRIDAY gig');
    tap('#psSave');
    eq([app('openName'), $('#toast').textContent], ['pset', 'A playset with this name already exists'], 'refused');
    tap('[data-act="close"]');
});

test('edit playset: kept songs keep their order, new ones are added at the end', async () => {
    tap('#v-playlist .h-title'); tap('#sheet [data-act="editset"]');
    eq([$('#psName').value, $('#psCount').textContent], ['Friday gig', '2'], 'draft');
    tap(`#sheet [data-act="pstoggle"][data-n="${SONG_A}"]`); tap(`#sheet [data-act="pstoggle"][data-n="${SONG_B}"]`);
    typeIn($('#psName'), 'Friday');
    tap('#psSave');
    await until(() => $('#v-playlist .h-title b').textContent === 'Friday', 'renamed');
    eq(listNames(), [SONG_C, SONG_B], 'order');
});

test('song menu: add to and remove from playsets; new playset with the song', async () => {
    app('closeSheet()'); app('setSelectedListId')(app('ALL_SONGS_LIST_ID')); await app('renderPlaylist')();
    tap($$('#v-playlist [data-act="songmenu"]')[0]);
    tap('#sheet [data-act="addto"]');
    const fri = app('getCustomPlaysets()').find((p) => p.name === 'Friday');
    tap(`#sheet [data-act="addtoggle"][data-id="${fri.id}"]`);
    eq(app('getSongsForList')(fri.id), [SONG_C, SONG_B, SONG_A], 'added at the end');
    ok($(`#sheet [data-id="${fri.id}"]`).classList.contains('sel'), 'ticked');
    tap(`#sheet [data-act="addtoggle"][data-id="${fri.id}"]`);
    eq(app('getSongsForList')(fri.id), [SONG_C, SONG_B], 'removed again');
    tap('#sheet [data-act="newsetwith"]');
    eq([app('openName'), $('#psCount').textContent], ['pset', '1'], 'new playset with this song ticked');
    tap('[data-act="close"]');
});

test('drag to reorder the playlist; the tap that ends the drag does not play the row', async () => {
    const before = app('currentFileName');
    eq(listNames(), [SONG_A, SONG_B, SONG_C], 'start');
    drag($$('#v-playlist .row .grip')[0], $$('#v-playlist .row')[2]);
    await until(() => listNames()[2] === SONG_A, 'reordered');
    eq([listNames(), app('getPlaylistOrder()')], [[SONG_B, SONG_C, SONG_A], [SONG_B, SONG_C, SONG_A]], 'saved');
    eq(app('currentFileName'), before, 'no song started');
    drag($$('#v-playlist .row .grip')[2], $$('#v-playlist .row')[0], false);
    await until(() => listNames()[0] === SONG_A, 'back');
});

test('drag to reorder playsets and marker sets in their sheets', () => {
    app('createPlayset')('Second', []);
    tap('#v-playlist .h-title');
    const names = () => labels('#sheet .prow .grow');
    eq(names().slice(-2), ['Friday', 'Second'], 'start');
    drag($$('#sheet .prow .grip').at(-1), $$('#sheet .prow').at(-2), false);
    eq(names().slice(-2), ['Second', 'Friday'], 'playsets reordered');
    eq(app('openName'), 'playsets', 'no playset picked by the drag');
    app('closeSheet()');
    const d = app('getRawMarkerData')(SONG_A);
    d.sets.extra = { name: 'Extra', events: [], assignedFamily: null };
    app('saveRawMarkerData')(SONG_A, d);
    markersView(); tap('#v-markers .h-title');
    drag($$('#sheet .split .grip')[1], $$('#sheet .split')[0], false);
    eq(labels('#sheet .split .pick .grow'), ['Extra', 'Default Set'], 'marker sets reordered');
    eq(app('getRawMarkerData')(SONG_A).activeId, 'default', 'no set picked by the drag');
    app('closeSheet()');
    const d2 = app('getRawMarkerData')(SONG_A); delete d2.sets.extra; app('saveRawMarkerData')(SONG_A, d2); app('refreshEventUI()');
});

/* ================= phase 5: bug fixes ================= */

const stub = (obj, key, value) => Object.defineProperty(obj, key, { configurable: true, writable: true, value });
const within = (promise, what, ms = 3000) => Promise.race([promise, wait(ms).then(() => { throw new Error(`timed out waiting for ${what}`); })]);

test('fix (a): Share sends a song with markers as an .aem file (it used to fail every time)', async () => {
    let shared = null;
    stub(W.navigator, 'canShare', () => true);
    stub(W.navigator, 'share', async (data) => { shared = data; });
    app('toast')('-');
    ok(await app('shareSongByName')(SONG_A), 'shared');
    eq([shared.files[0].name, $('#toast').textContent], ['Blues in A.aem.txt', '-'], 'packed with its markers, no error');
    ok(await app('shareSongByName')(SONG_B), 'song without settings');
    eq(shared.files[0].name, SONG_B, 'shared as the plain audio file');
});

test('fix (d): rename moves every per-song setting; renaming onto another song is refused', async () => {
    await app('putSongs')([wavFile('Temp.wav', 3, 500)]);
    await app('renderPlaylist')();
    const keys = app('SONG_MAP_KEYS');
    keys.forEach((k, i) => { const m = app('loadJsonMap')(k); m['Temp.wav'] = { v: i }; app('saveJsonMap')(k, m); });
    let done = app('renameSongInDB')('Temp.wav');
    await answer(SONG_B); await done;
    eq([$('#toast').textContent, (await app('getSongByName')(SONG_B)).data.size > 100000], [`A song named "${SONG_B}" already exists.`, true], 'Funk jam kept');
    done = app('renameSongInDB')('Temp.wav');
    await answer('Temp 2.wav'); await done;
    await until(() => app('LIB.all').includes('Temp 2.wav'), 'renamed in the list');
    eq(keys.map((k) => app('loadJsonMap')(k)['Temp 2.wav']?.v), keys.map((_, i) => i), 'all 7 maps moved');
    ok(keys.every((k) => !('Temp.wav' in app('loadJsonMap')(k))), 'old name gone from every map');
});

test('fix (d): deleting a song removes its settings too', async () => {
    const done = app('removeSongByName')('Temp 2.wav');
    await until(() => app('openName') === 'ask', 'asks first');
    eq($('#sheet h3').textContent, 'Delete "Temp 2.wav"?', 'confirm panel');
    await answer(true); await done;
    ok(!app('LIB.all').includes('Temp 2.wav'), 'gone from the library');
    ok(app('SONG_MAP_KEYS').every((k) => !('Temp 2.wav' in app('loadJsonMap')(k))), 'gone from every map');
});

test('fix (e): Esc on the USB output dialog leaves Connect usable', async () => {
    const outs = [fakeOutput('u1', 'USB MIDI Interface'), fakeOutput('u2', 'NUX Mighty Plug')];
    stub(W.navigator, 'requestMIDIAccess', async () => ({ outputs: new Map(outs.map((o) => [o.id, o])) }));
    app('midiAccess = null');
    const dlg = $('#usbDialog');
    const flow = app('beginAddConnectionFlow')();
    await until(() => dlg.open, 'output picker');
    eq(labels('#usbOutput option'), ['USB MIDI Interface', 'NUX Mighty Plug'], 'outputs listed');
    dlg.dispatchEvent(new W.Event('cancel', { cancelable: true }));    // what Esc / Back does
    await within(flow, 'connect flow to finish after Esc');
    eq([dlg.open, app('connectInFlight'), app('getConnectedDevices()').length], [false, false, 0], 'closed, not stuck, nothing connected');
    const again = app('beginAddConnectionFlow')();
    await until(() => dlg.open, 'picker again');
    $('#usbOutput').value = 'u2'; tap('#usbConnectBtn');
    await within(again, 'connect flow to finish');
    eq([app('connectInFlight'), app('getConnectedDevices()').map((c) => c.name)], [false, ['NUX Mighty Plug']], 'connects the picked output');
    app('disconnectAllConnections()');
});

/* ================= phase 6: MIDI connection fixes, cleanup ================= */

test('a new user gets no demo playsets', () => {
    eq(app('createDefaultPlaysetState()').customPlaysets, [], 'empty');
});

test('debug MIDI functions are no longer exposed on window', () => {
    ok(!('sendCc' in W) && !('sendPc' in W), 'gone');
});

test('USB unplug: the device is dropped from the connection list', async () => {
    const out = fakeOutput('unplug', 'NUX Mighty Plug');
    await app('connectUsbOutput')(out);
    eq(app('getConnectedDevices()').length, 1, 'connected');
    app('onUsbPortChange')({ port: { id: 'other', type: 'output', state: 'disconnected' } });
    eq(app('getConnectedDevices()').length, 1, 'another port does not matter');
    app('onUsbPortChange')({ port: { id: 'unplug', type: 'output', state: 'disconnected' } });
    eq([app('getConnectedDevices()').length, $('#conn').textContent.trim()], [0, 'Connect'], 'dropped');
    ok($('#toast').textContent.includes('Disconnected: NUX Mighty Plug'), 'toast');
});

test('Bluetooth: one disconnect handler per device; failed set-up closes the link', async () => {
    /* a fake Bluetooth MIDI device; getPrimaryService can be made to fail */
    const fakeBle = (name, fail) => {
        const dev = { id: name, name, gatt: { connected: false, disconnects: 0,
            connect: async () => { dev.gatt.connected = true; return srv; },
            disconnect: () => { dev.gatt.connected = false; dev.gatt.disconnects++; } } };
        const ch = { startNotifications: async () => {}, addEventListener: () => {}, writeValueWithoutResponse: async () => {} };
        const srv = { getPrimaryService: async () => { if (fail) throw new Error('no MIDI service'); return { getCharacteristic: async () => ch }; } };
        return dev;
    };
    const broken = fakeBle('Broken amp', true);
    stub(W.navigator, 'bluetooth', { requestDevice: async () => broken });
    eq(await app('connectBleFlow')(), false, 'set-up failed');
    eq([broken.gatt.connected, broken.gatt.disconnects], [false, 1], 'link closed');
    const amp = fakeBle('M-VAVE Pocket Amp', false);
    stub(W.navigator, 'bluetooth', { requestDevice: async () => amp });
    for (let i = 0; i < 3; i++) {       // connect, drop, reconnect the same device
        ok(await app('connectBleFlow')(), 'connected');
        if (i < 2) { amp.gatt.connected = false; amp.ongattserverdisconnected(); }
    }
    eq(typeof amp.ongattserverdisconnected, 'function', 'a single handler property');
    let toasts = 0; const real = app('showToast'); W.showToast = (m) => { if (m.startsWith('Disconnected')) toasts++; };
    try { amp.gatt.connected = false; amp.ongattserverdisconnected(); } finally { W.showToast = real; }
    eq([toasts, app('getConnectedDevices()').length], [1, 0], 'one "Disconnected" message, not one per reconnect');
});

/* ================= second pass: v8 extras ================= */

const pref = (k) => app('pref')(k);

test('theme pair: Vintage from settings; the header button switches dark/light within the pair', () => {
    tap('[data-act="settings"]');
    tap('#sheet [data-act="pair"][data-p="vintage"]');
    const root = W.document.documentElement, bg = () => W.document.querySelector('meta[name="theme-color"]').content;
    eq([root.dataset.pair, localStorage.getItem('ui-theme-pair')], ['vintage', 'vintage'], 'saved');
    eq(bg(), root.dataset.theme === 'light' ? '#f2e9d4' : '#1d1b18', 'browser bar colour follows');
    ok($('#sheet [data-p="vintage"]').classList.contains('on'), 'chosen');
    tap('[data-act="close"]');
    tap('[data-act="theme"]');
    eq(root.dataset.pair, 'vintage', 'still Vintage after dark/light');
    tap('[data-act="theme"]');
    tap('[data-act="settings"]'); tap('#sheet [data-act="pair"][data-p="studio"]'); tap('[data-act="close"]');
    eq(root.dataset.pair, 'studio', 'back to Studio');
});

test('undo after deleting a marker: duration from settings; Off means no Undo', async () => {
    await playAndWait(SONG_A); app('audio').pause(); markersView();
    tap('[data-act="settings"]'); tap('#sheet [data-act="setpref"][data-k="undoSec"][data-n="3"]');
    eq(pref('undoSec'), 3, 'saved');
    tap('[data-act="close"]');
    tap($$('#v-markers [data-act="editmk"]')[1]); tap('#sheet [data-act="mdel"]');
    eq([events().length, $('#toast').dataset.act, $('#toast').textContent], [3, 'undo', 'Marker deletedUndo'], 'deleted, Undo offered');
    tap('#toast');
    eq(events().map((e) => e[0]), MARKERS_A.map((e) => e.time), 'back in place');
    app('setPref')('undoSec', 0);
    app('toast')('-');      // replace the Undo toast still on screen
    tap($$('#v-markers [data-act="editmk"]')[1]); tap('#sheet [data-act="mdel"]');
    eq(events().length, 3, 'deleted');
    ok(!$('#toast').dataset.act, 'no Undo when Off');
    const d = app('getRawMarkerData')(SONG_A); d.sets.default.events = MARKERS_A; app('saveRawMarkerData')(SONG_A, d); app('refreshEventUI()');
    app('setPref')('undoSec', 5);
});

test('Edit markers: every row is an editor; label, preset (sent), time (re-sorts), delete', async () => {
    await app('connectUsbOutput')(fakeOutput('nux', 'NUX Mighty Plug'));
    tap('#v-markers .h-title'); tap('#sheet [data-act="edmode"]');
    eq([app('S.edit'), $$('#v-markers .mk.ed').length, labels('#v-markers .h-done')], [true, 4, ['Done']], 'edit mode');
    const label = $('#v-markers [data-ed="x"][data-i="2"]');
    label.focus(); typeIn(label, 'Big solo');
    app('refreshEventUI()');
    ok($('#v-markers [data-ed="x"][data-i="2"]') === label, 'not redrawn while typing');
    eq(events()[2][2], 'Big solo', 'label saved as typed');
    label.blur(); await wait(20);
    await wait(150); SENT.nux.length = 0;
    ok(app('S.edit') && $('#v-markers [data-act="edp"][data-i="1"]'), 'still editing after leaving the field');
    tap('#v-markers [data-act="edp"][data-i="1"][data-d="-1"]');
    await until(() => SENT.nux.length, 'send');
    eq([events()[1][1], $('#v-markers [data-ed="p"][data-i="1"]').value, SENT.nux], [6, '6', [[0xC0, 5]]], 'preset stepped, saved and sent');
    const t = $('#v-markers [data-ed="t"][data-i="2"]');
    t.value = '0:16'; t.dispatchEvent(new W.Event('change', { bubbles: true }));
    eq(events().map((e) => e[0]), [0, 4, 15, 16], 're-sorted');
    tap('#v-markers [data-act="eddel"][data-i="3"]');
    eq(events().length, 3, 'deleted');
    tap('#toast');
    eq(events().length, 4, 'undo');
    tap('#v-markers .h-done');
    eq([app('S.edit'), $$('#v-markers .mk.ed').length], [false, 0], 'done');
    const d = app('getRawMarkerData')(SONG_A); d.sets.default.events = MARKERS_A; app('saveRawMarkerData')(SONG_A, d); app('refreshEventUI()');
    app('disconnectAllConnections()');
});

test('pause between songs: Queue waits with an amber countdown; Play/pause freezes it; tap starts now', async () => {
    app('setPref')('gapSec', 2); app('playMode = "queue"'); app('updatePlayModeUI()');
    app('audio').dispatchEvent(new W.Event('ended'));
    await until(() => app('currentFileName') === SONG_B && app('S.cd') !== null, 'next song waiting');
    ok(app('audio').paused && $('#tCur').classList.contains('cd'), 'paused at 0:00, amber');
    ok(/^−0:0[12]$/.test($('#tCur').textContent), 'countdown shown: ' + $('#tCur').textContent);
    tap('[data-act="play"]');
    const frozen = app('S.cd'); await wait(300);
    eq(app('S.cd'), frozen, 'Play/pause freezes it');
    tap('[data-act="play"]');
    await until(() => app('S.cd') < frozen, 'counting again');
    tap('#tCur');
    eq([app('S.cd'), $('#tCur').classList.contains('cd')], [null, false], 'tap starts now');
    app('audio').pause();
});

test('pause between songs: seeking ends it and the song plays from there', async () => {
    const before = pref('gapSec');
    app('setPref')('gapSec', 5);
    for (const seek of [() => tap('[data-act="skip"][data-d="10"]'), () => app('seekToTime')(3), () => app('rewindToA()')]) {
        app('startAfterGap()');
        ok(app('S.cd') !== null, 'counting');
        let played = false; const real = app('audio').play; app('audio').play = () => { played = true; return Promise.resolve(); };
        try { seek(); } finally { app('audio').play = real; }
        eq([app('S.cd'), played, $('#tCur').classList.contains('cd')], [null, true, false], 'pause ended, playing');
        app('audio').pause();
    }
    app('setPref')('gapSec', before); app('updatePlayModeUI()');
});

test('Queue stops after the playset\'s last song', async () => {
    await playAndWait(SONG_C); app('audio').pause();
    app('audio').dispatchEvent(new W.Event('ended'));
    await wait(200);
    eq([app('currentFileName'), app('S.cd')], [SONG_C, null], 'stays on the last song');
});

test('pause between songs applies to Loop too, and the first preset goes out during the pause', async () => {
    await playAndWait(SONG_A); app('audio').pause();
    app('playMode = "loop"'); app('updatePlayModeUI()');
    eq(app('audio').loop, false, 'native loop off while a pause is set');
    await app('connectUsbOutput')(fakeOutput('nux', 'NUX Mighty Plug'));
    await wait(150); SENT.nux.length = 0;
    app('audio').currentTime = 19.9;
    app('audio').dispatchEvent(new W.Event('ended'));
    await until(() => app('S.cd') !== null, 'waiting');
    near(app('audio').currentTime, 0, 'back at 0:00');
    await until(() => SENT.nux.length, 'preset sent');
    eq(SENT.nux, [[0xC0, 2]], 'the 0:00 marker went out before the song starts');
    app('cancelGap()'); app('disconnectAllConnections()');
    app('setPref')('gapSec', 0); app('updatePlayModeUI()');
    eq(app('audio').loop, true, 'no pause: native loop again');
    app('playMode = "none"'); app('updatePlayModeUI()'); app('update()');
});

test('Edit songs: tick, select all, the action bar follows the selection', async () => {
    playsetsView();
    tap('#v-playlist .h-title'); tap('#sheet [data-act="songedit"]');
    eq([app('S.songEdit'), $$('#v-playlist .row.sedit').length, labels('#v-playlist .h-title b')], [true, 3, ['Select songs']], 'edit mode');
    ok($$('#v-playlist .selbar .cbtn').every((b) => b.disabled), 'actions greyed while nothing is ticked');
    ok(!$('#v-playlist [data-act="selremove"]'), 'no Remove in All songs');
    const before = app('currentFileName');
    tap($$('#v-playlist .row.sedit')[1]);
    eq([labels('#v-playlist .h-title b'), app('currentFileName')], [['1 of 3 selected'], before], 'ticked, not played');
    tap('#v-playlist [data-act="selall"]');
    eq(labels('#v-playlist .h-title b'), ['3 of 3 selected'], 'all');
    tap('#v-playlist [data-act="selall"]');
    eq(app('SEL.size'), 0, 'none');
});

test('Edit songs: rename in place; a taken name is refused', async () => {
    const f = $$('#v-playlist .s-name')[2];
    f.focus(); typeIn(f, 'Ballad (live).wav'); f.dispatchEvent(new W.Event('change', { bubbles: true }));
    await until(() => app('LIB.all').includes('Ballad (live).wav'), 'renamed');
    const g = $$('#v-playlist .s-name')[2];
    g.focus(); typeIn(g, SONG_A); g.dispatchEvent(new W.Event('change', { bubbles: true }));
    await until(() => $('#toast').textContent.includes('already exists'), 'refused');
    eq($$('#v-playlist .s-name')[2].value, 'Ballad (live).wav', 'field reverted');
    const done = app('renameSongInDB')('Ballad (live).wav');     // name back for the later tests, through the song menu's rename panel
    await answer(SONG_C); await done;
});

test('Edit songs: Add to…, Share, Export, and Remove with Undo', async () => {
    const pid = app('createPlayset')('Set list', []);
    tap($$('#v-playlist .row.sedit')[0]); tap($$('#v-playlist .row.sedit')[1]);
    tap('#v-playlist [data-act="seladd"]');
    tap(`#sheet [data-act="seladdto"][data-id="${pid}"]`);
    await until(() => $('#toast').textContent.startsWith('Added'), 'toast');
    eq([app('getSongsForList')(pid), $('#toast').textContent], [[SONG_A, SONG_B], 'Added 2 to Set list'], 'added');
    let shared = null, exported = [];
    stub(W.navigator, 'canShare', () => true); stub(W.navigator, 'share', async (d) => { shared = d; });
    tap('#v-playlist [data-act="selshare"]');
    await until(() => shared, 'share');
    eq(shared.files.map((f) => f.name), ['Blues in A.aem.txt', SONG_B], 'two files, each as Share would send it');
    const realExport = W.exportSong; W.exportSong = async (n) => { exported.push(n); };
    try { tap('#v-playlist [data-act="selexport"]'); await until(() => exported.length === 2, 'export'); } finally { W.exportSong = realExport; }
    eq(exported, [SONG_A, SONG_B], 'each exported');
    tap('#v-playlist .h-done');
    tap('#v-playlist .h-title'); tap(`#sheet [data-act="pickset"][data-id="${pid}"]`); await until(() => app('LIB.list').length === 2, 'playset');
    app('closeSheet()');
    tap('#v-playlist .h-title'); tap('#sheet [data-act="songedit"]');
    tap($$('#v-playlist .row.sedit')[0]);
    tap('#v-playlist [data-act="selremove"]');
    await until(() => app('LIB.list').length === 1, 'removed');
    ok(app('LIB.all').includes(SONG_A), 'still in the library');
    tap('#toast');
    await until(() => app('LIB.list').length === 2, 'undo');
    eq(app('getSongsForList')(pid), [SONG_A, SONG_B], 'back in place');
    tap('#v-playlist .h-done');
    app('setSelectedListId')(app('ALL_SONGS_LIST_ID')); await app('renderPlaylist')();
});

test('song lengths: read in the background, shown in the lists, moved on rename', async () => {
    await until(() => app('LIB.all').every((n) => n in app('loadJsonMap')(app('DURATION_MAP_KEY'))), 'all lengths read', 8000);
    const len = app('loadJsonMap')(app('DURATION_MAP_KEY'));
    eq([len[SONG_A], len[SONG_B], len[SONG_C]], [20, 12, 10], 'seconds');
    await until(() => $$('#v-playlist .row .t2').length && !$('#v-playlist .row.sedit'), 'normal list');
    eq(labels('#v-playlist .row .t2').slice(0, 3), ['0:20 · 4 markers', '0:12 · no markers', '0:10 · no markers'], 'shown in the rows');
    ok(app('SONG_MAP_KEYS').includes(app('DURATION_MAP_KEY')), 'moved by rename, removed by delete');
    tap('#v-playlist .h-title'); tap('#sheet [data-act="songedit"]');
    eq(labels('#v-playlist .s-dur').slice(0, 3), ['0:20', '0:12', '0:10'], 'and in Edit songs');
    tap('#v-playlist .h-done');
});

test('Edit songs: Delete asks first, then removes the songs and their settings', async () => {
    await app('putSongs')([wavFile('Temp3.wav', 2, 600)]); await app('renderPlaylist')();
    const m = app('loadJsonMap')(app('SPEED_MAP_KEY')); m['Temp3.wav'] = 1.2; app('saveJsonMap')(app('SPEED_MAP_KEY'), m);
    tap('#v-playlist .h-title'); tap('#sheet [data-act="songedit"]');
    tap($$('#v-playlist .row.sedit').find((r) => r.querySelector('.s-name').value === 'Temp3.wav'));
    tap('#v-playlist [data-act="seldelete"]');
    eq([app('openName'), $('#sheet h3').textContent], ['seldel', 'Delete 1 song?'], 'asks first');
    tap('#sheet [data-act="seldelok"]');
    await until(() => !app('LIB.all').includes('Temp3.wav'), 'deleted');
    ok(!('Temp3.wav' in app('loadJsonMap')(app('SPEED_MAP_KEY'))), 'settings gone');
    tap('#v-playlist .h-done');
    eq(app('S.songEdit'), false, 'left the mode');
});

/* ================= round of fixes after the first phone test ================= */

test('no browser dialogs left: long messages open a panel, short ones a toast', async () => {
    app('notify')('Short note');
    eq([$('#toast').textContent, app('openName')], ['Short note', null], 'toast');
    app('notify')('Playset import: 2 missing song(s) skipped.\n\nA.wav\nB.wav');
    await until(() => app('openName') === 'ask', 'panel');
    ok(!$('#sheet [data-act="askno"]') && $('#sheet .sh-text').textContent.includes('B.wav'), 'one OK button, the whole message');
    await answer(true);
});

test('USB: one output asks in a panel; Use Bluetooth falls through, closing connects nothing', async () => {
    const out = fakeOutput('solo', 'USB MIDI Interface');
    stub(W.navigator, 'requestMIDIAccess', async () => ({ outputs: new Map([[out.id, out]]) }));
    stub(W.navigator, 'bluetooth', { requestDevice: async () => { throw Object.assign(new Error('cancelled'), { name: 'NotFoundError' }); } });
    app('midiAccess = null');
    let flow = app('beginAddConnectionFlow')();
    await until(() => app('openName') === 'ask', 'panel');
    eq([$('#sheet h3').textContent, labels('#sheet .sh-actions button')], ['Connect USB MIDI output?', ['Use Bluetooth', 'Connect']], 'panel');
    await answer(null); await within(flow, 'flow');
    eq([app('getConnectedDevices()').length, app('connectInFlight')], [0, false], 'closed: nothing connected');
    flow = app('beginAddConnectionFlow')();
    await answer(true); await within(flow, 'flow');
    eq(app('getConnectedDevices()').map((c) => c.name), ['USB MIDI Interface'], 'connected');
    app('disconnectAllConnections()');
});

test('EQ presets: a second tap gives the stronger version, shown with +', () => {
    tap('[data-act="sound"]');
    eq($('#sheet h3').firstChild.textContent, 'EQ and Volume', 'title');
    tap('#sheet [data-act="eqp"][data-k="bass"]');
    eq(app('eqFor')(SONG_A), { b: 6, m: 0, t: -2 }, 'bass');
    tap('#sheet [data-act="eqp"][data-k="bass"]');
    eq([app('eqFor')(SONG_A), $('#sheet [data-k="bass"] span').textContent], [{ b: 10, m: 0, t: -7 }, 'Bass+'], 'stronger');
    ok($('#sheet [data-k="bass"]').classList.contains('on'), 'still lit');
    tap('#sheet [data-act="eqp"][data-k="bass"]');
    eq(app('eqFor')(SONG_A), { b: 6, m: 0, t: -2 }, 'and back');
    tap('#sheet [data-act="eqp"][data-k="flat"]'); tap('[data-act="close"]');
});

test('import / export blocks the UI (as since v1.3), but a "name already used" panel can be answered', async () => {
    /* what a finger at the centre of an element would hit */
    const hits = (el) => { const r = el.getBoundingClientRect(); return el.contains(W.document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)); };
    app('document.getElementById("sheet").style.transition = "none"');      // no sheet still sliding away over the screen
    playsetsView(); app('closeSheet()');
    const row = $('#v-playlist .row'), play = $('[data-act="play"]');
    ok(hits(row) && hits(play), 'reachable before');
    app('showIoBusy')('Importing song...');
    ok(!hits(row) && !hits(play) && !hits($('#conn')), 'list, player and top bar blocked');
    ok($('#views').inert && $('#player').inert && $('#topbar').inert, 'and out of keyboard reach');
    app('openSheet')('settings');
    ok(!hits($('#sheet [data-act="setting"]')) && $('#sheet').inert, 'an open sheet is blocked too (Export all runs from Settings)');
    const asked = app('askName')({ title: 'Song name already used', value: 'Blues in A (2).wav', ok: 'Import' });
    await until(() => app('openName') === 'ask', 'panel');
    ok(hits($('#askVal')) && hits($('#askOk')) && !$('#sheet').inert, 'the question panel is usable');
    tap('#askOk');
    eq(await asked, 'Blues in A (2).wav', 'answered');
    eq([$('#app').scrollTop, Math.round($('#topbar').getBoundingClientRect().top)], [0, 0], 'opening a name panel never shifts the app up');
    ok(!hits(row), 'still blocked after answering');
    app('hideIoBusy()');
    ok(hits(row) && !$('#views').inert, 'unblocked when done');
    app('document.getElementById("sheet").style.transition = ""');
});

test('Speed and Pitch: pitch signs are drawn icons, all centred alike', async () => {
    await playAndWait(SONG_A); app('audio').pause();
    tap('[data-act="speed"]');
    eq($('#sheet h3').firstChild.textContent, 'Speed and Pitch', 'title');
    const icons = $$('#sheet [data-act="pitch"] svg');
    eq(icons.length, 7, 'two flats, flat, natural, sharp, two sharps');
    const mids = icons.map((i) => { const r = i.getBoundingClientRect(); return Math.round(r.top + r.height / 2); });
    eq(new Set(mids).size, 1, 'same vertical centre');
    tap('[data-act="close"]');
});

/* on-screen keyboard: what the app does when the browser reports one */
test('keyboard, Android style (the page shrinks): the panel stays on screen, the player folds away', async () => {
    const frame = document.getElementById('app'), sheet = $('#sheet');
    sheet.style.transition = 'none';
    const asked = app('askName')({ title: 'Rename song', value: 'x' });
    await until(() => app('openName') === 'ask', 'panel');
    $('#askVal').focus();
    try {
        frame.style.height = '480px'; await wait(100);            // the keyboard takes the lower part of an 844 px screen
        ok(W.document.documentElement.classList.contains('kb'), 'keyboard noticed');
        eq(getComputedStyle($('#player')).display, 'none', 'player folded away');
        const r = $('#askVal').getBoundingClientRect(), ok_ = $('#askOk').getBoundingClientRect();
        ok(r.bottom <= W.innerHeight && ok_.bottom <= W.innerHeight && r.top >= 0, 'field and button visible above the keyboard');
        frame.style.width = '360px'; frame.style.height = '300px'; await wait(100);    // small phone: page now wider than tall
        eq(getComputedStyle($('#landscape-blocker')).display, 'none', 'no "rotate your device" cover while typing');
    } finally { frame.style.width = frame.style.height = ''; }
    tap('[data-act="close"]'); await asked; await wait(100);
    ok(!W.document.documentElement.classList.contains('kb') && getComputedStyle($('#player')).display !== 'none', 'all back after typing');
    sheet.style.transition = '';
});

test('keyboard, iOS style (the page keeps its size, the keyboard covers it): the panel is lifted above it', async () => {
    const sheet = $('#sheet'), vv = W.visualViewport;
    sheet.style.transition = 'none';
    const asked = app('askName')({ title: 'Rename song', value: 'x' });
    await until(() => app('openName') === 'ask', 'panel');
    $('#askVal').focus();
    Object.defineProperty(vv, 'height', { configurable: true, get: () => W.innerHeight - 340 });   // 340 px of keyboard
    try {
        app('fitKeyboard()');
        eq(W.document.documentElement.style.getPropertyValue('--kb'), '340px', 'covered height measured');
        ok($('#askOk').getBoundingClientRect().bottom <= W.innerHeight - 340, 'Save button above the keyboard');
    } finally { delete vv.height; }
    tap('[data-act="close"]'); await asked;
    app('fitKeyboard()');
    eq(W.document.documentElement.style.getPropertyValue('--kb'), '0px', 'reset');
    sheet.style.transition = '';
});

test('share target: files shared into the installed app are imported on start (as the service worker hands them over)', async () => {
    /* what sw.js does on "Share -> Audio MIDI": store the files in its inbox, then open the app with ?share-target=1 */
    const aem = new W.File([await app('packAem')(SONG_A)], 'Blues in A.aem');               // name taken: the app asks
    const set = new W.File([JSON.stringify({ version: 1, name: 'Shared set', songNames: [SONG_A, 'Missing.wav'] })], 'Shared set.aeps');
    const files = [aem, wavFile('Shared tone.wav', 2, 700), set, new W.File(['hello'], 'notes.txt', { type: 'text/plain' })];
    await new Promise((resolve, reject) => {
        const req = indexedDB.open('audio-share-target-db', 1);
        req.onupgradeneeded = () => req.result.createObjectStore('inbox', { keyPath: 'key' });
        req.onsuccess = () => { const tx = req.result.transaction('inbox', 'readwrite'); tx.objectStore('inbox').put({ key: 'pending-share-files', files, createdAt: Date.now() }); tx.oncomplete = () => { req.result.close(); resolve(); }; tx.onerror = reject; };
        req.onerror = reject;
    });
    const frame = document.createElement('iframe'), errors = [];
    frame.style.cssText = 'width:390px;height:844px;position:absolute;left:-2000px';
    await new Promise((r) => { frame.onload = r; frame.src = '../index.html?share-target=1&fresh=' + Date.now(); document.body.appendChild(frame); });
    const W2 = frame.contentWindow, a2 = (c) => W2.eval(c), q2 = (sel) => W2.document.querySelector(sel);
    W2.addEventListener('error', (e) => errors.push(e.message));
    try {
        await until(() => a2('openName') === 'ask', 'the "name already used" panel');
        ok(W2.document.getElementById('app').classList.contains('busy'), 'asked while the import blocks the UI');
        q2('#askVal').value = 'Blues in A (shared).wav'; q2('#askVal').dispatchEvent(new W2.Event('input', { bubbles: true }));
        q2('#sheet [data-act="askok"]').click();
        await until(() => q2('#toast').textContent.startsWith('Shared import:'), 'summary', 8000);
        eq(q2('#toast').textContent, 'Shared import: 2 song(s), 1 playset(s), 1 unsupported file(s)', 'summary');
        ok(a2('LIB.all').includes('Blues in A (shared).wav') && a2('LIB.all').includes('Shared tone.wav'), 'both songs in the library');
        eq(a2('getRawMarkerData')('Blues in A (shared).wav').sets.default.events.length, 4, 'the shared song kept its markers');
        eq(a2('getCustomPlaysets()').find((p) => p.name === 'Shared set')?.songNames, [SONG_A], 'playset imported, missing song skipped');
        ok(a2('openName') === 'ask' && q2('#sheet .sh-text').textContent.includes('Missing.wav'), 'the skipped song is reported in a panel');
        eq([W2.location.search, W2.document.getElementById('app').classList.contains('busy')], ['?fresh=' + new URLSearchParams(frame.src.split('?')[1]).get('fresh'), false], 'share flag removed from the address, UI unblocked');
        eq(errors, [], 'no errors');
    } finally { frame.remove(); }
});

test('connect icon is a plug without a circle, at full icon size', () => {
    const svg = $('#conn svg');
    ok(svg && !svg.classList.contains('sm') && !svg.querySelector('circle'), 'plug icon');
});

test('theme button switches dark/light and remembers it', () => {
    const before = W.document.documentElement.dataset.theme, other = before === 'light' ? 'dark' : 'light';
    tap('[data-act="theme"]');
    eq([W.document.documentElement.dataset.theme, localStorage.getItem('ui-theme')], [other, other], 'switched');
    tap('[data-act="theme"]');
    eq(W.document.documentElement.dataset.theme, before, 'back');
});

test('.aem export/import round trip keeps the song settings', async () => {
    const blob = await app('packAem')(SONG_A);
    const { metadata, audioBlob } = app('unpackAem')(await blob.arrayBuffer());
    const song = await app('getSongByName')(SONG_A);
    eq(metadata.name, SONG_A, 'name');
    eq(metadata.markerData.sets.default.events.map((e) => e.time), MARKERS_A.map((e) => e.time), 'markers');
    eq(metadata.speed, 1, 'speed');
    eq(audioBlob.size, song.data.size, 'audio bytes');
});
