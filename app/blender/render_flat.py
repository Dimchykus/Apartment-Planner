"""Flat Planner -> Blender: builds the exported flat and renders every chosen room from several angles (Cycles).

    blender -b -P flat-render.py                                     (file downloaded from the app, data inside)
    blender -b -P render_flat.py -- --data flat.json [--out DIR]     (script and data apart)

Extra switches after `--`: --rooms id,id  --angles N  --size WxH  --samples N  --lighting day|sunset|night
--lamps auto|on|off  --no-render (only build and save the .blend).
Everything is procedural: no downloaded models or textures. Input axes are three.js (y up), Blender is z up.
"""
import argparse
import base64
import colorsys
import json
import math
import os
import random
import sys
import time

import bmesh
import bpy
import numpy as np
from mathutils import Matrix, Vector, noise

EMBEDDED = None  # __EMBED__

C3 = Matrix(((1, 0, 0, 0), (0, 0, -1, 0), (0, 1, 0, 0), (0, 0, 0, 1)))  # three.js -> Blender
rnd = random.Random(7)


def B(x, y, z):
    """A three.js point in Blender coordinates."""
    return Vector((x, -z, y))


# ---------------------------------------------------------------- input

def load_input():
    argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
    ap = argparse.ArgumentParser(prog='render_flat')
    ap.add_argument('--data')
    ap.add_argument('--out')
    ap.add_argument('--rooms')
    ap.add_argument('--angles', type=int)
    ap.add_argument('--size')
    ap.add_argument('--samples', type=int)
    ap.add_argument('--lighting', choices=['day', 'sunset', 'night'])
    ap.add_argument('--lamps', choices=['auto', 'on', 'off'])
    ap.add_argument('--no-render', action='store_true')
    a = ap.parse_args(argv)
    if a.data:
        with open(a.data, encoding='utf-8') as f:
            data = json.load(f)
    elif EMBEDDED:
        data = json.loads(base64.b64decode(EMBEDDED).decode('utf-8'))
    else:
        sys.exit('No flat data: pass --data flat.json')
    o = data.setdefault('options', {})
    for key in ('angles', 'samples', 'lighting', 'lamps'):
        if getattr(a, key) is not None:
            o[key] = getattr(a, key)
    if a.rooms:
        o['rooms'] = a.rooms.split(',')
    if a.size:
        o['width'], o['height'] = (int(v) for v in a.size.lower().split('x'))
    o.setdefault('rooms', [r['id'] for r in data['rooms'] if not r['skip']])
    o.setdefault('angles', 3)
    o.setdefault('width', 1920)
    o.setdefault('height', 1080)
    o.setdefault('samples', 160)
    o.setdefault('lighting', 'day')
    o.setdefault('lamps', 'auto')
    out = a.out or o.get('outDir') or os.path.join('~', 'Pictures', 'FlatPlanner',
                                                   safe_name(data['name']) + '-' + time.strftime('%Y%m%d-%H%M%S'))
    out = os.path.abspath(os.path.expanduser(out))
    return data, o, out, a.no_render


def safe_name(s):
    return ''.join(c if c.isalnum() or c in '-_' else '_' for c in s).strip('_') or 'flat'


# ---------------------------------------------------------------- colour and textures

def lin(v):
    return v / 12.92 if v <= 0.04045 else ((v + 0.055) / 1.055) ** 2.4


def srgb(hexc):
    h = hexc.lstrip('#')
    return tuple(int(h[i:i + 2], 16) / 255 for i in (0, 2, 4))


def rgba(hexc, k=1.0):
    return tuple(lin(min(1.0, v * k)) for v in srgb(hexc)) + (1.0,)


def value_noise(n, cells_x, cells_y, seed):
    """Tileable value noise, n x n, values 0..1."""
    g = np.random.default_rng(seed).random((cells_y, cells_x))
    x = np.arange(n) * cells_x / n
    y = np.arange(n) * cells_y / n
    xi, yi = x.astype(int), y.astype(int)
    xf, yf = x - xi, y - yi
    xf, yf = xf * xf * (3 - 2 * xf), yf * yf * (3 - 2 * yf)
    a = g[np.ix_(yi % cells_y, xi % cells_x)]
    b = g[np.ix_(yi % cells_y, (xi + 1) % cells_x)]
    c = g[np.ix_((yi + 1) % cells_y, xi % cells_x)]
    d = g[np.ix_((yi + 1) % cells_y, (xi + 1) % cells_x)]
    return (a * (1 - xf) + b * xf) * (1 - yf[:, None]) + (c * (1 - xf) + d * xf) * yf[:, None]


def image(name, rgb, data=False):
    """numpy (h, w, 3) or (h, w) in 0..1 -> packed Blender image."""
    if rgb.ndim == 2:
        rgb = np.repeat(rgb[:, :, None], 3, axis=2)
    h, w = rgb.shape[:2]
    img = bpy.data.images.new(name, w, h, alpha=True)
    if data:
        img.colorspace_settings.name = 'Non-Color'
    px = np.ones((h, w, 4), dtype=np.float32)
    px[:, :, :3] = np.clip(rgb, 0, 1)
    img.pixels.foreach_set(px.ravel())
    img.pack()
    return img


_cache = {}


def cached(fn):
    def wrap(*a):
        key = (fn.__name__,) + a
        if key not in _cache:
            _cache[key] = fn(*a)
        return _cache[key]
    return wrap


def grain_field(n, seed, rings=18):
    """Wood figure running along x: long wavy growth lines plus fine pores."""
    y = np.linspace(0, 1, n, endpoint=False)[:, None]
    warp = value_noise(n, 3, 6, seed) * 0.09 + value_noise(n, 6, 14, seed + 1) * 0.025
    lines = 0.5 + 0.5 * np.sin((y + warp) * rings * 2 * math.pi + value_noise(n, 2, 9, seed + 2) * 9)
    lines = lines ** 1.6
    broad = value_noise(n, 3, 11, seed + 3)
    fine = value_noise(n, 90, 512, seed + 4)
    return np.clip(0.22 * lines + 0.5 * broad + 0.28 * fine, 0, 1)


@cached
def wood_images():
    g = grain_field(1024, 11)
    return image('wood_shade', 0.86 + 0.22 * g), image('wood_bump', g, data=True)


@cached
def fabric_bump():
    n = 512
    i = np.arange(n)
    weave = 0.5 + 0.25 * np.sin(i * math.pi / 3)[None, :] * np.sign(np.sin(i * math.pi / 6))[:, None] \
        + 0.25 * np.sin(i * math.pi / 3)[:, None] * -np.sign(np.sin(i * math.pi / 6))[None, :]
    return image('weave', np.clip(weave * 0.6 + value_noise(n, 180, 180, 5) * 0.4, 0, 1), data=True)


def plank_floor(tone, spread, plank_w, plank_l, size_m, seed, herringbone=False, n=2048):
    """Returns (albedo, height). The image covers size_m x size_m metres and tiles."""
    ys, xs = np.mgrid[0:n, 0:n].astype(np.float32) * (size_m / n)
    g = grain_field(1024, seed, rings=24)
    g = np.tile(g, (2, 2))[:n, :n]
    rs = np.random.default_rng(seed)
    if herringbone:
        # classic herringbone: planks of l x w (l = k*w) alternating horizontal / vertical on a w grid
        w = plank_w
        k = max(2, int(round(plank_l / w)))
        cx, cy = np.floor(xs / w).astype(int), np.floor(ys / w).astype(int)
        m = (cx - cy) % (2 * k)
        horiz = m < k
        start_x = cx - np.where(horiz, m, 0)
        start_y = cy - np.where(horiz, 0, 2 * k - 1 - m)
        ids = (start_x * 7919 + start_y * 104729 + horiz) % 997
        u = np.where(horiz, xs - start_x * w, ys - start_y * w)
        v = np.where(horiz, ys - cy * w, xs - cx * w)
        length = k * w
    else:
        row = np.floor(ys / plank_w).astype(int)
        off = rs.random(997)[row % 997] * plank_l
        col = np.floor((xs + off) / plank_l).astype(int)
        ids = (row * 131 + col % max(1, int(round(size_m / plank_l)))) % 997
        u = (xs + off) % plank_l
        v = ys % plank_w
        length = plank_l
    var = rs.random(997)[ids]
    shift = rs.integers(0, n, 997)[ids]
    ui = (u / size_m * n).astype(int)
    vi = (v / size_m * n).astype(int)
    grain = g[(vi + shift) % n, (ui + shift * 3) % n]
    edge = np.minimum(np.minimum(v, plank_w - v), np.minimum(u, length - u))
    joint = np.clip(edge / 0.0022, 0, 1)
    shade = (1 + (var - 0.5) * spread) * (0.88 + 0.22 * grain) * (0.6 + 0.4 * joint)
    base = np.array(srgb(tone), dtype=np.float32)
    albedo = base * shade[:, :, None]
    albedo[:, :, 0] *= 1 + (rs.random(997)[ids] - 0.5) * 0.06
    height = joint * 0.85 + grain * 0.15
    return albedo, height


def tile_floor(tone, grout, tile, size_m, var, seed, veins=False, n=2048):
    ys, xs = np.mgrid[0:n, 0:n].astype(np.float32) * (size_m / n)
    ix, iy = np.floor(xs / tile).astype(int), np.floor(ys / tile).astype(int)
    rs = np.random.default_rng(seed)
    ids = (ix * 37 + iy * 101) % 997
    edge = np.minimum(np.minimum(xs % tile, tile - xs % tile), np.minimum(ys % tile, tile - ys % tile))
    joint = np.clip((edge - 0.0012) / 0.0015, 0, 1)
    cloud = value_noise(n, 9, 9, seed) * 0.6 + value_noise(n, 70, 70, seed + 1) * 0.4
    body = np.array(srgb(tone), dtype=np.float32) * ((1 + (rs.random(997)[ids] - 0.5) * var) * (0.95 + 0.1 * cloud))[:, :, None]
    if veins:
        wx = xs / size_m + value_noise(n, 6, 6, seed + 2) * 0.35 + value_noise(n, 25, 25, seed + 3) * 0.06
        wy = ys / size_m + value_noise(n, 5, 5, seed + 4) * 0.35
        v = np.abs(np.sin((wx * 3 + wy * 2) * math.pi))
        v2 = np.abs(np.sin((wx * 5 - wy * 4) * math.pi + 1.3))
        vein = np.exp(-v / 0.035) * 0.8 + np.exp(-v2 / 0.02) * 0.45
        vein *= value_noise(n, 7, 7, seed + 5)
        body = body * (1 - vein[:, :, None] * 0.55)
    albedo = body * joint[:, :, None] + np.array(srgb(grout), dtype=np.float32) * (1 - joint[:, :, None])
    return albedo, joint


@cached
def floor_maps(fid):
    """(albedo image, height image, metres covered, roughness)."""
    if fid == 'parquet':
        a, h, s, r = *plank_floor('#ab8663', 0.26, 0.09, 0.6, 2.4, 3), 2.4, 0.34
    elif fid == 'herringbone':
        a, h, s, r = *plank_floor('#a97c4e', 0.34, 0.09, 0.45, 1.8, 4, herringbone=True), 1.8, 0.34
    elif fid == 'laminate':
        a, h, s, r = *plank_floor('#d6bd97', 0.16, 0.19, 1.2, 2.4, 5), 2.4, 0.4
    elif fid == 'darkwood':
        a, h, s, r = *plank_floor('#5c3f2b', 0.3, 0.14, 1.2, 2.4, 6), 2.4, 0.3
    elif fid == 'tile':
        a, h, s, r = *tile_floor('#c3c7ca', '#8d9296', 0.6, 2.4, 0.06, 7), 2.4, 0.24
    elif fid == 'tileWarm':
        a, h, s, r = *tile_floor('#d8cbb7', '#a89c8a', 0.6, 2.4, 0.05, 8), 2.4, 0.24
    elif fid == 'marble':
        a, h, s, r = *tile_floor('#eeebe6', '#c9c5be', 0.8, 2.4, 0.03, 9, veins=True), 2.4, 0.1
    elif fid == 'stone':
        a, h, s, r = *tile_floor('#6f6a64', '#3d3a36', 0.6, 2.4, 0.2, 10), 2.4, 0.45
    else:
        n = 1024
        noisy = value_noise(n, 12, 12, 12) * 0.5 + value_noise(n, 90, 90, 13) * 0.3 + value_noise(n, 512, 512, 14) * 0.2
        base = np.array(srgb('#a4a6a8' if fid == 'concrete' else '#cbc2b6'), dtype=np.float32)
        amp = 0.18 if fid == 'concrete' else 0.3
        a, h = base * (1 - amp / 2 + amp * noisy)[:, :, None], noisy
        s, r = (2.5, 0.55) if fid == 'concrete' else (1.0, 0.95)
    return image('floor_' + fid, a), image('floor_' + fid + '_h', h, data=True), s, r


# ---------------------------------------------------------------- materials

def node(nt, kind, x=0, y=0, **props):
    n = nt.nodes.new(kind)
    n.location = (x, y)
    for k, v in props.items():
        setattr(n, k, v)
    return n


def setin(n, name, value):
    s = n.inputs.get(name)
    if s is not None:
        s.default_value = value


def new_material(name):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    nt.nodes.clear()
    out = node(nt, 'ShaderNodeOutputMaterial', 600, 0)
    bsdf = node(nt, 'ShaderNodeBsdfPrincipled', 250, 0)
    nt.links.new(bsdf.outputs['BSDF'], out.inputs['Surface'])
    return m, nt, bsdf, out


