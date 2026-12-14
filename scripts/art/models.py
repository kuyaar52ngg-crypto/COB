"""Run from the project root with blender -b --factory-startup -P scripts/art/models.py."""
from pathlib import Path
import math
import random
import bpy
from mathutils import Vector

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
out = Path.cwd() / 'public/models'
out.mkdir(parents=True, exist_ok=True)
random.seed(5)


def paint(code):
    material = bpy.data.materials.get(code)
    if not material:
        material = bpy.data.materials.new(code)
        material.diffuse_color = [pow(int(code[i:i+2], 16) / 255, 2.2) for i in [0, 2, 4]] + [1]
        material.use_nodes = True
        material.node_tree.nodes.get("Principled BSDF").inputs["Base Color"].default_value = material.diffuse_color
    return material


def finish(color, bevel=0):
    obj = bpy.context.object
    obj.data.materials.append(paint(color))
    if bevel:
        modifier = obj.modifiers.new('Edge', 'BEVEL')
        modifier.width = bevel
        modifier.segments = 1
        bpy.ops.object.modifier_apply(modifier=modifier.name)
    return obj


def block(x, y, z, w, d, h, color, bevel=0):
    bpy.ops.mesh.primitive_cube_add(size=1, location=(x, y, z))
    bpy.context.object.dimensions = w, d, h
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    return finish(color, bevel)


def disc(x, y, z, radius, depth, color):
    bpy.ops.mesh.primitive_cylinder_add(vertices=16, radius=radius, depth=depth,
                                       location=(x, y, z), rotation=(math.pi / 2, 0, 0))
    return finish(color)


def export(name):
    bpy.ops.object.select_all(action='DESELECT')
    for obj in scene.objects:
        if obj.type == 'MESH' and obj.name not in ['truck', 'platform']:
            obj.select_set(True)
            bpy.context.view_layer.objects.active = obj
    bpy.ops.object.join()
    obj = bpy.context.object
    obj.name = name
    bpy.ops.object.origin_set(type='ORIGIN_CURSOR')
    if name == 'truck':
        platform.select_set(True)
    bpy.ops.export_scene.gltf(filepath=str(out / (name + '.glb')), use_selection=True,
                              export_format='GLB', export_texcoords=False)
    return obj


blue, navy, steel, glass, snow = '1767cb', '182e48', '93b6d2', '274764', 'f7fbff'
# Snow bank and the tree line behind the truck
block(0, 0, -.2, 11, 5.3, .4, snow, .18)
for x in [-4.9, -4.25, -3.6, .3, 1.15, 3.9, 4.6]:
    y, h = random.uniform(1.65, 2.2), random.uniform(1.2, 2.6)
    block(x, y, .25, .12, .12, .5, navy)
    for j in range(3):
        for shift, color in [(0, '427283'), (.12, snow)]:
            bpy.ops.mesh.primitive_cone_add(vertices=7, radius1=h*(.24-.04*j), depth=.5*h,
                                            location=(x, y, (.4 + .2*j)*h+shift))
            finish(color)
for x in range(9):
    bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=1, radius=.38, location=(x-4, 2.25, .02))
    finish(snow)
# Frame, flatbed, bulkhead, side rails
block(-.5, 0, .84, 7.5, 1.6, .45, navy, .08)
block(.65, 0, 1.27, 5.35, 2.38, .24, steel, .04)
block(-1.97, 0, 2.13, .14, 2.35, 1.7, blue)
block(.65, 1.15, 1.73, 5.35, .09, .86, blue)
for s in [-1, 1]:
    block(.65, s*1.18, 1.32, 5.4, .1, .27, blue)
    for i in range(9):
        block(-1.75+i*.59, s*1.24, 1.32, .32, .03, .055, 'ffb240')
    block(-.78, s*.9, .77, 1.25, .48, .61, steel, .1)
    for i in [-1.15, -.4]:
        block(i, s*1.15, .78, .085, .04, .52, navy)
    for x in [-3.16, .98, 2.45]:
        for y, r, depth, color in [(1, .58, .51, '142238'), (1.26, .375, .04, steel),
                                   (1.3, .28, .05, navy), (1.34, .17, .06, steel)]:
            disc(x, y*s, .58, r, depth, color)
        block(x, s*1.05, 1.19, 1.4, .55, .13, navy, .045)
