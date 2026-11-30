# Rebuilding the 27 s cut

Everything is generated; nothing here is hand-edited footage. Run from `work/tools/`.
`work/footage/` and `work/frames/` are not committed (about 400 MB and 800 MB), so a rebuild
starts at step 1.

0. Server on the in-memory store, from the repo root (never touches Supabase):

       PHYLO_STORE=memory PHYLO_DEMO_ENGINEER_SWITCHING=true PHYLO_INGEST_TOKEN=brag-ingest \
       PHYLO_RESET_KEY=brag-reset ANTHROPIC_API_KEY= npx next dev -p 3230

1. `node capture.mjs` records four clips to `../footage/` at 3840×2160 (about 8 minutes):
   `twin`, `flow`, `running` and `catch`. `ONLY=catch node capture.mjs` re-records just the
   second take (`running` and `catch`). `PREVIEW=1` is a quick low-res pass.
2. `node node-rects.mjs` adds the graph node positions; `node rig-output.mjs` saves the rig
   script's real stdout for the terminal.
3. `node events.mjs`, then `uv run --with numpy --with scipy python music.py`, writes the
   soundtrack to `../audio/` (`mix.wav`, plus `music.wav` and `sfx.wav` as stems).
   `audio-check.py` prints levels per second and checks the low end against the beat grid.
4. `node render.mjs --stills 2.5,24` for check stills; `node render.mjs` for all 810 frames;
   `frame-check.py ../frames` looks for dropped images and frozen stretches.
5. `./encode.sh` writes `../../brag.mp4` and the cover `../../brag.jpg` (the frame at 24 s).

## Changing things

- **Timing and copy**: cut times and the total length are in `timeline.js` and nowhere else;
  captions and camera moves are in `video.html`. Sounds, the frame count and the cover frame
  follow the same timeline, so re-run steps 3–5 after a timing change. A cut can be lengthened
  until its take runs out (`footage/meta.json` has each take's length); the voice cut already
  holds on its last frame.
- **Your own music**: keep `audio/sfx.wav` (the UI sounds, already in A minor at 120 BPM), mix it
  with your track into one WAV and run `./encode.sh that.wav`. Cuts sit on a 0.5 s grid.
- **A real voice**: the capture bar is driven by a scripted speech recogniser
  (`FAKE_SPEECH` in `lib.mjs`). Word timings are in `events.json` if you record the line to match.