def uv_image(nt, img, scale, x=-600, y=0):
    """Image sampled with the metre UVs, one repeat every `scale` metres."""
    uv = node(nt, 'ShaderNodeUVMap', x - 400, y, uv_map='uv')
    mp = node(nt, 'ShaderNodeMapping', x - 200, y)
    mp.inputs['Scale'].default_value = (1 / scale[0], 1 / scale[1], 1)
    tx = node(nt, 'ShaderNodeTexImage', x, y)
    tx.image = img
    nt.links.new(uv.outputs['UV'], mp.inputs['Vector'])
    nt.links.new(mp.outputs['Vector'], tx.inputs['Vector'])
    return tx


def add_bump(nt, bsdf, height_socket, distance, strength=1.0):
    b = node(nt, 'ShaderNodeBump', 0, -300)
    b.inputs['Distance'].default_value = distance
    b.inputs['Strength'].default_value = strength
    nt.links.new(height_socket, b.inputs['Height'])
    nt.links.new(b.outputs['Normal'], bsdf.inputs['Normal'])


def noise_bump(nt, bsdf, scale, distance):
    tc = node(nt, 'ShaderNodeNewGeometry', -500, -300)
    nz = node(nt, 'ShaderNodeTexNoise', -250, -300)
    nz.inputs['Scale'].default_value = scale
    nt.links.new(tc.outputs['Position'], nz.inputs['Vector'])
    add_bump(nt, bsdf, nz.outputs['Fac'], distance)


def multiply(nt, colour, socket, x=50, y=200):
    mx = node(nt, 'ShaderNodeMix', x, y, data_type='RGBA', blend_type='MULTIPLY')
    mx.inputs[0].default_value = 1.0
    mx.inputs[6].default_value = colour
    nt.links.new(socket, mx.inputs[7])
    return mx.outputs[2]


@cached
def M(kind, colour='#ffffff', rough=0.5, extra=0.0):
    """One material per (kind, colour, roughness)."""
    m, nt, p, out = new_material(f'{kind}_{colour}_{rough:.2f}')
    col = rgba(colour)
    setin(p, 'Base Color', col)
    setin(p, 'Roughness', rough)
    if kind == 'paint':  # wall / ceiling paint with a faint roller texture
        noise_bump(nt, p, 260, 0.0006)
    elif kind == 'lacquer':
        setin(p, 'Coat Weight', 0.25 if rough < 0.3 else 0.08)
        setin(p, 'Coat Roughness', 0.08)
        noise_bump(nt, p, 420, 0.00012)
    elif kind == 'plain':
        pass
    elif kind == 'ceramic':
        setin(p, 'Coat Weight', 0.6)
        setin(p, 'Coat Roughness', 0.03)
    elif kind == 'wood':
        shade, bump = wood_images()
        tx = uv_image(nt, shade, (1.1, 0.55))
        nt.links.new(multiply(nt, col, tx.outputs['Color']), p.inputs['Base Color'])
        add_bump(nt, p, uv_image(nt, bump, (1.1, 0.55), y=-400).outputs['Color'], 0.0005)
        setin(p, 'Coat Weight', 0.12)
    elif kind in ('fabric', 'weave_coarse'):
        big = kind == 'weave_coarse'
        tx = uv_image(nt, fabric_bump(), (0.5, 0.5) if big else (0.22, 0.22))
        ramp = node(nt, 'ShaderNodeMapRange', -250, 100)
        ramp.inputs['To Min'].default_value = 0.78 if big else 0.86
        ramp.inputs['To Max'].default_value = 1.16 if big else 1.1
        nt.links.new(tx.outputs['Color'], ramp.inputs['Value'])
        nt.links.new(multiply(nt, col, ramp.outputs['Result']), p.inputs['Base Color'])
        add_bump(nt, p, tx.outputs['Color'], 0.003 if big else 0.0011)
        setin(p, 'Roughness', 0.92)
        setin(p, 'Sheen Weight', 0.35)
        setin(p, 'Sheen Roughness', 0.5)
        setin(p, 'Specular IOR Level', 0.25)
    elif kind == 'metal':
        setin(p, 'Metallic', 1.0)
        setin(p, 'Roughness', max(0.18, rough))
        noise_bump(nt, p, 900, 0.00008)
    elif kind == 'coated_metal':  # powder coat / brushed appliance fronts
        setin(p, 'Metallic', 0.75)
        noise_bump(nt, p, 700, 0.0001)
    elif kind == 'mirror':
        setin(p, 'Base Color', (0.86, 0.88, 0.89, 1))
        setin(p, 'Metallic', 1.0)
        setin(p, 'Roughness', 0.015)
    elif kind == 'screen':
        setin(p, 'Base Color', (0.004, 0.005, 0.007, 1))
        setin(p, 'Roughness', 0.07)
        setin(p, 'Coat Weight', 0.4)
    elif kind == 'stone':  # worktops
        tc = node(nt, 'ShaderNodeNewGeometry', -900, 200)
        nz = node(nt, 'ShaderNodeTexNoise', -650, 200)
        nz.inputs['Scale'].default_value = 90
        nz.inputs['Detail'].default_value = 8
        rg = node(nt, 'ShaderNodeMapRange', -300, 200)
        rg.inputs['From Min'].default_value = 0.35
        rg.inputs['From Max'].default_value = 0.65
        rg.inputs['To Min'].default_value = 0.7
        rg.inputs['To Max'].default_value = 1.5
        nt.links.new(tc.outputs['Position'], nz.inputs['Vector'])
        nt.links.new(nz.outputs['Fac'], rg.inputs['Value'])
        nt.links.new(multiply(nt, col, rg.outputs['Result']), p.inputs['Base Color'])
    elif kind == 'leaf':
        setin(p, 'Specular IOR Level', 0.35)
        setin(p, 'Subsurface Weight', 0.0)
        noise_bump(nt, p, 60, 0.002)
    elif kind == 'window_glass':
        tr = node(nt, 'ShaderNodeBsdfTransparent', 100, 250)
        gl = node(nt, 'ShaderNodeBsdfGlossy', 100, 100)
        gl.inputs['Roughness'].default_value = 0.0
        mix = node(nt, 'ShaderNodeMixShader', 450, 100)
        mix.inputs['Fac'].default_value = 0.045
        nt.links.new(tr.outputs['BSDF'], mix.inputs[1])
        nt.links.new(gl.outputs['BSDF'], mix.inputs[2])
        nt.links.new(mix.outputs['Shader'], out.inputs['Surface'])
    elif kind == 'glass':
        # real glass for the camera, clear for shadow rays, so daylight gets through
        setin(p, 'Base Color', (0.92, 0.97, 0.98, 1))
        setin(p, 'Roughness', 0.02)
        setin(p, 'Transmission Weight', 1.0)
        setin(p, 'IOR', 1.45)
        lp = node(nt, 'ShaderNodeLightPath', 100, 400)
        tr = node(nt, 'ShaderNodeBsdfTransparent', 250, 250)
        mix = node(nt, 'ShaderNodeMixShader', 450, 100)
        nt.links.new(lp.outputs['Is Shadow Ray'], mix.inputs['Fac'])
        nt.links.new(p.outputs['BSDF'], mix.inputs[1])
        nt.links.new(tr.outputs['BSDF'], mix.inputs[2])
        nt.links.new(mix.outputs['Shader'], out.inputs['Surface'])
    elif kind == 'sheer':  # thin curtain
        setin(p, 'Alpha', 0.55)
        setin(p, 'Roughness', 0.9)
        setin(p, 'Transmission Weight', 0.3)
    elif kind == 'emit':
        setin(p, 'Emission Color', col)
        setin(p, 'Emission Strength', extra)
    return m


@cached
def floor_material(fid):
    albedo, height, size, rough = floor_maps(fid)
    m, nt, p, _ = new_material('floor_' + fid)
    nt.links.new(uv_image(nt, albedo, (size, size)).outputs['Color'], p.inputs['Base Color'])
    add_bump(nt, p, uv_image(nt, height, (size, size), y=-400).outputs['Color'], 0.0016 if fid != 'carpet' else 0.006)
    setin(p, 'Roughness', rough)
    return m


# ---------------------------------------------------------------- geometry

def link(obj, coll):
    coll.objects.link(obj)
    return obj


def collection(name):
    c = bpy.data.collections.new(name)
    bpy.context.scene.collection.children.link(c)
    return c


def mesh_obj(name, verts, faces, matrix, mat, coll, uvs=None, smooth=True, sharp=40):
    """Vertices are in local three.js coordinates; matrix takes them to three.js world."""
    mx = C3 @ matrix
    co = [mx @ Vector(v) for v in verts]
    if matrix.determinant() < 0:
        faces = [f[::-1] for f in faces]
        if uvs:
            uvs = [u[::-1] for u in uvs]
    me = bpy.data.meshes.new(name)
    me.from_pydata(co, [], faces)
    if uvs:
        layer = me.uv_layers.new(name='uv')
        i = 0
        for fu in uvs:
            for u in fu:
                layer.data[i].uv = u
                i += 1
    mats = mat if isinstance(mat, list) else [mat]
    for m in mats:
        me.materials.append(m)
    if smooth:
        for poly in me.polygons:
            poly.use_smooth = True
        me.set_sharp_from_angle(angle=math.radians(sharp))
    return link(bpy.data.objects.new(name, me), coll)


def box_uvs(verts, faces, size, offset):
    """Metre UVs per face, u along the longer side of the part (so wood grain runs the right way)."""
    out = []
    for f in faces:
        a, b, c = Vector(verts[f[0]]), Vector(verts[f[1]]), Vector(verts[f[2]])
        nrm = (b - a).cross(c - a)
        drop = max(range(3), key=lambda i: abs(nrm[i]))
        ax = sorted((i for i in range(3) if i != drop), key=lambda i: -size[i])
        out.append([(verts[i][ax[0]] + offset[0], verts[i][ax[1]] + offset[1]) for i in f])
    return out


def rounded_box(size, r, mid=1, bevel=3):
    """Box with rounded edges: a gridded cube whose points are pushed onto the rounded surface.
    Returns verts, faces."""
    h = [max(s, 0.001) / 2 for s in size]
    r = max(0.0, min(r, min(h) * 0.98))
    axes = []
    for i in range(3):
        if r <= 1e-5:
            pts = [-h[i] + 2 * h[i] * k / mid for k in range(mid + 1)]
        else:
            ang = [r * math.tan(math.radians(45 * k / bevel)) for k in range(bevel + 1)]
            side = [-h[i] + r - a for a in reversed(ang)]  # -h .. -h+r
            inner = h[i] - r
            middle = [-inner + 2 * inner * k / mid for k in range(1, mid)]
            pts = side + middle + [-v for v in reversed(side)]
        axes.append(pts)
    verts, index, faces = [], {}, []

    def vid(p):
        if r > 1e-5:
            c = [max(-(h[i] - r), min(h[i] - r, p[i])) for i in range(3)]
            d = Vector([p[i] - c[i] for i in range(3)])
            if d.length > 1e-9:
                d = d.normalized() * r
            p = [c[i] + d[i] for i in range(3)]
        key = tuple(round(v, 6) for v in p)
        if key not in index:
            index[key] = len(verts)
            verts.append(key)
        return index[key]

    for axis in range(3):
        u, v = (axis + 1) % 3, (axis + 2) % 3
        for sign in (-1, 1):
            grid = []
            for a in axes[u]:
                row = []
                for b in axes[v]:
                    p = [0.0] * 3
                    p[axis], p[u], p[v] = sign * h[axis], a, b
                    row.append(vid(p))
                grid.append(row)
            for i in range(len(axes[u]) - 1):
                for j in range(len(axes[v]) - 1):
                    q = [grid[i][j], grid[i + 1][j], grid[i + 1][j + 1], grid[i][j + 1]]
                    if sign < 0:
                        q.reverse()
                    q = list(dict.fromkeys(q))
                    if len(q) > 2:
                        faces.append(q)
    return verts, faces


def puff(verts, size, amount, wrinkle, seed):
    """Cushion look: faces bulge out in the middle, with soft creases."""
    h = [max(s, 0.001) / 2 for s in size]
    thin = min(range(3), key=lambda i: h[i])
    out = []
    for p in verts:
        q = Vector(p)
        u, v = [i for i in range(3) if i != thin]
        bulge = max(0.0, 1 - (p[u] / h[u]) ** 2) * max(0.0, 1 - (p[v] / h[v]) ** 2)
        q[thin] += amount * bulge ** 0.7 * (p[thin] / h[thin])
        if wrinkle:
            n = noise.noise_vector(Vector(p) * 7 + Vector((seed, seed * 2, seed * 3)))
            q += n * wrinkle
        out.append(tuple(q))
    return out


def add_box(name, size, r, matrix, mat, coll, soft=0.0, wrinkle=0.0):
    r_eff = r
    if soft:
        r_eff = max(r, min(size) * 0.3)
        mid = max(6, min(40, int(max(size) / 0.04)))
    else:
        mid = 1
    verts, faces = rounded_box(size, r_eff, mid=mid, bevel=4 if soft else 3)
    offset = (rnd.random() * 3, rnd.random() * 3)
    uvs = box_uvs(verts, faces, size, offset)
    if soft:
        verts = puff(verts, size, soft, wrinkle, rnd.random() * 50)
    return mesh_obj(name, verts, faces, matrix, mat, coll, uvs, sharp=80 if soft else 50)


