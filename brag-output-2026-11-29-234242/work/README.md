# Rebuilding the 20 s cut

Everything is generated; nothing here is hand-edited footage. Run from `work/tools/`.
`work/footage/` and `work/frames/` are not committed (about 340 MB and 600 MB), so a rebuild
starts at step 1.

0. Server on the in-memory store, from the repo root (never touches Supabase):

       PHYLO_STORE=memory PHYLO_DEMO_ENGINEER_SWITCHING=true PHYLO_INGEST_TOKEN=brag-ingest \
       PHYLO_RESET_KEY=brag-reset ANTHROPIC_API_KEY= npx next dev -p 3230

1. `node capture.mjs` records the three clips to `../footage/` at 3840×2160 (about 6 minutes).
   `PREVIEW=1 node capture.mjs` is a quick low-res pass for checking choreography.
2. `node node-rects.mjs` adds the graph node positions; `node rig-output.mjs` saves the rig
   script's real stdout for the terminal in cut 7.
3. `node events.mjs`, then `uv run --with numpy --with scipy python music.py`, writes the
   soundtrack to `../audio/` (`mix.wav`, plus `music.wav` and `sfx.wav` as stems).
4. `node render.mjs --stills 3.0,12.9` for check stills; `node render.mjs` for all 600 frames.
5. `./encode.sh` writes `../../brag.mp4` and `../../brag.jpg`.

## Changing things

- **Timing and copy**: cut times are in `timeline.js`; captions and camera moves are in
  `video.html`. Sounds follow the same timeline, so re-run steps 3–5 after a timing change.
- **Your own music**: keep `audio/sfx.wav` (the UI sounds, already in A minor at 120 BPM), mix it
  with your track into one WAV and run `./encode.sh that.wav`. Cuts sit on a 0.5 s grid.
- **A real voice**: the capture bar is driven by a scripted speech recogniser
  (`FAKE_SPEECH` in `lib.mjs`). Word timings are in `events.json` if you record the line to match.
