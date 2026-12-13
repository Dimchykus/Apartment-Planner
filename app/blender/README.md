# Render the flat in Blender

Needs [Blender](https://www.blender.org) 4.2 or newer (from blender.org or Steam).

## From the app

```bash
npm run render-helper
```

Keep it running, open the app, then menu -> **Share & backup** -> **Render in Blender** -> **Render**.
Images and a `.blend` of the whole flat go to `~/Pictures/FlatPlanner/<flat>-<time>/`.

On an M1 Pro a Full HD image takes about 2.5 minutes at Good quality (19 images: about 45 minutes); Draft is much faster.

Using the deployed site instead of localhost: start the helper with `npm run render-helper -- --allow https://your-site`.

## Without the helper (also phones)

**Download render file** saves one `.py` with the flat inside. On a computer with Blender:

```bash
/Applications/Blender.app/Contents/MacOS/Blender -b -P ~/Downloads/render-48.py
```

Extra switches go after `--`: `--angles 2 --size 1280x720 --samples 48 --lighting night --lamps on --rooms r1,r4 --out DIR --no-render`.

Blender outside the usual places: set `BLENDER=/path/to/blender` for the helper.