def lathe(profile, seg=64, close=True):
    """Revolve [(radius, y)] around y. Returns verts, faces, uvs."""
    verts, faces, uvs = [], [], []
    n = len(profile)
    length = [0.0]
    for i in range(1, n):
        length.append(length[-1] + math.dist(profile[i], profile[i - 1]))
    rmax = max(p[0] for p in profile) or 1
    for k in range(seg):
        a = 2 * math.pi * k / seg
        for rad, y in profile:
            verts.append((rad * math.cos(a), y, rad * math.sin(a)))
    for k in range(seg):
        k2 = (k + 1) % seg
        for i in range(n - 1):
            f = [k * n + i, k * n + i + 1, k2 * n + i + 1, k2 * n + i]
            u0, u1 = 2 * math.pi * rmax * k / seg, 2 * math.pi * rmax * (k + 1) / seg
            uv = [(u0, length[i]), (u0, length[i + 1]), (u1, length[i + 1]), (u1, length[i])]
            if profile[i][0] < 1e-6 and profile[i + 1][0] < 1e-6:
                continue
            if abs(profile[i + 1][1] - profile[i][1]) < 0.3 * abs(profile[i + 1][0] - profile[i][0]):
                uv = [(verts[v][0], verts[v][2]) for v in f]
            faces.append(f)
            uvs.append(uv)
    return verts, faces, uvs


def add_lathe(name, profile, matrix, mat, coll, seg=64, sharp=40):
    v, f, u = lathe(profile, seg)
    ob = mesh_obj(name, v, f, matrix, mat, coll, u, sharp=sharp)
    me = ob.data
    bm = bmesh.new()
    bm.from_mesh(me)
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-6)
    bm.to_mesh(me)
    bm.free()
    return ob


def cylinder_profile(rt, rb, h, open_):
    b = min(0.004, h * 0.2, max(rt, rb) * 0.2)
    if open_:  # a thin shell (lamp shades)
        t = 0.004
        return [(rb, -h / 2), (rt, h / 2), (rt - t, h / 2), (max(rb - t, 0.001), -h / 2), (rb, -h / 2)]
    return [(0, -h / 2), (max(rb - b, 0), -h / 2), (rb, -h / 2 + min(b, rb)), (rt, h / 2 - min(b, rt)), (max(rt - b, 0), h / 2), (0, h / 2)]


def sphere_profile(r, th0, th):
    n = 24
    outer = [(max(0.0, r * math.sin(th0 + th * i / n)), r * math.cos(th0 + th * i / n)) for i in range(n + 1)]
    if th0 + th >= math.pi - 1e-3:
        return outer[::-1]
    t = 0.005  # dome: give it a wall thickness
    inner = [(max(0.0, x * (r - t) / r), y * (r - t) / r) for x, y in outer]
    return inner + outer[::-1]


def add_torus(name, R, tube, matrix, mat, coll):
    n, m_ = 64, 16
    verts, faces = [], []
    for i in range(n):
        a = 2 * math.pi * i / n
        for j in range(m_):
            b = 2 * math.pi * j / m_
            verts.append(((R + tube * math.cos(b)) * math.cos(a), (R + tube * math.cos(b)) * math.sin(a), tube * math.sin(b)))
    for i in range(n):
        for j in range(m_):
            faces.append([i * m_ + j, ((i + 1) % n) * m_ + j, ((i + 1) % n) * m_ + (j + 1) % m_, i * m_ + (j + 1) % m_])
    return mesh_obj(name, verts, faces, matrix, mat, coll, sharp=80)


def tube_path(name, points, radius, mat, coll):
    """A rounded tube through Blender-world points (taps, stems, rails)."""
    cu = bpy.data.curves.new(name, 'CURVE')
    cu.dimensions = '3D'
    cu.bevel_depth = radius
    cu.bevel_resolution = 6
    cu.use_fill_caps = True
    sp = cu.splines.new('POLY')
    sp.points.add(len(points) - 1)
    for i, p in enumerate(points):
        sp.points[i].co = (p[0], p[1], p[2], 1)
    cu.materials.append(mat)
    return link(bpy.data.objects.new(name, cu), coll)


def loft(name, rings, matrix, mat, coll, cap_bottom=True, cap_top=False, seg=12):
    """Stack of rounded rectangles [(y, w, d, r, dz)] joined into one surface (tubs, basins, bowls)."""
    verts, faces = [], []
    per = 4 * (seg + 1)
    for y, w, d, r, dz in rings:
        r = max(0.001, min(r, w / 2 - 0.001, d / 2 - 0.001))
        for cx, cz, a0 in ((w / 2 - r, d / 2 - r, 0), (-w / 2 + r, d / 2 - r, 90), (-w / 2 + r, -d / 2 + r, 180), (w / 2 - r, -d / 2 + r, 270)):
            for i in range(seg + 1):
                a = math.radians(a0 + 90 * i / seg)
                verts.append((cx + r * math.cos(a), y, cz + r * math.sin(a) + dz))
    for k in range(len(rings) - 1):
        for i in range(per):
            j = (i + 1) % per
            faces.append([k * per + i, (k + 1) * per + i, (k + 1) * per + j, k * per + j])
    if cap_bottom:
        faces.append(list(range(per)))
    if cap_top:
        faces.append(list(range((len(rings) - 1) * per, len(rings) * per))[::-1])
    return mesh_obj(name, verts, faces, matrix, mat, coll, sharp=55)


def T(x=0, y=0, z=0):
    return Matrix.Translation((x, y, z))


def Ry(a):
    return Matrix.Rotation(a, 4, 'Y')


def Rx(a):
    return Matrix.Rotation(a, 4, 'X')


def S(x, y, z):
    return Matrix.Diagonal((x, y, z, 1))


# ---------------------------------------------------------------- furniture

SOFT_TYPES = {'sofa', 'lSofa', 'armchair', 'ottoman', 'beanBag', 'petBed', 'officeChair', 'gamingChair', 'loungeChair', 'bed', 'bench'}
APPLIANCES = {'fridge', 'washer', 'dryer', 'radiator', 'ac', 'trashBin', 'fan'}
CERAMIC = {'bathtub', 'wc', 'vanity', 'shower'}
LAMPS = {'floorLamp', 'tableLamp', 'pendantLight', 'wallLamp'}


def hsv(hexc):
    return colorsys.rgb_to_hsv(*srgb(hexc))


def is_wood(hexc):
    h, s, v = hsv(hexc)
    return 0.045 <= h <= 0.125 and 0.17 <= s <= 0.8 and 0.18 <= v <= 0.88


def classify(item, part, size, lamps_on):
    """Which material a low-poly part stands for."""
    t, mat, kind = item['type'], part['mat'], item['type']
    c, r, metal, a = mat['c'], mat['r'], mat['m'], mat['a']
    base_r = part.get('r0', r)
    finish = item['finish']
    fr = {'matte': 0.75, 'satin': 0.38, 'gloss': 0.12}.get(finish)
    same = c.lower() == item['color'].lower()
    h, s, v = hsv(c)
    if mat.get('e'):
        strength = mat.get('ei', 1.0)
        if kind in LAMPS or kind == 'decor':
            strength *= 3.0 if lamps_on else 0.15
        elif kind in ('gamingDesk', 'desk', 'tvUnit', 'treadmill', 'towelWarmer'):
            strength *= 0.9
        elif not lamps_on:
            strength *= 0.2
        return M('emit', mat['e'] if v > 0.3 else c, 0.5, round(strength, 2))
    if a < 0.99:
        if v < 0.1:
            return M('plain', '#3a3733', 0.8)  # the groove lines between drawer fronts
        if a < 0.5 or kind in CERAMIC:
            return M('glass')
        if kind == 'curtains':
            return M('sheer', c, 0.9)
        return M('glass')
    if metal >= 0.9 and v > 0.75:
        return M('mirror')
    if c.lower() in ('#cfdde6', '#dfe9ee') and r < 0.15:
        return M('mirror')
    if r <= 0.2 and v < 0.12 and min(size) < 0.06:
        return M('screen')
    if kind in ('tv', 'tvUnit', 'gamingDesk', 'desk') and v < 0.14 and min(size) < 0.03 and max(size) > 0.4 and size[1] > 0.25:
        return M('screen')
    if kind == 'kitchen' and c == '#35373a':
        return M('stone', '#3a3b3e', 0.18)
    if kind == 'kitchenIsland' and c == '#3b3d42':
        return M('stone', '#3f4045', 0.18)
    if kind == 'kitchen' and v < 0.1:
        return M('screen')  # glass hob
    if metal >= 0.65:
        return M('metal', c, round(r, 2))
    if metal >= 0.3:
        return M('coated_metal', c, round(r, 2))
    if t in APPLIANCES:
        return M('lacquer', c, round(fr or max(r, 0.22), 2)) if v > 0.3 else M('plain', c, round(r, 2))
    if t in CERAMIC and v > 0.85:
        return M('ceramic', c, 0.08)
    if t in SOFT_TYPES and (same or base_r >= 0.75):
        if t == 'bed' and c.lower() == '#7a5a3a':
            return M('wood', c, 0.4)
        if t == 'gamingChair':
            return M('plain', c, 0.45)  # leatherette
        return M('weave_coarse' if t in ('beanBag', 'ottoman') else 'fabric', c)
    if base_r >= 0.88 and kind not in ('painting', 'gallery', 'wallClock'):
        if kind == 'closetShelves' and v < 0.45 and size[1] < 0.1 and size[2] > 0.2 and size[0] < 0.12:
            return M('plain', c, 0.45)  # shoes
        return M('weave_coarse' if kind in ('rug', 'laundryBasket', 'petBed', 'catTree') else 'fabric', c)
    if is_wood(c):
        return M('wood', c, round(fr or max(0.3, r * 0.75), 2))
    if v < 0.25:
        return M('plain', c, round(fr or r, 2))
    return M('lacquer', c, round(fr or max(0.28, r * 0.7), 2))


def part_matrix(t):
    return Matrix(((t[0], t[4], t[8], t[12]), (t[1], t[5], t[9], t[13]), (t[2], t[6], t[10], t[14]), (t[3], t[7], t[11], t[15])))


def split_scale(mx):
    """matrix -> (rotation + translation, scale), so bevel radii stay even on stretched parts."""
    cols = [Vector((mx[0][i], mx[1][i], mx[2][i])) for i in range(3)]
    sc = [c.length or 1e-6 for c in cols]
    rigid = Matrix.Identity(4)
    for i in range(3):
        for k in range(3):
            rigid[k][i] = cols[i][k] / sc[i]
        rigid[i][3] = mx[i][3]
    return rigid, sc


def build_part(name, item, part, coll, lamps_on):
    mx = part_matrix(part['t'])
    k, p = part['k'], part['p']
    if k == 'box':
        rigid, sc = split_scale(mx)
        size = [p['s'][i] * sc[i] for i in range(3)]
        mat = classify(item, part, size, lamps_on)
        r = max(p['r'] * min(sc), min(0.003, min(size) * 0.25))
        soft = wrinkle = 0.0
        if mat.name.startswith(('fabric', 'weave')) and min(size) > 0.035:
            soft = min(0.022, min(size) * 0.14)
            wrinkle = min(0.006, min(size) * 0.08)
            if item['type'] in ('closetShelves', 'closetRail', 'closetTop', 'clothesRack', 'cubeShelf'):
                soft, wrinkle, r = soft * 0.45, wrinkle * 0.8, min(size) * 0.28
                if size[1] > 0.15 and size[0] > 0.3:  # storage boxes keep their shape
                    soft, wrinkle, r = 0.0, 0.0, 0.012
        return add_box(name, size, r, rigid, mat, coll, soft, wrinkle)
    size = [2 * max(p.get('r', 0), p.get('rt', 0), p.get('rb', 0), 0.01), p.get('h', 0.1), 0.1]
    mat = classify(item, part, size, lamps_on)
    if k == 'cyl':
        return add_lathe(name, cylinder_profile(p['rt'], p['rb'], p['h'], p['open']), mx, mat, coll)
    if k == 'sphere':
        return add_lathe(name, sphere_profile(p['r'], p['th0'], p['th']), mx, mat, coll, seg=48, sharp=60)
    if k == 'torus':
        return add_torus(name, p['r'], p['tube'], mx, mat, coll)
    if k == 'lathe':
        return add_lathe(name, [tuple(q) for q in p['pts']], mx, mat, coll, sharp=65)
    v = [p['v'][i:i + 3] for i in range(0, len(p['v']), 3)]
    f = [p['i'][i:i + 3] for i in range(0, len(p['i']), 3)]
    return mesh_obj(name, v, f, mx, mat, coll)


def item_matrix(item):
    """Item-local three.js coordinates (origin on the floor at the centre, front +z) -> world."""
    return T(item['x'], item['y'], item['z']) @ Ry(item['rot'])


def local_parts(item):
    """Parts in item-local coordinates, with their sizes, for the items that are partly remodelled."""
    inv = item_matrix(item).inverted()
    for part in item['parts']:
        mx = inv @ part_matrix(part['t'])
        rigid, sc = split_scale(mx)
        size = [part['p']['s'][i] * sc[i] for i in range(3)] if part['k'] == 'box' else None
        yield part, rigid.translation, size


def leaf_mesh(name, mat, length, width, coll):
    n = 8
    verts, faces = [], []
    for i in range(n + 1):
        t = i / n
        w = math.sin(math.pi * min(0.98, t ** 0.8)) * width / 2
        curl = -0.25 * length * t * t
        verts += [(-w, curl + 0.12 * w, t * length), (0, curl - 0.10 * w, t * length), (w, curl + 0.12 * w, t * length)]
    for i in range(n):
        a = i * 3
        faces += [[a, a + 3, a + 4, a + 1], [a + 1, a + 4, a + 5, a + 2]]
    me = bpy.data.meshes.new(name)
    me.from_pydata(verts, [], faces)
    me.materials.append(mat)
    for poly in me.polygons:
        poly.use_smooth = True
    return me


def scatter_leaf(mesh, pos, direction, scale, coll):
    ob = bpy.data.objects.new('leaf', mesh)
    ob.location = pos
    ob.rotation_euler = direction.to_track_quat('Z', 'Y').to_euler()
    ob.scale = (scale, scale, scale)
    link(ob, coll)