# Cab
block(-3.23, 0, 2.13, 2.17, 2.25, 1.95, blue, .14)
block(-3.22, 0, 3.14, 2.24, 2.36, .25, '237bea', .1)
block(-3.18, 0, 3.28, 2.04, 2.14, .1, snow, .045)
block(-4.29, 0, 2.53, .11, 2.04, .87, glass, .05)
block(-4.36, 0, 2.53, .03, .045, .85, steel)
block(-4.4, 0, .94, .27, 2.39, .43, steel, .06)
block(-4.335, 0, 1.53, .11, 1.41, .88, navy)
for i in range(4):
    block(-4.405, 0, 1.3+i*.17, .045, 1.32, .05, steel)
for s in [-1, 1]:
    block(-3.34, s*1.12, 2.53, 1.46, .12, .87, glass, .065)
    block(-3.34, s*1.138, 1.68, 1.49, .04, .72, '237bea')
    block(-2.87, s*1.18, 1.95, .31, .05, .075, navy)
    block(-4.1, s*1.31, 2.41, .065, .42, .08, navy)
    block(-4.11, s*1.53, 2.56, .19, .13, .46, navy, .04)
    block(-4.34, s*.9, 1.41, .14, .32, .24, 'fff6cf')
    block(-4.34, s*.9, 1.64, .13, .32, .12, 'ff9717')
    block(-3.91, s*.83, 3.39, .2, .17, .12, 'ffa61d')
# Tail lift and a parcel awaiting loading
platform = block(4.01, 0, .22, 1.38, 2.34, .18, steel, .045)
platform.name = 'platform'
for s in [-1, 1]:
    block(3.36, s*1.13, .78, .13, .14, 1.27, navy)
export('truck')
# Box mesh, with folded lid, tape and printed shipping label
block(0, 0, .45, 1.16, 1.02, .9, 'ce8645', .035)
for s in [-1, 1]:
    block(s*.295, 0, .91, .57, 1, .036, 'eeae63')
block(0, 0, .935, .18, .99, .02, 'ffdb93')
block(0, -.515, .74, .18, .02, .37, 'ffdb93')
block(.29, -.522, .39, .36, .02, .32, snow)
for i in range(4):
    block(.19+i*.06, -.54, .41, .03, .02, .14, navy)
box = export('boxes')
box.location = (4.07, 0, .31)
boxes = []
for i in range(16):
    copy = box.copy()
    boxes.append(copy)
    scene.collection.objects.link(copy)
    copy.location = (-1.21+i%4*1.28, .54-(i//4%2)*1.08, 1.39+i//8*.95)

scene.world = bpy.data.worlds.new('Soft daylight')
scene.world.color = (.73, .84, 1)
bpy.ops.object.light_add(type='AREA', location=(-4, -5, 10))
bpy.context.object.data.energy = 1250
bpy.context.object.data.shape = 'DISK'
bpy.context.object.data.size = 7
bpy.ops.object.camera_add(location=(-8, -16, 9))
camera = bpy.context.object
camera.rotation_euler = (Vector((0, 0, 1.18))-camera.location).to_track_quat('-Z', 'Y').to_euler()
camera.data.type = 'ORTHO'
camera.data.ortho_scale = 14.3
scene.camera = camera
scene.view_settings.view_transform = 'Standard'
scene.render.engine = 'CYCLES'
scene.cycles.samples = 12
scene.render.film_transparent = True
scene.render.resolution_x, scene.render.resolution_y = 1100, 550
scene.render.image_settings.file_format = 'WEBP'
scene.render.image_settings.color_mode = 'RGBA'
for count in [0, 1, 4, 8, 12, 16]:
    for i, parcel in enumerate(boxes):
        parcel.hide_render = i >= count
    scene.render.filepath = str(out / f'loading-{count}.webp')
    bpy.ops.render.render(write_still=True)
