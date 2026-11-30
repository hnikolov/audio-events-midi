# Tests for Audio Events MIDI

No dependencies, no build: the tests run in a normal browser.

1. Start a local web server in the repo root, for example:
   ```
   python -m http.server 8123
   ```
2. Open <http://localhost:8123/tests/>.

The page loads the app (`../index.html`) in a frame and drives it like a user (taps, sliders, sheets), with short generated test tones as songs. The tab title shows `PASS n/n` or `FAIL k/n`.

**The tests clear this site's storage before running**, which is why they refuse to run anywhere but localhost. Your real library lives on the deployed site and is not touched.

- `tests/index.html`: the harness (`test`, `eq`, `ok`, `near`, `until`, and `app('expr')`, which reads the app's top-level variables).
- `app.test.js`: the tests. They run in order and share one app instance; the "library" test seeds the songs that later tests use.

When you add or change a feature, add its tests to `app.test.js`.