def build_plant(item, coll):
    mx = item_matrix(item)
    w, h = min(item['w'], item['d']), item['h']
    pr, ph = w * 0.36, min(0.42, h * 0.28)
    add_lathe('pot', [(0, 0), (pr * 0.72, 0), (pr * 0.8, 0.012), (pr, ph - 0.02), (pr * 1.05, ph), (pr * 0.92, ph), (pr * 0.88, ph - 0.035), (0, ph - 0.035)],
              mx, M('ceramic', '#cbbba6', 0.3), coll)
    add_lathe('soil', [(0, ph - 0.02), (pr * 0.85, ph - 0.035), (0, ph - 0.036)], mx, M('weave_coarse', '#3a2a1e'), coll)
    wm = C3 @ mx
    greens = [leaf_mesh(f'leaf{i}', M('leaf', col, 0.42), 0.13, 0.075, coll)
              for i, col in enumerate((item['color'], '#3f6b3b', '#5d8f4c'))]
    for s in range(9):
        a = rnd.random() * 6.283
        reach = w * (0.15 + 0.3 * rnd.random())
        top = h * (0.55 + 0.42 * rnd.random())
        pts = []
        for i in range(7):
            t = i / 6
            pts.append(wm @ Vector((math.cos(a) * reach * t * t, ph - 0.04 + (top - ph) * t, math.sin(a) * reach * t * t)))
        tube_path('stem', pts, 0.004, M('plain', '#4f5f2e', 0.7), coll)
        for i in range(2, 7):
            for _ in range(4):
                d = Vector((rnd.uniform(-1, 1), rnd.uniform(-1, 1), rnd.uniform(-0.35, 0.8))).normalized()
                scatter_leaf(rnd.choice(greens), pts[i] + Vector((rnd.uniform(-0.02, 0.02), rnd.uniform(-0.02, 0.02), rnd.uniform(-0.04, 0.04))),
                             d, (0.6 + rnd.random() * 0.6) * min(1.3, h), coll)


def build_flowers(item, coll):
    mx = item_matrix(item)
    wm = C3 @ mx
    h = item['h']
    r = item['w'] * 0.27
    add_lathe('vase', [(0, 0), (r * 0.75, 0), (r, h * 0.08), (r * 0.8, h * 0.34), (r * 0.92, h * 0.38), (r * 0.84, h * 0.38), (r * 0.72, h * 0.34), (r * 0.9, h * 0.09), (0, h * 0.03)],
              mx, M('glass'), coll)
    petals = [leaf_mesh('petal' + c, M('fabric', c), 0.04, 0.03, coll) for c in ('#e8579a', '#f4c542', '#f2f2f2')]
    green = leaf_mesh('fleaf', M('leaf', '#4f7a4a', 0.5), 0.09, 0.035, coll)
    for i in range(11):
        a, rr = i * 2.4, item['w'] * 0.08 * math.sqrt(i)
        head = wm @ Vector((math.cos(a) * rr, h * (0.75 + 0.22 * rnd.random()), math.sin(a) * rr))
        base = wm @ Vector((0, h * 0.04, 0))
        tube_path('stem', [base, base.lerp(head, 0.5) + Vector((0, 0, 0.02)), head], 0.0025, M('plain', '#4f7a4a', 0.7), coll)
        mesh = petals[i % 3]
        for k in range(9):
            b = k * 6.283 / 9
            scatter_leaf(mesh, head, Vector((math.cos(b), math.sin(b), 0.45)).normalized(), 1.0, coll)
        scatter_leaf(green, base.lerp(head, 0.6), Vector((math.cos(a), math.sin(a), 0.3)).normalized(), 1.0, coll)


def build_curtains(item, coll, lamps_on):
    mx = item_matrix(item)
    W, H, style = item['w'], item['h'], item['style'] or 'open'
    fabric = M('fabric', item['color'])
    if style == 'blind':
        for part in item['parts']:
            build_part('blind', item, part, coll, lamps_on)
        return

    def sheet(x0, x1, z, depth, waves, mat, name):
        nx, ny = max(8, int(waves * 14)), 30
        verts, faces, uvs = [], [], []
        for j in range(ny + 1):
            t = j / ny
            y = 0.012 + (H - 0.07) * t
            for i in range(nx + 1):
                u = i / nx
                amp = depth * (1 - 0.35 * t ** 4)
                wob = noise.noise(Vector((u * 9, t * 2.5, x0))) * 0.012 * (1 - t)
                verts.append((x0 + (x1 - x0) * u, y, z + math.sin(u * waves * 2 * math.pi) * amp + wob))
        for j in range(ny):
            for i in range(nx):
                a = j * (nx + 1) + i
                faces.append([a, a + 1, a + nx + 2, a + nx + 1])
                uvs.append([(verts[k][0] * 1.6, verts[k][1]) for k in faces[-1]])
        mesh_obj(name, verts, faces, mx, mat, coll, uvs, sharp=80)

    tube_path('rod', [(C3 @ mx) @ Vector((x, H - 0.05, 0.01)) for x in (-W / 2, W / 2)], 0.012, M('metal', '#2b2b2e', 0.3), coll)
    if style == 'closed':
        sheet(-W / 2 + 0.01, W / 2 - 0.01, 0.01, 0.04, max(8, round(W / 0.14)), fabric, 'drape')
    else:
        side = min(0.38, W * 0.24)
        sheet(-W / 2 + 0.01, -W / 2 + side, 0.015, 0.042, 4.5, fabric, 'drape')
        sheet(W / 2 - side, W / 2 - 0.01, 0.015, 0.042, 4.5, fabric, 'drape')
        sheet(-W / 2 + side - 0.02, W / 2 - side + 0.02, -0.035, 0.012, max(6, round(W / 0.16)), M('sheer', '#f6f3ec', 0.9), 'tulle')


def build_rug(item, coll):
    mx = item_matrix(item)
    w, d = item['w'], item['d']
    col = item['color']
    body = M('weave_coarse', col)
    if item['style'] == 'round':
        add_lathe('rug', [(0, 0.001), (0.497, 0.001), (0.5, 0.012), (0.49, 0.017), (0, 0.017)], mx @ S(w, 1, d), body, coll, seg=96)
        return
    add_box('rug', (w, 0.014, d), 0.006, mx @ T(0, 0.009, 0), body, coll)
    edge = M('fabric', '#%02x%02x%02x' % tuple(int(v * 0.82 * 255) for v in srgb(col)))
    for sx in (-1, 1):
        add_box('rug_edge', (0.035, 0.004, d - 0.1), 0.001, mx @ T(sx * (w / 2 - 0.09), 0.017, 0), edge, coll)
    for sz in (-1, 1):
        add_box('rug_edge', (w - 0.1, 0.004, 0.035), 0.001, mx @ T(0, 0.017, sz * (d / 2 - 0.09)), edge, coll)
    for sz in (-1, 1):  # fringe
        for i in range(int(w / 0.012)):
            x = -w / 2 + 0.006 + i * 0.012
            add_box('fringe', (0.004, 0.003, 0.05), 0.001, mx @ T(x, 0.004, sz * (d / 2 + 0.022)) @ Ry(rnd.uniform(-0.25, 0.25)), edge, coll)


def build_bed(item, coll, lamps_on):
    """Frame and headboard from the model; mattress, duvet and pillows remade with soft cloth."""
    mx = item_matrix(item)
    w, d, color = item['w'], item['d'], item['color']
    mattress = duvet = None
    for part, pos, size in local_parts(item):
        c = part['mat']['c'].lower()
        if size and c == '#8aa0b5':
            duvet = (part, pos, size)
        elif size and c == '#f4f2ee':
            add_box('pillow', (size[0], size[1] * 1.05, size[2]), 0.05, mx @ T(pos.x, pos.y + 0.01, pos.z + 0.02) @ Rx(-0.18),
                    M('fabric', '#f4f2ee'), coll, soft=0.045, wrinkle=0.008)
        elif size and c == color.lower():
            mattress = (part, pos, size)
            add_box('mattress', size, 0.07, mx @ T(*pos), M('fabric', color), coll, soft=0.012, wrinkle=0.002)
        else:
            build_part('frame', item, part, coll, lamps_on)
    if not (duvet and mattress):
        return
    _, mpos, msize = mattress
    part, dpos, dsize = duvet
    top = mpos.y + msize[1] / 2 + 0.05
    half_w, z0, z1 = msize[0] / 2 + 0.015, dpos.z - dsize[2] / 2, mpos.z + msize[2] / 2 + 0.015
    drop, over = 0.27, 0.31
    nx, nz = 90, 100
    verts, faces, uvs = [], [], []
    length = z1 - z0
    for j in range(nz + 1):
        v = j / nz * (length + drop)
        for i in range(nx + 1):
            u = (i / nx - 0.5) * 2 * (half_w + over)
            x, z, y = u, z0 + v, top
            side = abs(u) - half_w
            if side > 0:  # hangs over the long sides
                a = min(side / 0.05, 1.0)
                x = math.copysign(half_w + 0.028 * a, u)
                y = top - max(0.0, side - 0.015) * 0.9
                y = max(top - drop, y)
            foot = v - length
            if foot > 0:  # and over the foot
                z = z1 + 0.028 * min(foot / 0.05, 1.0)
                y = min(y, top - max(0.0, foot - 0.015))
            folds = noise.noise(Vector((u * 3.0, v * 2.0, 3.1))) * 0.036 + noise.noise(Vector((u * 8, v * 6, 1.7))) * 0.014 + abs(noise.noise(Vector((u * 2.2 + v * 2.5, v * 1.2, 9)))) * 0.02
            if side > 0 or foot > 0:
                x += math.copysign(abs(folds) * 0.8, u) if side > 0 else 0
                z += abs(folds) if foot > 0 else 0
                y += folds * 0.3
            else:
                y += max(-0.012, folds)
            if v < 0.2:  # folded-back top edge
                y += 0.03 * math.sin(math.pi * v / 0.2)
            verts.append((x, y, z))
    for j in range(nz):
        for i in range(nx):
            a = j * (nx + 1) + i
            faces.append([a, a + nx + 1, a + nx + 2, a + 1])
            uvs.append([((k % (nx + 1)) / nx * 2 * (half_w + over), (k // (nx + 1)) / nz * (length + drop)) for k in faces[-1]])
    ob = mesh_obj('duvet', verts, faces, mx, [M('fabric', part['mat']['c']), M('fabric', '#eeece7')], coll, uvs, sharp=80)
    for poly, f in zip(ob.data.polygons, faces):
        poly.material_index = 1 if min(f) // (nx + 1) < nz * 0.15 else 0
    solid = ob.modifiers.new('thickness', 'SOLIDIFY')
    solid.thickness, solid.offset = 0.02, 0.0
    ob.modifiers.new('soft', 'SUBSURF').render_levels = 1


def build_bathtub(item, coll):
    mx = item_matrix(item)
    w, d, h = item['w'], item['d'], item['h']
    white = M('ceramic', item['color'], 0.08)
    loft('tub', [(0.001, w - 0.08, d - 0.08, 0.14, 0), (0.06, w - 0.02, d - 0.02, 0.16, 0), (h - 0.02, w, d, 0.17, 0), (h, w - 0.015, d - 0.015, 0.17, 0),
                 (h, w - 0.12, d - 0.12, 0.2, 0), (h - 0.03, w - 0.15, d - 0.15, 0.2, 0), (0.16, w - 0.3, d - 0.24, 0.18, 0), (0.1, w - 0.42, d - 0.34, 0.14, 0)],
         mx, white, coll, cap_top=True)
    wm = C3 @ mx
    chrome = M('metal', '#d0d3d6', 0.12)
    x = w / 2 - 0.09
    tube_path('tap', [wm @ Vector(p) for p in ((x, h - 0.02, -d / 2 + 0.035), (x, h + 0.14, -d / 2 + 0.035), (x, h + 0.17, -d / 2 + 0.07), (x, h + 0.15, -d / 2 + 0.17))], 0.015, chrome, coll)
    for dx in (-0.09, 0.09):
        add_lathe('knob', [(0, 0), (0.022, 0), (0.022, 0.045), (0.014, 0.055), (0, 0.055)], mx @ T(x + dx, h, -d / 2 + 0.035), chrome, coll, seg=32)


def build_wc(item, coll):
    mx = item_matrix(item) @ S(item['w'] / 0.4, item['h'] / 0.8, item['d'] / 0.7)
    white = M('ceramic', item['color'], 0.08)
    loft('bowl', [(0.001, 0.22, 0.36, 0.1, 0.03), (0.12, 0.2, 0.34, 0.095, 0.03), (0.27, 0.3, 0.44, 0.145, 0.09), (0.39, 0.37, 0.5, 0.18, 0.1), (0.405, 0.36, 0.49, 0.175, 0.1),
                  (0.405, 0.28, 0.4, 0.138, 0.11), (0.33, 0.22, 0.3, 0.108, 0.1), (0.24, 0.08, 0.1, 0.038, 0.07)], mx, white, coll, cap_top=True)
    loft('seat', [(0.408, 0.37, 0.5, 0.18, 0.1), (0.425, 0.375, 0.505, 0.183, 0.1), (0.438, 0.34, 0.47, 0.168, 0.1)], mx, white, coll, cap_top=True)
    add_box('cistern', (0.4 * item['w'] / 0.4, 0.42 * item['h'] / 0.8, 0.17 * item['d'] / 0.7), 0.035,
            item_matrix(item) @ T(0, 0.59 * item['h'] / 0.8, -0.265 * item['d'] / 0.7), white, coll)
    add_lathe('button', [(0, 0), (0.028, 0), (0.028, 0.008), (0, 0.011)], mx @ T(0, 0.8, -0.27), M('metal', '#d0d3d6', 0.15), coll, seg=32)


def build_vanity(item, coll, lamps_on):
    """Cabinet from the model; a real hollow basin and a mixer tap instead of the flat plate."""
    mx = item_matrix(item)
    w, d, h = item['w'], item['d'], item['h']
    k = h / 0.85
    top_y = 0.82 * k
    for part, pos, size in local_parts(item):
        c = part['mat']['c'].lower()
        if c in ('#e5ecef', '#9a9ea2'):
            continue  # flat sink plate and stick tap: remade below
        build_part('vanity', item, part, coll, lamps_on)
    bw, bd = min(0.5, w * 0.68), min(0.34, d * 0.7)
    white = M('ceramic', '#f6f6f4', 0.08)
    loft('basin', [(0, bw - 0.08, bd - 0.08, 0.1, 0), (0.035, bw - 0.01, bd - 0.01, 0.12, 0), (0.12, bw, bd, 0.12, 0), (0.125, bw - 0.012, bd - 0.012, 0.12, 0),
                   (0.12, bw - 0.035, bd - 0.035, 0.11, 0), (0.05, bw - 0.09, bd - 0.09, 0.09, 0), (0.03, 0.08, 0.07, 0.03, 0)],
         mx @ T(0, top_y, 0.04), white, coll, cap_top=True)
    wm = C3 @ mx
    chrome = M('metal', '#d0d3d6', 0.12)
    z = -bd / 2 - 0.015
    tube_path('tap', [wm @ Vector(p) for p in ((0, top_y, z), (0, top_y + 0.22, z), (0, top_y + 0.245, z + 0.03), (0, top_y + 0.23, z + 0.13))], 0.014, chrome, coll)
    tube_path('lever', [wm @ Vector(p) for p in ((0.01, top_y + 0.19, z), (0.085, top_y + 0.205, z))], 0.007, chrome, coll)


def build_shower(item, coll, lamps_on):
    mx = item_matrix(item)
    w, d, h = item['w'], item['d'], item['h']
    chrome = M('metal', '#d0d3d6', 0.14)
    add_box('tray', (w, 0.07, d), 0.02, mx @ T(0, 0.035, 0), M('ceramic', '#f2f2f0', 0.15), coll)
    add_lathe('drain', [(0, 0), (0.05, 0), (0.05, 0.003), (0, 0.006)], mx @ T(0, 0.07, 0), chrome, coll, seg=32)
    top = h - 0.02
    for name, size, pos in (('front', (w - 0.02, top - 0.08, 0.008), (0, 0.08 + (top - 0.08) / 2, d / 2 - 0.02)),
                            ('side', (0.008, top - 0.08, d - 0.02), (w / 2 - 0.02, 0.08 + (top - 0.08) / 2, 0))):
        add_box(name, size, 0.002, mx @ T(*pos), M('window_glass'), coll)
    for x, z in ((w / 2 - 0.02, d / 2 - 0.02), (-w / 2 + 0.015, d / 2 - 0.02), (w / 2 - 0.02, -d / 2 + 0.015)):
        add_box('post', (0.022, top, 0.022), 0.004, mx @ T(x, top / 2, z), chrome, coll)
    add_box('rail_f', (w - 0.02, 0.022, 0.022), 0.004, mx @ T(0, top, d / 2 - 0.02), chrome, coll)
    add_box('rail_s', (0.022, 0.022, d - 0.02), 0.004, mx @ T(w / 2 - 0.02, top, 0), chrome, coll)
    add_box('handle', (0.02, 0.28, 0.02), 0.008, mx @ T(-0.08, 1.05, d / 2 + 0.012), chrome, coll)
    wm = C3 @ mx
    z = -d / 2 + 0.03
    tube_path('riser', [wm @ Vector(p) for p in ((-0.2, 1.0, z), (-0.2, h + 0.08, z), (-0.2, h + 0.1, z + 0.22))], 0.011, chrome, coll)
    add_lathe('rainhead', [(0, -0.012), (0.11, -0.012), (0.115, -0.004), (0.02, 0.01), (0, 0.012)], mx @ T(-0.2, h + 0.085, z + 0.24), chrome, coll)
    add_box('mixer', (0.22, 0.06, 0.05), 0.022, mx @ T(-0.2, 1.05, z + 0.01), chrome, coll)


def build_kitchen(item, coll, lamps_on):
    """The model plus what makes a kitchen read as real: handles, a tap and a tiled splashback."""
    mx = item_matrix(item)
    w, d, h = item['w'], item['d'], item['h']
    k = h / 2.1
    for part in item['parts']:
        build_part('kitchen', item, part, coll, lamps_on)
    n = max(2, round(w / 0.6))
    dw = w / n
    steel = M('metal', '#b9bdc1', 0.28)
    zf = 0.31 * d / 0.6
    for i in range(n):
        x = -w / 2 + dw * (i + 0.5)
        add_box('handle', (min(0.22, dw * 0.5), 0.014, 0.022), 0.006, mx @ T(x, 0.74 * k, zf + 0.008), steel, coll)
        if not item['low']:
            add_box('handle', (min(0.22, dw * 0.5), 0.014, 0.022), 0.006, mx @ T(x, 1.47 * k, 0.082 * d / 0.6 + 0.008), steel, coll)
    wm = C3 @ mx
    x, y, z = -w / 2 + w * 0.3, 0.9 * k, -0.19 * d / 0.6
    chrome = M('metal', '#d0d3d6', 0.12)
    tube_path('tap', [wm @ Vector(p) for p in ((x, y, z), (x, y + 0.28, z), (x, y + 0.34, z + 0.05), (x, y + 0.33, z + 0.13), (x, y + 0.27, z + 0.17))], 0.015, chrome, coll)
    add_box('sink_well', (0.46, 0.006, 0.32), 0.05, mx @ T(x, y + 0.008, 0.04), M('metal', '#8f9499', 0.35), coll)
    if not item['low']:
        y0, y1 = 0.9 * k, 1.4 * k
        tw, th, gap = 0.2, 0.066, 0.003
        rows = int((y1 - y0) / (th + gap))
        add_box('grout', (w, y1 - y0, 0.006), 0.001, mx @ T(0, (y0 + y1) / 2, -d / 2 + 0.008), M('plain', '#b9b5ad', 0.8), coll)
        for row in range(rows):
            x = -w / 2 - (row % 2) * tw / 2
            while x < w / 2 - 0.005:
                a, b = max(-w / 2, x), min(w / 2, x + tw - gap)
                if b - a > 0.01:
                    add_box('tile', (b - a, th, 0.008), 0.0025, mx @ T((a + b) / 2, y0 + (row + 0.5) * (th + gap), -d / 2 + 0.014),
                            M('ceramic', '#e9e7e2', 0.12), coll)
                x += tw


def garment(name, matrix, mat, length, depth, thick, coll, seed):
    """Something on a hanger: sloping shoulders, vertical folds, uneven hem. Origin at the shoulder line."""
    ny, na = 44, 48
    verts, faces, uvs = [], [], []
    for j in range(ny + 1):
        t = j / ny
        y = -t * length
        shoulder = min(1.0, 0.22 + 0.78 * (t * length / 0.11) ** 0.6) if t * length < 0.11 else 1.0
        waist = 1.0 - 0.14 * math.sin(math.pi * min(1.0, t * 1.4)) + 0.08 * t
        for i in range(na):
            a = 2 * math.pi * i / na
            fold = 1 + (0.22 * math.sin(a * 7 + seed) + 0.5 * noise.noise(Vector((math.cos(a) * 2.2, t * 2.5, math.sin(a) * 2.2 + seed)))) * min(1.0, t * 2)
            hem = 0.025 * noise.noise(Vector((a * 3, seed, 0.3))) if j == ny else 0.0
            verts.append((math.cos(a) * thick / 2 * max(0.35, fold) * (0.6 + 0.4 * shoulder), y + hem - 0.05 * (1 - shoulder) * abs(math.sin(a)),
                          math.sin(a) * depth / 2 * shoulder * waist * (1 + (fold - 1) * 0.15)))
    for j in range(ny):
        for i in range(na):
            k = (i + 1) % na
            faces.append([j * na + i, j * na + k, (j + 1) * na + k, (j + 1) * na + i])
            uvs.append([(i * 0.02, j * length / ny), ((i + 1) * 0.02, j * length / ny), ((i + 1) * 0.02, (j + 1) * length / ny), (i * 0.02, (j + 1) * length / ny)])
    faces.append(list(range(na))[::-1])
    uvs.append([(0, 0)] * na)
    mesh_obj(name, verts, faces, matrix, mat, coll, uvs, sharp=80)


def build_closet_rail(item, coll, lamps_on):
    mx = item_matrix(item)
    for n, (part, pos, size) in enumerate(local_parts(item)):
        hanging = size and size[0] < 0.1 and size[2] > 0.25 and part['mat']['r'] >= 0.9
        if hanging and size[1] <= 0.2:
            continue  # shoulder block, part of the garment below
        if hanging and size[1] > 0.35:
            top = pos.y + size[1] / 2 + 0.07
            garment(f'garment{n}', mx @ T(pos.x, top, pos.z) @ Ry(rnd.uniform(-0.07, 0.07)), M('fabric', part['mat']['c']),
                    size[1] + 0.07, size[2] * 1.18, max(0.082, size[0] * 1.8), coll, n * 1.7)
        else:
            build_part('closet', item, part, coll, lamps_on)


def build_washer(item, coll, lamps_on):
    mx = item_matrix(item)
    w, d, h = item['w'], item['d'], item['h']
    white = M('lacquer', item['color'], 0.22)
    chrome = M('metal', '#c9ccd0', 0.18)
    add_box('body', (w, h - 0.02, d - 0.03), 0.02, mx @ T(0, h / 2 + 0.01, -0.015), white, coll)
    zf = d / 2 - 0.03
    add_box('panel', (w - 0.03, 0.11, 0.012), 0.004, mx @ T(0, h - 0.09, zf + 0.004), M('lacquer', '#dde0e3', 0.25), coll)
    add_box('drawer', (w * 0.28, 0.075, 0.01), 0.004, mx @ T(-w * 0.3, h - 0.09, zf + 0.012), white, coll)
    add_box('display', (w * 0.22, 0.045, 0.004), 0.002, mx @ T(w * 0.26, h - 0.09, zf + 0.012), M('screen'), coll)
    face = lambda x, y, z: mx @ T(x, y, z) @ Rx(math.pi / 2)  # lathes revolve around y: turn it to face front
    add_lathe('knob', [(0, 0), (0.033, 0), (0.028, 0.028), (0, 0.03)], face(w * 0.04, h - 0.09, zf + 0.008), chrome, coll, seg=40)
    cy, r = h * 0.43, min(w, h) * 0.29
    add_lathe('door_ring', [(r * 0.7, 0), (r, 0), (r * 0.98, 0.028), (r * 0.84, 0.045), (r * 0.7, 0.025), (r * 0.7, 0)], face(0, cy, zf), chrome, coll)
    add_lathe('drum', [(0, 0.004), (r * 0.71, 0.004), (r * 0.71, 0.008), (0, 0.008)], face(0, cy, zf), M('metal', '#3a3e44', 0.45), coll)
    add_lathe('porthole', [(r * 0.71, 0.022), (r * 0.5, 0.05), (0, 0.062), (0, 0.058), (r * 0.49, 0.046), (r * 0.7, 0.019), (r * 0.71, 0.022)],
              face(0, cy, zf), M('glass'), coll)
    for sx in (-1, 1):
        for sz in (-1, 1):
            add_lathe('foot', [(0, 0), (0.025, 0), (0.02, 0.02), (0, 0.02)], mx @ T(sx * (w / 2 - 0.06), 0, sz * (d / 2 - 0.08)), M('plain', '#333333', 0.6), coll, seg=24)


@cached
def wallpaper():
    n = 512
    ys, xs = np.mgrid[0:n, 0:n].astype(np.float32) / n
    sky = np.array((0.05, 0.09, 0.22)) + (np.array((0.78, 0.42, 0.45)) - (0.05, 0.09, 0.22)) * np.clip(ys * 1.25, 0, 1)[:, :, None] ** 1.6
    out = sky[::-1].copy()  # image rows run bottom to top
    sun = np.hypot(xs - 0.66, (ys - 0.4) * 0.6) < 0.055
    out[sun] = (1.0, 0.8, 0.55)
    for k, (base, col) in enumerate(((0.42, (0.24, 0.17, 0.34)), (0.3, (0.13, 0.11, 0.24)), (0.17, (0.05, 0.05, 0.12)))):
        ridge = base + (value_noise(n, 7 + 3 * k, 1, 40 + k)[0] - 0.5) * 0.28 + (value_noise(n, 40, 1, 50 + k)[0] - 0.5) * 0.04
        out[ys < ridge[None, :]] = col
    return image('wallpaper', out)


@cached
def screen_material():
    m, nt, p, _ = new_material('screen_on')
    uv = node(nt, 'ShaderNodeUVMap', -500, 0, uv_map='uv')
    tx = node(nt, 'ShaderNodeTexImage', -250, 0)
    tx.image = wallpaper()
    tx.extension = 'EXTEND'
    nt.links.new(uv.outputs['UV'], tx.inputs['Vector'])
    setin(p, 'Base Color', (0.003, 0.003, 0.004, 1))
    setin(p, 'Roughness', 0.12)
    nt.links.new(tx.outputs['Color'], p.inputs['Emission Color'])
    setin(p, 'Emission Strength', 0.9)
    return m


def build_desk(item, coll, lamps_on):
    """The model, with a picture on the monitors instead of flat colour."""
    mx = item_matrix(item)
    inv = mx.inverted()
    for n, part in enumerate(item['parts']):
        rigid, sc = split_scale(part_matrix(part['t']))
        size = [part['p']['s'][i] * sc[i] for i in range(3)] if part['k'] == 'box' else None
        if size and part['mat'].get('e') and size[1] > 0.08:
            if size[0] < 0.4:
                continue  # the little window drawn on the old screen
            w, h = size[0] / 2, size[1] / 2
            front = rigid @ T(0, 0, size[2] / 2 + 0.006)
            mesh_obj('screen', [(-w, -h, 0), (w, -h, 0), (w, h, 0), (-w, h, 0)], [[0, 1, 2, 3]], front, screen_material(), coll,
                     [[(0, 0), (1, 0), (1, 1), (0, 1)]], smooth=False)
        else:
            build_part(f'desk_{n}', item, part, coll, lamps_on)


def build_chair(item, coll):
    mx = item_matrix(item) @ S(item['w'] / 0.45, item['h'] / 0.9, item['d'] / 0.5)
    seat = M('fabric', item['color'])
    legs = M('metal', '#7d8186', 0.32)
    add_box('seat', (0.45, 0.065, 0.45), 0.028, mx @ T(0, 0.452, 0), seat, coll, soft=0.012, wrinkle=0.0015)
    add_box('frame', (0.41, 0.028, 0.41), 0.008, mx @ T(0, 0.41, 0), legs, coll)
    # a backrest curved around the sitter
    nx, ny = 24, 10
    for side, name in ((0.0, 'back'),):
        verts, faces = [], []
        for layer in (0, 1):
            for j in range(ny + 1):
                t = j / ny
                for i in range(nx + 1):
                    u = i / nx - 0.5
                    width = 0.43 * (1 - 0.1 * max(0, t - 0.6) / 0.4 * (abs(u) * 2) ** 4)
                    verts.append((u * width, 0.56 + 0.34 * t - 0.025 * (abs(u) * 2) ** 6 * t,
                                  -0.215 + 0.07 * (u * 2) ** 2 - 0.035 * t + layer * 0.038))
        per = (nx + 1) * (ny + 1)
        for layer in (0, 1):
            for j in range(ny):
                for i in range(nx):
                    a = layer * per + j * (nx + 1) + i
                    f = [a, a + nx + 1, a + nx + 2, a + 1]
                    faces.append(f if layer == 0 else f[::-1])
        rim = [i for i in range(nx + 1)] + [j * (nx + 1) + nx for j in range(1, ny + 1)] + \
              [ny * (nx + 1) + i for i in range(nx - 1, -1, -1)] + [j * (nx + 1) for j in range(ny - 1, 0, -1)]
        for k, a in enumerate(rim):
            b = rim[(k + 1) % len(rim)]
            faces.append([a, b, b + per, a + per])
        uvs = [[(verts[v][0], verts[v][1]) for v in f] for f in faces]
        ob = mesh_obj(name, verts, faces, mx, seat, coll, uvs, sharp=65)
        ob.modifiers.new('round', 'BEVEL').width = 0.012
        ob.modifiers['round'].segments = 3
    wm = C3 @ mx
    for sx in (-1, 1):
        for sz in (-1, 1):
            tube_path('leg', [wm @ Vector((sx * 0.175, 0.41, sz * 0.175)), wm @ Vector((sx * 0.21, 0.006, sz * 0.215))], 0.014, legs, coll)
        tube_path('stay', [wm @ Vector((sx * 0.175, 0.41, -0.19)), wm @ Vector((sx * 0.175, 0.62, -0.2))], 0.012, legs, coll)


def build_floor_vase(item, coll, lamps_on):
    mx = item_matrix(item)
    for part in item['parts']:
        if part['k'] == 'lathe':
            build_part('vase', item, part, coll, lamps_on)
    style = item['style'] or 'branches'
    if style == 'plain':
        return
    wm = C3 @ mx @ S(item['w'] / 0.3, item['h'] / 0.9, item['d'] / 0.3)
    wood = M('plain', '#5a4632', 0.85)
    leaf = leaf_mesh('vleaf', M('leaf', '#6f8f5a', 0.5), 0.055, 0.032, coll)
    plume = leaf_mesh('plume', M('fabric', '#e3d5b6'), 0.06, 0.006, coll)
    for i in range(7):
        a, lean, ln = i * 2.3, rnd.uniform(0.08, 0.3), rnd.uniform(0.25, 0.42)
        pts = [wm @ Vector((math.cos(a) * lean * ln * t * t * 2, 0.55 + ln * t, math.sin(a) * lean * ln * t * t * 2)) for t in (0, 0.33, 0.66, 1)]
        tube_path('twig', pts, 0.003, wood, coll)
        if style == 'pampas':
            for _ in range(140):
                t = rnd.random()
                p = pts[2].lerp(pts[3], t) + Vector((rnd.uniform(-0.015, 0.015), rnd.uniform(-0.015, 0.015), t * 0.08))
                scatter_leaf(plume, p, Vector((rnd.uniform(-0.7, 0.7), rnd.uniform(-0.7, 0.7), 1)).normalized(), 1.2 - t * 0.5, coll)
        else:
            for k in range(1, 4):
                for j in range(5):
                    p = pts[k - 1].lerp(pts[k], j / 5)
                    scatter_leaf(leaf, p, Vector((rnd.uniform(-1, 1), rnd.uniform(-1, 1), rnd.uniform(0, 0.8))).normalized(), 0.8 + rnd.random() * 0.4, coll)


def build_furniture(data, coll, lamps_on, lights_coll):
    for item in data['furniture']:
        c = bpy.data.collections.new(f"{item['type']}_{item['id']}")
        coll.children.link(c)
        t = item['type']
        rnd.seed(hash_str(item['id']))
        if t == 'plant':
            build_plant(item, c)
        elif t == 'flowers':
            build_flowers(item, c)
        elif t == 'curtains':
            build_curtains(item, c, lamps_on)
        elif t == 'rug':
            build_rug(item, c)
        elif t == 'bed':
            build_bed(item, c, lamps_on)
        elif t == 'bathtub':
            build_bathtub(item, c)
        elif t == 'wc':
            build_wc(item, c)
        elif t == 'vanity':
            build_vanity(item, c, lamps_on)
        elif t == 'shower':
            build_shower(item, c, lamps_on)
        elif t == 'kitchen':
            build_kitchen(item, c, lamps_on)
        elif t == 'closetRail':
            build_closet_rail(item, c, lamps_on)
        elif t == 'chair' and item['style'] != 'stool':
            build_chair(item, c)
        elif t in ('desk', 'gamingDesk'):
            build_desk(item, c, lamps_on)
        elif t in ('washer', 'dryer'):
            build_washer(item, c, lamps_on)
        elif t == 'floorVase':
            build_floor_vase(item, c, lamps_on)
        else:
            for i, part in enumerate(item['parts']):
                build_part(f'{t}_{i}', item, part, c, lamps_on)
        if lamps_on and t in LAMPS:
            y = item['y'] + item['h'] * {'floorLamp': 0.86, 'tableLamp': 0.75, 'pendantLight': 0.0, 'wallLamp': 0.45}[t]
            point_light(t, B(item['x'], y - 0.02, item['z']), 18 if t != 'tableLamp' else 8, 3300, 0.06, lights_coll)


def hash_str(s):
    v = 0
    for ch in s:
        v = (v * 131 + ord(ch)) % 2147483647
    return v


# ---------------------------------------------------------------- architecture

def in_poly(p, poly):
    c = False
    j = len(poly) - 1
    for i in range(len(poly)):
        xi, yi = poly[i]
        xj, yj = poly[j]
        if (yi > p[1]) != (yj > p[1]) and p[0] < (xj - xi) * (p[1] - yi) / (yj - yi) + xi:
            c = not c
        j = i
    return c


def dist_seg(p, a, b):
    dx, dy = b[0] - a[0], b[1] - a[1]
    t = max(0.0, min(1.0, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / (dx * dx + dy * dy or 1)))
    return math.hypot(p[0] - a[0] - dx * t, p[1] - a[1] - dy * t)


def room_of(data, x, z):
    for r in data['rooms']:
        if in_poly((x, z), r['polygon']):
            return r
    return None


def build_floors(data, coll, ceil_coll):
    H = data['ceiling']
    for r in data['rooms']:
        pts = r['polygon']
        n = len(pts)
        area = sum(pts[i][0] * pts[(i + 1) % n][1] - pts[(i + 1) % n][0] * pts[i][1] for i in range(n))
        order = list(range(n)) if area < 0 else list(range(n))[::-1]  # facing up in three.js
        verts = [(x, 0.0, z) for x, z in pts]
        uvs = [[(pts[i][0], pts[i][1]) for i in order]]
        mesh_obj('floor_' + r['id'], verts, [order], Matrix.Identity(4), floor_material(r['floor']), coll, uvs, smooth=False)
        mesh_obj('ceiling_' + r['id'], [(x, H, z) for x, z in pts], [order[::-1]], Matrix.Identity(4), M('paint', '#f7f6f2', 0.9), ceil_coll, smooth=False)


def build_walls(data, coll):
    for i, b in enumerate(data['wallBoxes']):
        k = (i % 29) * 0.0001  # collinear and corner pieces overlap: never let two faces coincide
        verts, faces = rounded_box((b['len'] - k, b['y1'] - b['y0'] - k, b['thick'] - k), 0.0)
        a = M('paint', b['colA'], 0.88)
        c = M('paint', b['colB'], 0.88)
        matrix = T(b['cx'], (b['y0'] + b['y1']) / 2, b['cz']) @ Ry(-b['ang'])
        ob = mesh_obj(f'wall_{i}', verts, faces, matrix, [a, c], coll, smooth=False)
        for poly, f in zip(ob.data.polygons, faces):
            if all(verts[v][2] < 0 for v in f):
                poly.material_index = 1
    # floor slab under the walls, so no gaps show at door thresholds
    for o in data['openings']:
        if o['kind'] == 'door' or o['sill'] < 0.05:
            add_box('threshold', (o['width'], 0.02, o['thick']), 0.001, T(o['cx'], -0.0095, o['cz']) @ Ry(-o['ang']), M('wood', '#8f6d4b', 0.45), coll)


def build_skirting(data, coll):
    mat = M('lacquer', '#f3f2ee', 0.35)
    for r in data['rooms']:
        if r['floor'] in ('tile', 'tileWarm', 'marble') and r['kind'] == 'bath':
            continue
        pts = r['polygon']
        for i in range(len(pts)):
            a, b = pts[i], pts[(i + 1) % len(pts)]
            L = math.dist(a, b)
            if L < 0.04:
                continue
            ux, uz = (b[0] - a[0]) / L, (b[1] - a[1]) / L
            if not any(dist_seg(((a[0] + b[0]) / 2, (a[1] + b[1]) / 2), *wall_line(w)) < w['thick'] / 2 + 0.05 for w in data['wallBoxes']):
                continue  # a room divider: no wall here
            cuts = []
            for o in data['openings']:
                if o['sill'] > 0.05 or dist_seg((o['cx'], o['cz']), a, b) > o['thick'] / 2 + 0.05:
                    continue
                s = (o['cx'] - a[0]) * ux + (o['cz'] - a[1]) * uz
                cuts.append((s - o['width'] / 2, s + o['width'] / 2))
            cur = 0.0
            runs = []
            for s0, s1 in sorted(cuts):
                if s0 > cur:
                    runs.append((cur, min(s0, L)))
                cur = max(cur, s1)
            if cur < L:
                runs.append((cur, L))
            nx, nz = -uz, ux
            if not in_poly(((a[0] + b[0]) / 2 + nx * 0.03, (a[1] + b[1]) / 2 + nz * 0.03), pts):
                nx, nz = -nx, -nz
            for s0, s1 in runs:
                if s1 - s0 < 0.02:
                    continue
                mid = (s0 + s1) / 2
                add_box('skirting', (s1 - s0, 0.065, 0.014), 0.003,
                        T(a[0] + ux * mid + nx * 0.007, 0.0325, a[1] + uz * mid + nz * 0.007) @ Ry(-math.atan2(uz, ux)), mat, coll)


def wall_line(w):
    dx, dz = math.cos(w['ang']) * w['len'] / 2, math.sin(w['ang']) * w['len'] / 2
    return (w['cx'] - dx, w['cz'] - dz), (w['cx'] + dx, w['cz'] + dz)


def outside_sign(data, o):
    """+1 / -1: the side of an opening (along its local +z) that looks out of the flat, or 0 for an inner one."""
    nx, nz = -math.sin(o['ang']), math.cos(o['ang'])
    d = o['thick'] / 2 + 0.25
    a = room_of(data, o['cx'] + nx * d, o['cz'] + nz * d)
    b = room_of(data, o['cx'] - nx * d, o['cz'] - nz * d)
    if a and not b:
        return -1
    if b and not a:
        return 1
    return 0


def build_openings(data, coll):
    frame = M('lacquer', '#f6f5f1', 0.3)
    handle = M('metal', '#b9bdc1', 0.25)
    for n, o in enumerate(data['openings']):
        base = T(o['cx'], 0, o['cz']) @ Ry(-o['ang'])
        w, thick, top, sill = o['width'], o['thick'], o['top'], o['sill']

        def box(size, pos, mat=frame, r=0.004, extra=None):
            add_box(f"open{n}", size, r, base @ (T(*pos) if extra is None else extra), mat, coll)

        if o['kind'] == 'window':
            h, f = top - sill, 0.06
            t = min(thick, 0.08)
            z = outside_sign(data, o) * max(0.0, thick / 2 - t / 2 - 0.03)
            for sx in (-1, 1):
                box((f, h, t), (sx * (w / 2 - f / 2), sill + h / 2, z))
            box((w, f, t), (0, top - f / 2, z))
            box((w, f, t), (0, sill + f / 2, z))
            panes = max(1, round(w / 0.75)) if w > 0.9 else 1
            pw = (w - 2 * f) / panes
            for i in range(panes):
                x = -w / 2 + f + pw * (i + 0.5)
                sash = 0.045
                for sx in (-1, 1):
                    box((sash, h - 2 * f, t * 0.8), (x + sx * (pw / 2 - sash / 2), sill + h / 2, z))
                for y in (sill + f + sash / 2, top - f - sash / 2):
                    box((pw - 2 * sash, sash, t * 0.8), (x, y, z))
                box((pw - 2 * sash, h - 2 * f - 2 * sash, 0.006), (x, sill + h / 2, z), M('window_glass'), 0.001)
                if i:
                    box((0.012, 0.13, 0.03), (x - pw / 2 + 0.03, sill + h * 0.45, z + (-outside_sign(data, o) or 1) * (t / 2 + 0.01)), handle)
            if sill > 0.3:
                for sz in (-1, 1):
                    box((w + 0.08, 0.035, 0.1), (0, sill - 0.012, sz * (thick / 2 + 0.02)), M('stone', '#d8d5ce', 0.2), 0.008)
            continue
        # door: lining, architraves, leaf
        lw, lh = w - 0.07, top - 0.045
        for sx in (-1, 1):
            box((0.035, top, thick + 0.004), (sx * (w / 2 - 0.0175), top / 2, 0))
        box((w, 0.035, thick + 0.004), (0, top - 0.0175, 0))
        for sz in (-1, 1):
            zz = sz * (thick / 2 + 0.008)
            for sx in (-1, 1):
                box((0.065, top + 0.05, 0.016), (sx * (w / 2 + 0.012), (top + 0.05) / 2, zz))
            box((w + 0.089, 0.065, 0.017), (0, top + 0.018, zz))
        d = 1 if o['hinge'] == 'a' else -1
        angle = [0, math.pi / 4, math.pi / 2][o['state']]
        edge = -d * (w / 2 - 0.035)
        if o['slide']:
            leaf = T(edge - d * lw * (angle / (math.pi / 2)), 0, o['swing'] * (thick / 2 + 0.045))
            box((w * 2, 0.045, 0.06), (-d * w / 2, top + 0.085, o['swing'] * (thick / 2 + 0.045)), M('metal', '#8d9196', 0.3))
        else:
            leaf = T(edge, 0, 0) @ Ry(-d * o['swing'] * angle)
        leaf = leaf @ T(d * lw / 2, 0, 0)
        door = M('lacquer', '#ece9e2', 0.32)
        if o['glass']:
            for sx in (-1, 1):
                box((0.11, lh, 0.042), None, door, extra=leaf @ T(sx * (lw / 2 - 0.055), lh / 2 + 0.012, 0))
            for y, hh in ((0.012 + 0.09, 0.18), (lh - 0.05, 0.11)):
                box((lw - 0.22, hh, 0.042), None, door, extra=leaf @ T(0, y, 0))
            box((lw - 0.22, lh - 0.29, 0.008), None, M('glass'), 0.001, leaf @ T(0, (0.19 + lh - 0.1) / 2, 0))
        else:
            box((lw, lh, 0.042), None, door, extra=leaf @ T(0, lh / 2 + 0.012, 0))
            for sz in (-1, 1):  # raised panel mouldings
                for y0, y1 in ((0.14, 0.82), (0.98, lh - 0.12)):
                    zz = sz * 0.0235
                    for yy in (y0, y1):
                        box((lw - 0.24, 0.018, 0.008), None, door, 0.003, leaf @ T(0, yy, zz))
                    for sx in (-1, 1):
                        box((0.018, y1 - y0, 0.008), None, door, 0.003, leaf @ T(sx * (lw / 2 - 0.129), (y0 + y1) / 2, zz))
        for sz in (-1, 1):
            hx = d * (lw / 2 - 0.07)
            box((0.035, 0.035, 0.012), None, handle, 0.005, leaf @ T(hx, 1.02, sz * 0.027))
            box((0.015, 0.015, 0.05), None, handle, 0.006, leaf @ T(hx, 1.02, sz * 0.047))
            box((0.13, 0.017, 0.016), None, handle, 0.007, leaf @ T(hx - d * 0.055, 1.02, sz * 0.066))


# ---------------------------------------------------------------- light

def kelvin(k):
    t = k / 100
    r = 255 if t <= 66 else 329.7 * (t - 60) ** -0.1332
    g = 99.47 * math.log(t) - 161.12 if t <= 66 else 288.12 * (t - 60) ** -0.0755
    b = 255 if t >= 66 else (0 if t <= 19 else 138.52 * math.log(t - 10) - 305.04)
    return tuple(lin(max(0, min(255, v)) / 255) for v in (r, g, b))


def point_light(name, pos, watts, temp, radius, coll):
    l = bpy.data.lights.new(name, 'POINT')
    l.energy, l.color, l.shadow_soft_size = watts, kelvin(temp), radius
    ob = bpy.data.objects.new(name, l)
    ob.location = pos
    return link(ob, coll)


def area_light(name, pos, direction, w, h, watts, color, coll, disk=False, camera=False):
    l = bpy.data.lights.new(name, 'AREA')
    l.shape = 'DISK' if disk else 'RECTANGLE'
    l.size, l.size_y = w, h
    l.energy, l.color = watts, color
    ob = bpy.data.objects.new(name, l)
    ob.location = pos
    ob.rotation_euler = Vector(direction).to_track_quat('-Z', 'Y').to_euler()
    ob.visible_camera = camera
    return link(ob, coll)


def build_fixtures(data, coll, lights_coll, lamps):
    H = data['ceiling']
    white = M('lacquer', '#f4f1ea', 0.35)
    for n, l in enumerate(data['lights']):
        room = next((r for r in data['rooms'] if r['id'] == l['room']), None)
        on = lamps(room)
        glow = M('emit', '#fff0da', 0.5, 6.0) if on else white
        x, y, z = l['x'], l['y'], l['z']
        if l['kind'] == 'pendant':
            tube_path('cord', [B(x, H, z), B(x, y + 0.03, z)], 0.004, M('plain', '#333333', 0.5), coll)
            add_lathe('canopy', [(0, 0), (0.05, 0), (0.05, 0.02), (0, 0.022)], T(x, H - 0.022, z), white, coll, seg=32)
            add_lathe('shade', [(0.24, -0.09), (0.26, -0.085), (0.215, 0.035), (0.05, 0.05), (0.045, 0.04), (0.205, 0.022), (0.24, -0.09)],
                      T(x, y, z), M('fabric', '#efe9de'), coll)
            add_lathe('diffuser', [(0, -0.062), (0.2, -0.062), (0.2, -0.055), (0, -0.055)], T(x, y, z), glow, coll)
            if on:
                area_light('pendant', B(x, y - 0.1, z), (0, 0, -1), 0.36, 0.36, 40, kelvin(3900), lights_coll, disk=True)
                point_light('pendant_up', B(x, y - 0.02, z), 14, 3900, 0.1, lights_coll)
        elif l['kind'] == 'sconce':
            add_lathe('sconce', sphere_profile(0.06, 0, math.pi / 2), T(x, y, z), white, coll, seg=32)
            if on:
                point_light('sconce', B(x, y - 0.04, z), 9, 3300, 0.04, lights_coll)
        else:
            add_lathe('spot_ring', [(0.046, 0), (0.062, 0.002), (0.062, 0.012), (0.046, 0.012), (0.046, 0)], T(x, H - 0.012, z), white, coll, seg=32)
            add_lathe('spot_glow', [(0, 0), (0.046, 0), (0.046, 0.004), (0, 0.004)], T(x, H - 0.008, z), glow, coll, seg=32)
            if on:
                area_light('spot', B(x, H - 0.03, z), (0, 0, -1), 0.09, 0.09, 22, kelvin(4100), lights_coll, disk=True)
    for s in data['switches']:
        mx = T(s['x'], s['y'], s['z']) @ Ry(s['rot'])
        add_box('switch', (0.085, 0.085, 0.011), 0.005, mx, white, coll)
        add_box('rocker', (0.05, 0.05, 0.007), 0.003, mx @ T(0, 0, 0.007), white, coll)


SKY = {  # zenith, horizon, ground (sRGB), sky strength, sun strength, window light per m2, window colour (K)
    'day': ('#4f86d6', '#b9d6f4', '#7f8f6c', 1.1, 3.2, 38, 6500),
    'sunset': ('#43558f', '#f4a46a', '#4f463d', 0.6, 2.4, 14, 3800),
    'night': ('#070b18', '#131c33', '#05060a', 0.25, 0.05, 1.2, 9000),
}
SUN_DIR = {'day': (0.55, 0.75, -0.35), 'sunset': (0.9, 0.16, 0.45), 'night': (0.3, 0.6, 0.2)}


def build_sky(data, env, lights_coll):
    zenith, horizon, ground, strength, sun_w, win_w, win_k = SKY[env]
    world = bpy.data.worlds.new('sky')
    bpy.context.scene.world = world
    world.use_nodes = True
    nt = world.node_tree
    nt.nodes.clear()
    out = node(nt, 'ShaderNodeOutputWorld', 600, 0)
    bg = node(nt, 'ShaderNodeBackground', 400, 0)
    tc = node(nt, 'ShaderNodeTexCoord', -800, 0)
    sep = node(nt, 'ShaderNodeSeparateXYZ', -600, 0)
    nz = node(nt, 'ShaderNodeTexNoise', -600, -200)
    nz.inputs['Scale'].default_value = 14
    add = node(nt, 'ShaderNodeMath', -350, 0, operation='MULTIPLY_ADD')
    add.inputs[1].default_value = 0.09  # ragged skyline
    ramp = node(nt, 'ShaderNodeValToRGB', 0, 0)
    mr = node(nt, 'ShaderNodeMapRange', -180, 0)
    mr.inputs['From Min'].default_value = -1
    nt.links.new(tc.outputs['Generated'], sep.inputs[0])
    nt.links.new(tc.outputs['Generated'], nz.inputs['Vector'])
    nt.links.new(nz.outputs['Fac'], add.inputs[0])
    nt.links.new(sep.outputs['Z'], add.inputs[2])
    nt.links.new(add.outputs[0], mr.inputs['Value'])
    nt.links.new(mr.outputs['Result'], ramp.inputs['Fac'])
    els = ramp.color_ramp.elements
    els[0].position, els[0].color = 0.3, rgba(ground)
    els[1].position, els[1].color = 0.505, rgba(ground, 0.8)
    for pos, col in ((0.53, horizon), (0.62, horizon), (0.9, zenith)):
        e = els.new(pos)
        e.color = rgba(col)
    bg.inputs['Strength'].default_value = strength
    nt.links.new(ramp.outputs['Color'], bg.inputs['Color'])
    lp = node(nt, 'ShaderNodeLightPath', 0, 500)
    seen = node(nt, 'ShaderNodeBackground', 400, -200)
    seen.inputs['Strength'].default_value = strength * {'day': 0.8, 'sunset': 0.8, 'night': 1.0}[env]
    nt.links.new(ramp.outputs['Color'], seen.inputs['Color'])
    studio = node(nt, 'ShaderNodeBackground', 400, -400, name='studio')
    studio.inputs['Color'].default_value = rgba('#d9dde2' if env != 'night' else '#1b2030')
    pick = node(nt, 'ShaderNodeMixShader', 600, -250, name='backdrop')
    pick.inputs['Fac'].default_value = 0.0
    nt.links.new(seen.outputs[0], pick.inputs[1])
    nt.links.new(studio.outputs[0], pick.inputs[2])
    mix = node(nt, 'ShaderNodeMixShader', 800, 0)
    nt.links.new(lp.outputs['Is Camera Ray'], mix.inputs['Fac'])
    nt.links.new(bg.outputs[0], mix.inputs[1])
    nt.links.new(pick.outputs[0], mix.inputs[2])
    out.location = (1000, 0)
    nt.links.new(mix.outputs[0], out.inputs['Surface'])

    sun = bpy.data.lights.new('sun', 'SUN')
    sun.energy = sun_w
    sun.angle = math.radians(1.5)
    sun.color = kelvin({'day': 5600, 'sunset': 2600, 'night': 9500}[env])
    ob = bpy.data.objects.new('sun', sun)
    d = B(*SUN_DIR[env]).normalized()
    ob.rotation_euler = d.to_track_quat('Z', 'Y').to_euler()
    link(ob, lights_coll)

    for o in data['openings']:
        sgn = outside_sign(data, o)
        if o['kind'] != 'window' or not sgn:
            continue
        nx, nz_ = -math.sin(o['ang']) * sgn, math.cos(o['ang']) * sgn
        h = o['top'] - o['sill']
        dist = o['thick'] / 2 + 0.12
        area_light('daylight', B(o['cx'] + nx * dist, o['sill'] + h / 2, o['cz'] + nz_ * dist), B(-nx, -0.15, -nz_),
                   o['width'], h, win_w * o['width'] * h, kelvin(win_k), lights_coll)


def has_daylight(data, room):
    """Rooms that get daylight directly, or through a window shared with a room that does."""
    def windows(r):
        for o in data['openings']:
            if o['kind'] != 'window' and not o['glass']:
                continue
            nx, nz = -math.sin(o['ang']), math.cos(o['ang'])
            d = o['thick'] / 2 + 0.25
            for s in (1, -1):
                if room_of(data, o['cx'] + s * nx * d, o['cz'] + s * nz * d) is r:
                    yield o
    return any(True for _ in windows(room))


# ---------------------------------------------------------------- cameras

EYE = 1.45


def footprint_hit(p, items, grow, min_top):
    for f in items:
        if f['y'] + f['h'] < min_top or f['y'] > 1.9:
            continue
        dx, dz = p[0] - f['x'], p[1] - f['z']
        c, s = math.cos(f['rot']), math.sin(f['rot'])
        if abs(dx * c - dz * s) < f['w'] / 2 + grow and abs(dx * s + dz * c) < f['d'] / 2 + grow:
            return f
    return None


def visible(a, b, poly):
    for i in range(12):
        t = (i + 0.5) / 12.5
        if not in_poly((a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t), poly):
            return False
    return True


def camera_views(data, room, count, aspect):
    """[(position (x,z), yaw target (x,z), horizontal fov)] for one room: from the edges and corners, looking
    where the most furniture and floor is in sight, and each view different from the others."""
    poly = room['polygon']
    xs, zs = [p[0] for p in poly], [p[1] for p in poly]
    items = [f for f in data['furniture'] if in_poly((f['x'], f['z']), poly)]
    area = abs(sum(poly[i][0] * poly[(i + 1) % len(poly)][1] - poly[(i + 1) % len(poly)][0] * poly[i][1] for i in range(len(poly)))) / 2
    fov = math.radians(102 if area < 4.5 else 92 if area < 9 else 82)
    edge = lambda p: min(dist_seg(p, poly[i], poly[(i + 1) % len(poly)]) for i in range(len(poly)))
    step = max(0.08, min(0.25, math.sqrt(area) / 18))
    grid = []
    x = min(xs) + 0.05
    while x < max(xs):
        z = min(zs) + 0.05
        while z < max(zs):
            if in_poly((x, z), poly):
                grid.append((x, z))
            z += step
        x += step
    cands = [p for p in grid if 0.12 <= edge(p) <= 0.65]
    doorways = []  # standing in a door: the classic way to photograph a small room
    for o in data['openings']:
        if o['kind'] != 'door':
            continue
        nx, nz = -math.sin(o['ang']), math.cos(o['ang'])
        for side in (1, -1):
            d = o['thick'] / 2 + 0.07
            p = (o['cx'] + side * nx * d, o['cz'] + side * nz * d)
            if in_poly(p, poly):
                doorways.append(p)
    cands += doorways
    free = [p for p in cands if not footprint_hit(p, items, 0.12, EYE - 0.45)]
    if len(free) < count * 3:
        free = [p for p in grid if edge(p) >= 0.1 and not footprint_hit(p, items, 0.04, EYE - 0.15)]
    if not free:
        free = grid or [(sum(xs) / len(xs), sum(zs) / len(zs))]
    samples = []  # (point, weight)
    for f in items:
        if f['y'] > 2.0:
            continue
        samples.append(((f['x'], f['z']), 0.6 + min(2.5, f['w'] * f['d'] + f['w'] * f['h'] * 0.5)))
    for p in grid[::max(1, len(grid) // 40)]:
        samples.append((p, 0.12))
    cand = []
    for p in free:
        for k in range(32):
            yaw = k * 2 * math.pi / 32
            dirx, dirz = math.cos(yaw), math.sin(yaw)
            seen = []
            score = 0.0
            for i, (q, wgt) in enumerate(samples):
                dx, dz = q[0] - p[0], q[1] - p[1]
                dist = math.hypot(dx, dz)
                if dist < 0.45:
                    continue
                along = (dx * dirx + dz * dirz) / dist
                if along < math.cos(fov / 2 * 0.92) or not visible(p, q, poly):
                    continue
                seen.append(i)
                score += wgt * (0.6 + 0.4 * along) * min(1.0, dist / 1.6)
            # how far can the lens really see: walls and tall things close by make a poor picture
            reach = []
            for i in range(9):
                a = yaw + (i / 8 - 0.5) * fov * 0.9
                dd = 0.15
                while dd < 4.0:
                    q = (p[0] + math.cos(a) * dd, p[1] + math.sin(a) * dd)
                    if not in_poly(q, poly) or footprint_hit(q, items, 0.0, EYE - 0.25):
                        break
                    dd += 0.15
                reach.append(dd)
            score += sum(min(r, 3.0) for r in reach) / len(reach) * (3.2 if area < 6 else 2.2)
            score -= sum(1 for r in reach if r < 0.6) * 0.9
            if p in doorways:
                score += 1.5
            cand.append((score, p, yaw, seen))
    cand.sort(key=lambda c: -c[0])
    chosen = []
    covered = {}
    while len(chosen) < count and cand:
        best, best_score = None, -1e9
        for c in cand:
            score = c[0] - sum(samples[i][1] * 0.28 * min(2, covered.get(i, 0)) for i in c[3])
            for o in chosen:
                turn = abs((c[2] - o[2] + math.pi) % (2 * math.pi) - math.pi)
                near = math.dist(c[1], o[1])
                score -= max(0.0, 1 - turn / 1.9) * 5 + max(0.0, 1 - near / 1.4) * 3
            if score > best_score:
                best, best_score = c, score
        chosen.append(best)
        for i in best[3]:
            covered[i] = covered.get(i, 0) + 1
    return [(c[1], (c[1][0] + math.cos(c[2]) * 2, c[1][1] + math.sin(c[2]) * 2), fov) for c in chosen]


def make_camera(name, pos, target, fov, aspect, coll):
    cam = bpy.data.cameras.new(name)
    cam.sensor_width = 36
    cam.sensor_fit = 'HORIZONTAL'
    if aspect < 1.2:
        cam.sensor_fit = 'VERTICAL' if aspect < 1 else 'HORIZONTAL'
    cam.lens = 18 / math.tan(fov / 2)
    cam.shift_y = -0.09 if aspect >= 1.2 else -0.05  # level camera, more floor than ceiling: walls stay vertical
    cam.clip_start = 0.03
    ob = bpy.data.objects.new(name, cam)
    ob.location = B(pos[0], EYE, pos[1])
    d = B(target[0] - pos[0], -0.12, target[1] - pos[1])
    ob.rotation_euler = d.to_track_quat('-Z', 'Y').to_euler()
    return link(ob, coll)


def overview_camera(data, aspect, coll):
    pts = [p for r in data['rooms'] for p in r['polygon']]
    xs, zs = [p[0] for p in pts], [p[1] for p in pts]
    cx, cz = (min(xs) + max(xs)) / 2, (min(zs) + max(zs)) / 2
    cam = bpy.data.cameras.new('overview')
    cam.lens = 70
    ob = bpy.data.objects.new('overview', cam)
    elevation = math.radians(62)
    w, d = max(xs) - min(xs), max(zs) - min(zs)
    half_h = math.atan(18 / 70) if aspect >= 1 else math.atan(18 * aspect / 70)
    half_v = math.atan(18 / aspect / 70) if aspect >= 1 else math.atan(18 / 70)
    dist = max((w / 2 + 0.5) / math.tan(half_h), (d / 2 * math.sin(elevation) + 1.6) / math.tan(half_v)) + 1.2
    ob.location = B(cx, dist * math.sin(elevation), cz + dist * math.cos(elevation))
    ob.rotation_euler = (B(cx, 0.5, cz) - ob.location).to_track_quat('-Z', 'Y').to_euler()
    return link(ob, coll)


# ---------------------------------------------------------------- render

def setup_cycles(scene, o):
    scene.render.engine = 'CYCLES'
    c = scene.cycles
    device = 'CPU'
    try:
        prefs = bpy.context.preferences.addons['cycles'].preferences
        for kind in ('METAL', 'OPTIX', 'CUDA', 'HIP', 'ONEAPI'):
            try:
                prefs.compute_device_type = kind
            except TypeError:
                continue
            prefs.get_devices()
            gpus = [d for d in prefs.devices if d.type == kind]
            if gpus:
                for d in prefs.devices:
                    d.use = d.type == kind
                c.device = 'GPU'
                device = kind
                break
    except Exception as e:  # noqa: BLE001 - any failure just means rendering on the CPU
        print('GPU not used:', e)
    c.samples = o['samples']
    c.use_adaptive_sampling = True
    c.adaptive_threshold = 0.012 if o['samples'] >= 400 else 0.02
    c.use_denoising = True
    try:
        c.denoiser = 'OPENIMAGEDENOISE'
    except TypeError:
        pass
    c.max_bounces = 10
    c.diffuse_bounces = 5
    c.glossy_bounces = 5
    c.transmission_bounces = 10
    c.transparent_max_bounces = 16
    c.sample_clamp_indirect = 8
    c.caustics_reflective = False
    c.caustics_refractive = False
    scene.render.use_persistent_data = True
    scene.render.image_settings.file_format = 'PNG'
    vs = scene.view_settings
    vs.view_transform = 'AgX'
    for look in ('AgX - Medium High Contrast', 'Medium High Contrast'):
        try:
            vs.look = look
            break
        except TypeError:
            pass
    return device


def auto_exposure(scene, o, tmp):
    """A small test render decides the exposure, the way a camera meters the room."""
    target = {'day': 0.56, 'sunset': 0.49, 'night': 0.41}[o['lighting']]
    r, c = scene.render, scene.cycles
    keep = (r.resolution_x, r.resolution_y, c.samples, r.filepath)
    r.resolution_x, r.resolution_y = 192, max(1, round(192 * o['height'] / o['width']))
    c.samples = 24
    scene.view_settings.exposure = 0.0
    for _ in range(2):
        r.filepath = tmp
        bpy.ops.render.render(write_still=True)
        img = bpy.data.images.load(tmp)
        px = np.empty(len(img.pixels), dtype=np.float32)
        img.pixels.foreach_get(px)
        bpy.data.images.remove(img)
        lum = px.reshape(-1, 4)[:, :3] @ np.array((0.2126, 0.7152, 0.0722), dtype=np.float32)
        mean = float(np.clip(lum, 0.01, 0.99).mean())
        scene.view_settings.exposure = max(-3.0, min(4.0, scene.view_settings.exposure + 1.7 * math.log2(target / mean)))
    r.resolution_x, r.resolution_y, c.samples, r.filepath = keep


class Status:
    """out/status.json: read by the local helper to show progress in the app."""

    def __init__(self, out, total):
        self.path = os.path.join(out, 'status.json')
        self.d = {'total': total, 'done': 0, 'current': '', 'images': [], 'state': 'building'}
        self.save()

    def save(self, **kw):
        self.d.update(kw)
        with open(self.path + '.tmp', 'w', encoding='utf-8') as f:
            json.dump(self.d, f)
        os.replace(self.path + '.tmp', self.path)
        print('PROGRESS', self.d['state'], f"{self.d['done']}/{self.d['total']}", self.d['current'], flush=True)


def main():
    data, o, out, no_render = load_input()
    os.makedirs(out, exist_ok=True)
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    env = o['lighting']
    wanted = [r for r in data['rooms'] if r['id'] in o['rooms'] and not r['skip']]
    total = len(wanted) * o['angles'] + (1 if o.get('overview') else 0)
    status = Status(out, total)

    def lamps(room):
        if o['lamps'] != 'auto':
            return o['lamps'] == 'on'
        return env != 'day' or room is None or not has_daylight(data, room)

    arch, ceil, furn, fixtures, lights, cams = (collection(n) for n in ('Architecture', 'Ceiling', 'Furniture', 'Fixtures', 'Lights', 'Cameras'))
    build_floors(data, arch, ceil)
    build_walls(data, arch)
    build_skirting(data, arch)
    build_openings(data, arch)
    build_furniture(data, furn, o['lamps'] == 'on' or (o['lamps'] == 'auto' and env != 'day'), lights)
    build_fixtures(data, fixtures, lights, lamps)
    build_sky(data, env, lights)

    aspect = o['width'] / o['height']
    shots = []
    rooms_by_shot = {}
    seen_names = {}
    for room in wanted:
        base = safe_name(room['name'])
        seen_names[base] = seen_names.get(base, 0) + 1
        if seen_names[base] > 1:
            base += f'_{seen_names[base]}'
        for i, (pos, target, fov) in enumerate(camera_views(data, room, o['angles'], aspect)):
            name = f'{base}_{i + 1}'
            rooms_by_shot[name] = room
            shots.append((name, room['name'], make_camera(name, pos, target, fov, aspect, cams)))
    if o.get('overview'):
        shots.append(('overview', 'Whole flat', overview_camera(data, aspect, cams)))

    scene.render.resolution_x, scene.render.resolution_y = o['width'], o['height']
    scene.render.resolution_percentage = 100
    device = setup_cycles(scene, o)
    if shots:
        scene.camera = shots[0][2]
    blend = os.path.join(out, safe_name(data['name']) + '.blend')
    bpy.ops.wm.save_as_mainfile(filepath=blend, compress=True)
    status.save(total=len(shots), blend=blend, device=device, state='saved' if no_render else 'rendering')
    if no_render:
        return

    tmp = os.path.join(out, '.meter.png')
    for n, (name, title, cam) in enumerate(shots):
        status.save(current=name, done=n)
        t0 = time.time()
        scene.camera = cam
        over = name == 'overview'
        ceil.hide_render = over
        scene.world.node_tree.nodes['backdrop'].inputs['Fac'].default_value = 1.0 if over else 0.0
        for ob in fixtures.objects:
            ob.hide_render = over and ob.location.z + max((v[2] for v in ob.bound_box), default=0) > data['ceiling'] - 0.4
        room = rooms_by_shot.get(name)
        if hasattr(scene.view_settings, 'use_white_balance'):
            warm = room is not None and (env == 'night' or not has_daylight(data, room))
            scene.view_settings.use_white_balance = True
            scene.view_settings.white_balance_temperature = 4900 if warm else 6500
        auto_exposure(scene, o, tmp)
        scene.render.filepath = os.path.join(out, name + '.png')
        bpy.ops.render.render(write_still=True)
        status.d['images'].append({'file': name + '.png', 'room': title, 'seconds': round(time.time() - t0)})
        status.save(done=n + 1)
    ceil.hide_render = False
    if os.path.exists(tmp):
        os.remove(tmp)
    status.save(state='done', current='')
    print('Images are in', out)


if __name__ == '__main__':
    try:
        main()
    except Exception:
        import traceback
        traceback.print_exc()
        sys.exit(1)
