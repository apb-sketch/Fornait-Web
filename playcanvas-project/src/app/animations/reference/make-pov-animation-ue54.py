"""Convert the UE 5.4 snapshot's ACL samples to the PlayCanvas Player POV rig.

Usage: python make-pov-animation-ue54.py EXTRACTED_SNAPSHOT PLAYCANVAS_PROJECT STAGING
Writes a candidate GLB, manifest and source evidence to STAGING.
"""
import hashlib
import json
import math
from pathlib import Path
import struct
import subprocess
import sys

SNAPSHOT, REPO, staging = [Path(arg).resolve() for arg in sys.argv[1:]]
staging.mkdir(parents=True, exist_ok=True)
identity = (0, 0, 0, 1)
FALLBACK = (0, 0, 0)

def mul(a, b):
    x, y, z, w = a
    u, v, s, t = b
    return (w*u + x*t + y*s - z*v, w*v - x*s + y*t + z*u,
            w*s + x*v - y*u + z*t, w*t - x*u - y*v - z*s)

def inverse(q):
    x, y, z, w = q
    return (-x, -y, -z, w)

def unit(values):
    length = math.sqrt(sum(v*v for v in values))
    return tuple(v/length for v in values)
def read(path):
    return json.loads(path.read_bytes())

def write_project_json(output, project_path, value):
    prettier = REPO/'node_modules/prettier/bin/prettier.cjs'
    formatted = subprocess.run(
        ['node',str(prettier),'--stdin-filepath',str(REPO/project_path)],
        input=json.dumps(value,ensure_ascii=False).encode('utf-8'),
        stdout=subprocess.PIPE, check=True, cwd=REPO,
    )
    output.write_bytes(formatted.stdout)

def ue_quat(values):
    x, y, z, w = values
    return unit((-x, -z, -y, w))

def cm_to_gltf(values):
    x, y, z = values
    return x/100, z/100, y/100

def rotate(q, vector):
    return mul(mul(q, (*vector, 0)), inverse(q))[:3]

def align_aim(target_aim, source_aim):
    ax,ay,az = unit(target_aim)
    bx,by,bz = unit(source_aim)
    alignment = 1 + ax*bx + ay*by + az*bz
    assert alignment > 1e-5, 'Opposite anatomical bind directions'
    return unit((ay*bz-az*by, az*bx-ax*bz, ax*by-ay*bx, alignment))

def add(a,b):
    return tuple(x+y for x,y in zip(a,b))

def sub(a,b):
    return tuple(x-y for x,y in zip(a,b))

def scale(v,amount):
    return tuple(x*amount for x in v)

def dot(a,b):
    return sum(x*y for x,y in zip(a,b))

def to_dict(path):
    return {'path':path.as_posix(), 'bytes':path.stat().st_size, 'sha256':hashlib.sha256(path.read_bytes()).hexdigest()}

skeleton_path = SNAPSHOT/'esqueleto-compartido.json'
skeleton = read(skeleton_path)
source_bones = [{'Name':j['name'], 'ParentIndex':j['parent']} for j in skeleton['joints']]
source_bind = [tuple(j['bind']) for j in skeleton['joints']]
source_index = {bone['Name'].lower(): i for i, bone in enumerate(source_bones)}
target_path = REPO/'src/app/skins/F_MED_ShoneStays/body.glb'
raw_target = target_path.read_bytes()
target = json.loads(raw_target[20:20+struct.unpack_from('<I', raw_target, 12)[0]])
destination = target['nodes']
target_parents = {child: index for index, node in enumerate(destination) for child in node.get('children', [])}
target_world = {}
ordered = []

def walk(index, rotation):
    ordered.append(index)
    target_world[index] = mul(rotation, destination[index].get('rotation', identity))
    for child in destination[index].get('children', []):
        walk(child, target_world[index])

for root in target['scenes'][target.get('scene', 0)]['nodes']:
    walk(root, identity)
joints = set(target['skins'][0]['joints'])
mapping = {}
for index in ordered:
    name = destination[index].get('name', f'node_{index}').lower()
    source = source_index.get(name)
    if index not in joints or source is None:
        continue
    source_parent = source_bones[source]['ParentIndex']
    target_parent = target_parents.get(index)
    if source_parent >= 0:
        assert target_parent in mapping and mapping[target_parent] == source_parent, name
    mapping[index] = source

assert any(destination[j]['name'] == 'pelvis' for j in mapping)
essential = {'pelvis', 'clavicle_l', 'clavicle_r', 'spine_01', 'spine_02', 'spine_05', 'upperarm_l', 'upperarm_r',
             'lowerarm_l', 'lowerarm_r', 'hand_l', 'hand_r', 'thigh_l', 'thigh_r', 'calf_l', 'calf_r', 'foot_l', 'foot_r'}
assert essential.issubset({destination[j]['name'] for j in mapping})
by_name = {destination[j]['name']:j for j in mapping}
def reconstruct_grip(angles, rotations, source_centers):
    centers = {}
    for j in ordered:
        parent = target_parents.get(j)
        offset = destination[j].get('translation',FALLBACK)
        centers[j] = add(centers[parent],rotate(angles[parent],offset)) if parent is not None else offset
    target_anchor = scale(add(centers[by_name['upperarm_l']],centers[by_name['upperarm_r']]),.5)
    source_anchor = scale(add(source_centers[source_index['upperarm_l']],source_centers[source_index['upperarm_r']]),.5)
    for side in ('l','r'):
        offset = sub(source_centers[source_index[f'hand_{side}']],source_anchor)
        goal = add(target_anchor,offset)
        upper, lower, hand = [by_name[f'{bone}_{side}'] for bone in ('upperarm','lowerarm','hand')]
        shoulder, elbow, wrist = [centers[j] for j in (upper,lower,hand)]
        first,second = math.dist(shoulder,elbow),math.dist(elbow,wrist)
        direction = unit(sub(goal,shoulder))
        reach = min(first+second-1e-5,max(abs(first-second)+1e-5,math.dist(shoulder,goal)))
        along = (reach**2+first**2-second**2)/(2*reach)
        bend = sub(sub(elbow,shoulder),scale(direction,dot(sub(elbow,shoulder),direction)))
        if math.dist(bend,FALLBACK)<1e-5:
            raise ValueError('Cannot determine the arm bend plane')
        new_elbow = add(shoulder,add(scale(direction,along),scale(unit(bend),math.sqrt(max(0,first**2-along**2)))))
        new_wrist = add(shoulder,scale(direction,reach))
        upper_world = mul(align_aim(sub(elbow,shoulder),sub(new_elbow,shoulder)),angles[upper])
        lower_world = mul(align_aim(sub(wrist,elbow),sub(new_wrist,new_elbow)),angles[lower])
        for j, world, parent in ((upper,upper_world,angles[target_parents[upper]]),
                                 (lower,lower_world,upper_world),(hand,angles[hand],lower_world)):
            rotations[j][-1] = unit(mul(inverse(parent),world))

# Compact glTF with the destination's exact node hierarchy and only transform channels.
model = {'asset':{'version':'2.0','generator':'playcanvas-project POV retarget'},
         'scene':target.get('scene', 0), 'scenes':target['scenes'],
         'nodes':[{**{k: v for k,v in n.items() if k in ('children','rotation','translation','scale')}, 'name':n.get('name',f'node_{i}')}
                  for i,n in enumerate(destination)],
         'animations':[], 'accessors':[], 'bufferViews':[]}
socket = len(model['nodes'])
right_hand = by_name['hand_r']
model['nodes'][right_hand]['children'] = [*model['nodes'][right_hand]['children'], socket]
model['nodes'].append({'name':'pov_weapon_r'})
binary = bytearray()

def accessor(rows, components, is_time=False):
    assert all(math.isfinite(v) for row in rows for v in row)
    samples = struct.pack('<'+'f'*(len(rows)*components), *(v for row in rows for v in row))
    model['bufferViews'].append({'buffer':0, 'byteOffset':len(binary), 'byteLength':len(samples)})
    binary.extend(samples)
    entry = {'bufferView':len(model['bufferViews'])-1, 'componentType':5126,
             'type':{1:'SCALAR',3:'VEC3',4:'VEC4'}[components], 'count':len(rows)}
    if is_time:
        entry.update({'min':list(rows[0]), 'max':list(rows[-1])})
    model['accessors'].append(entry)
    return len(model['accessors'])-1

def new_clip(label, samples, fps):
    animation = {'name':label, 'channels':[], 'samplers':[]}
    model['animations'].append(animation)
    timeline = accessor([(i/fps,) for i in range(samples)], 1, True)
    single = None
    def write(joint, channel, values):
        nonlocal single
        input_index = timeline
        if all(all(abs(a-b) < 1e-7 for a,b in zip(values[0],v)) for v in values[1:]):
            # Preserve the clip duration even when every channel is constant.
            if single is None:
                single = accessor([(0,),((samples-1)/fps,)], 1, True)
            input_index = single
            values = [values[0],values[0]]
        output_index = accessor(values, len(values[0]))
        animation['channels'].append({'sampler':len(animation['samplers']), 'target':{'node':joint,'path':channel}})
        animation['samplers'].append({'input':input_index,'output':output_index,'interpolation':'LINEAR'})
    return write

def hemisphere(rotations):
    result = []
    for q in rotations:
        if result and sum(a*b for a,b in zip(result[-1],q)) < 0:
            q = tuple(-v for v in q)
        result.append(q)
    return result

# Runtime's additive node accepts absolute target poses with a declared reference.
reference = new_clip('RigReference', 2, 30)
for j in mapping:
    if destination[j]['name'] != 'root':
        reference(j, 'rotation', [destination[j].get('rotation',identity)]*2)

assert len(mapping) >= 64, len(mapping)

# Preserve the converted sample's own basis for inherited ACL channels.
extraction_index = {entry['path']:entry for line in (SNAPSHOT/'archivos-extraidos.jsonl').open(encoding='utf-8')
                    if (entry := json.loads(line))}
source_assets = SNAPSHOT/'animaciones-acl'/'FortniteGame'/'Content'/'Animation'/'Game'/'MainPlayer'
locomotion = {'idle':'NoWep_Stand_Idle_Loop', **{d:f'M_Jog_NoWep_{d}_Core' for d in ('N','NE','E','SE','S','SW','W','NW')}}
no_weapon = ('JumpUp_NoWep_CMM_Additive','JumpFall_NoWep_CMM_Additive','JumpApex_NoWep__Loop_CMM_Additive',
             'JumpLand_NoWep_CMM_Additive','JumpLandMoving_NoWep_CMM_Additive','JumpLand_NoWep_CMM_Additive_Core')
equipped_jump = ('M_JumpUp_ARDS_Additive','M_JumpApex_ARDS_Loop_Additive','M_JumpFall_ARDS_Additive')
source_names = (*locomotion.values(), *no_weapon, *equipped_jump, 'Blueprint_Equip', 'Pose_Blueprint_Place_CMF',
                'Pose_Blueprint_Edit_CMF', 'Melee_WideGrip_Equip_CMM', 'Pose_Melee_TwoHanded_CMF')
pickaxe_clips = ('Melee_WideGrip_Equip_CMM','Pose_Melee_TwoHanded_CMF')
sources = {}
clips = {}
proofs = {}
ranges = {}

def audited_asset(archive_path):
    asset = to_dict(SNAPSHOT/'archivos'/archive_path)
    entry = extraction_index[archive_path]
    assert asset['sha256'] == entry['sha256'] and asset['bytes'] == entry['bytes'], archive_path
    return asset

def source_world(transforms):
    out = []
    for bone, transform in zip(source_bones, transforms):
        q = ue_quat(transform[:4])
        parent = bone['ParentIndex']
        out.append(mul(out[parent],q) if parent >= 0 else q)
    return out

for name in source_names:
    path, = source_assets.rglob(f'{name}.tracks.json')
    data = read(path)
    package = audited_asset(data['source'])
    raw = Path(package['path']).read_bytes()
    reference_name, = [n for n in skeleton['retargetSources'] if n.encode() in raw]
    retarget = [tuple(t) for t in skeleton['retargetSources'][reference_name]['transforms']]
    bind = retarget + source_bind[len(retarget):]
    bone, = [b for b in data['acl'] if b['kind'] == 'bones' and b.get('skeletonIndices') and b['decoded']]
    assert bone['tracks'] == len(bone['skeletonIndices']) == len(bone['values'])
    assert len(set(bone['skeletonIndices'])) == bone['tracks']
    assert all(len(track) == bone['samples'] for track in bone['values'])
    additive = name in (*no_weapon,*equipped_jump,'Blueprint_Equip')
    assert additive != bone['defaultUsesBindPose']
    tracks = dict(zip(bone['skeletonIndices'],bone['values']))
    sources[name] = (bone, bind, tracks)
    proofs[name] = {'archivePath':data['source'], 'extractedPackage':package, 'decodedTracks':to_dict(path),
                    'aclOffset':bone['offset'], 'aclBytes':bone['bytes'], 'aclVersion':bone['aclVersion'],
                    'sourceTracks':bone['tracks'],'sourceSamples':bone['samples'], 'sampleRateHz':bone['rate'],
                    'wrapOptimized':bone['wrapOptimized'],'retargetSource':reference_name,'additive':additive}

def samples(label, frame, absolute):
    _, bind, tracks = sources[label]
    for i, transform in enumerate(bind):
        default = transform if absolute else (*identity,0,0,0,0,0,0)
        track = tracks.get(i)
        yield tuple(default[j] if x is None else x for j,x in enumerate(track[frame])) if track else default

def composed_pose(delta, base):
    # Local-space UE additive rotation is premultiplied against the reference.
    return [(*unit(mul(d[:4],b[:4])),*add(d[4:7],b[4:7]),*b[7:10]) for d,b in zip(delta,base)]

def retarget_segments(bind, reference_world):
    directions = {}
    for side in ('l','r'):
        for bone,tip in (('clavicle','upperarm'),('upperarm','lowerarm'),('lowerarm','hand'),
                         ('thigh','calf'),('calf','foot'),('foot','ball')):
            j = by_name[f'{bone}_{side}']
            child = by_name[f'{tip}_{side}']
            assert target_parents[child] == j and source_bones[mapping[child]]['ParentIndex'] == mapping[j]
            source_aim = rotate(reference_world[mapping[j]],cm_to_gltf(bind[mapping[child]][4:7]))
            target_aim = rotate(target_world[j],destination[child]['translation'])
            directions[j] = align_aim(target_aim,source_aim)
    return directions

def source_joint_positions(transforms, angles):
    out = []
    for joint, local in zip(source_bones,transforms):
        parent = joint['ParentIndex']
        position = cm_to_gltf(local[4:7])
        out.append(add(out[parent],rotate(angles[parent],position)) if parent >= 0 else position)
    return out

def target_joint_positions(angles):
    out = {}
    for j in ordered:
        parent = target_parents.get(j)
        position = destination[j].get('translation',FALLBACK)
        out[j] = add(out[parent],rotate(angles[parent],position)) if parent is not None else position
    return out

source_toes = [source_index[f'ball_{side}'] for side in ('l','r')]
target_toes = [by_name[f'ball_{side}'] for side in ('l','r')]
target_pelvis = by_name['pelvis']
target_bind_positions = target_joint_positions(target_world)
target_contact_height = min(target_bind_positions[j][1] for j in target_toes)
idle = locomotion['idle']

def source_contact_height(frame_pose, angles):
    centers = source_joint_positions(frame_pose,angles)
    return min(centers[j][1] for j in source_toes)

def source_idle_height(frame):
    frame_pose = list(samples(idle,frame,True))
    return source_contact_height(frame_pose,source_world(frame_pose))

source_contact_reference = min(source_idle_height(frame) for frame in range(sources[idle][0]['samples']))

def convert(source, label, base=None, maximum=None):
    bone,bind,_ = sources[source]
    additive_output = base is None and proofs[source]['additive']
    frame_ids = list(range(min(bone['samples'],maximum or bone['samples'])))
    if len(frame_ids) == 1 or bone['wrapOptimized'] and maximum is None:
        frame_ids.append(0)
    descriptor = {'file':'character.glb','animation':label}
    if additive_output:
        descriptor['reference'] = {'clip':'RigReference','time':0}
    clips[label] = descriptor
    base_pose = list(samples(base,0,True)) if base else None
    if base:
        bind = sources[base][1]
    reference_world = source_world(bind)
    aimed = retarget_segments(bind,reference_world) if not additive_output else {}
    rotations = {j:[] for j in mapping if destination[j]['name'].lower() != 'root'}
    prop_positions, prop_rotations, hip_positions = [], [], []
    wants_grip = source in pickaxe_clips
    ground_clip = label in locomotion.values()
    write = new_clip(label,len(frame_ids),bone['rate'])
    wrist_distances = []
    for frame in frame_ids:
        frame_pose = list(samples(source,frame,not proofs[source]['additive']))
        if base_pose is not None:
            frame_pose = composed_pose(frame_pose,base_pose)
        posed_source = source_world(frame_pose) if not additive_output else []
        posed_target = {}
        for j in ordered:
            local = destination[j].get('rotation',identity)
            parent = target_parents.get(j)
            target_parent = posed_target.get(parent,identity)
            if j in rotations:
                s = mapping[j]
                if additive_output:
                    source_parent = source_bones[s]['ParentIndex']
                    parent_change = mul(inverse(target_world[parent]),reference_world[source_parent])
                    delta = ue_quat(frame_pose[s][:4])
                    local = mul(mul(mul(parent_change,delta),inverse(parent_change)),local)
                else:
                    delta = mul(posed_source[s],inverse(reference_world[s]))
                    oriented_bind = mul(aimed.get(j,identity),target_world[j])
                    local = mul(inverse(target_parent),mul(delta,oriented_bind))
                rotations[j].append(unit(local))
            posed_target[j] = mul(target_parent,local)
        if ground_clip:
            target_centers = target_joint_positions(posed_target)
            frame_floor = min(target_centers[j][1] for j in target_toes)
            source_lift = source_contact_height(frame_pose,posed_source) - source_contact_reference
            correction = target_contact_height + source_lift - frame_floor
            parent_angle = posed_target[target_parents[target_pelvis]]
            local_delta = rotate(inverse(parent_angle),(0,correction,0))
            hip_positions.append(add(destination[target_pelvis]['translation'],local_delta))
        if wants_grip:
            source_centers = source_joint_positions(frame_pose,posed_source)
            reconstruct_grip(posed_target,rotations,source_centers)
            hand_source = source_index['hand_r']
            weapon_source = source_index['weapon_r']
            inverse_hand = inverse(posed_target[right_hand])
            prop_positions.append(rotate(inverse_hand,sub(source_centers[weapon_source],source_centers[hand_source])))
            prop_rotations.append(unit(mul(inverse_hand,posed_source[weapon_source])))
            wrist_distances.append(round(math.dist(source_centers[source_index['hand_l']],source_centers[hand_source]),6))
    for j, values in rotations.items():
        write(j,'rotation',hemisphere(values))
    if ground_clip:
        write(target_pelvis,'translation',hip_positions)
    if wants_grip:
        write(socket,'translation',prop_positions)
        write(socket,'rotation',hemisphere(prop_rotations))
    ranges[label] = {'source':source,'frames':len(frame_ids),'durationSeconds':(len(frame_ids)-1)/bone['rate']}
    if base:
        ranges[label]['composedOnFirstFrameOf'] = base
    if additive_output:
        ranges[label]['exportedAs'] = 'Local delta compounded on target bind for the PlayCanvas additive layer'
    if wrist_distances:
        ranges[label]['sourceWristSeparationMetres'] = wrist_distances

clips['RigReference'] = {'file':'character.glb','animation':'RigReference'}
for name in source_names:
    if name not in equipped_jump:
        convert(name,name,base='Pose_Blueprint_Place_CMF' if name=='Blueprint_Equip' else None)
air_phases = ('Up','Apex','Fall')
for group, sequences in (('NoWep', (no_weapon[0],no_weapon[2],no_weapon[1])), ('Equipped', equipped_jump)):
    for phase, name in zip(air_phases,sequences):
        convert(name,f'POV_{group}_Jump{phase}_UE54',base=locomotion['idle'],maximum=3 if phase=='Apex' else None)
assert len(clips) == len(model['animations']) == 27

model['buffers'] = [{'byteLength':len(binary)}]
packed = json.dumps(model,separators=(',',':')).encode()
packed += b' '*((-len(packed))%4)
glb = (struct.pack('<4sII',b'glTF',2,28+len(packed)+len(binary)) +
       struct.pack('<I4s',len(packed),b'JSON') + packed +
       struct.pack('<I4s',len(binary),b'BIN\x00') + binary)
(staging/'character.glb').write_bytes(glb)

prior = staging/'previous-character.json'
if not prior.exists():
    prior.write_bytes((REPO/'public/animations/character.json').read_bytes())
manifest = read(prior)
manifest['clips'] = clips
manifest['locomotion'] = locomotion
lower = manifest['layers'][0]
lower['states'] = {'base':{}}
for suffix, group in (('neutral','NoWep'),('equipped','Equipped')):
    for phase, speed in zip(air_phases,(2,1,2.15)):
        lower['states'][f'{phase.lower()}-{suffix}'] = {'clip':f'POV_{group}_Jump{phase}_UE54','speed':speed}
lower['transitions'] = lower['transitions'][:2]
for suffix in ('neutral','equipped'):
    equipped = {'equipment':'none'} if suffix == 'neutral' else {}
    lower['transitions'].extend((
        {'from':'base','to':f'up-{suffix}','seconds':.052,'easing':'smoothstep','when':{'air':'rising',**equipped}},
        {'from':f'up-{suffix}','to':f'apex-{suffix}','seconds':.034,'easing':'smoothstep','when':{'air':'falling'}},
        {'from':'base','to':f'fall-{suffix}','seconds':.075,'easing':'smoothstep','when':{'air':'falling',**equipped}},
        {'from':f'apex-{suffix}','to':f'fall-{suffix}','seconds':.062,'easing':'smoothstep','when':{'air':'falling'},'afterClip':True},
    ))
equipment_states = manifest['layers'][-1]['states']
equipment_states['draw-blueprint'].pop('speed',None)
equipment_states['hold-blueprint']['clip'] = 'Pose_Blueprint_Place_CMF'
equipment_states['edit']['clip'] = 'Pose_Blueprint_Edit_CMF'
manifest['pickaxe']['hideSeconds'] = 0.033333335
write_project_json(staging/'character.json','public/animations/character.json',manifest)

skeleton_asset = audited_asset(skeleton['source'])
assert skeleton_asset['sha256'] == skeleton['sha256']
evidence = {
    'appliesTo':'Player POV preview using clips recovered from the local cooked Unreal Engine 5.4.4 CL 35576357 build. The Fortnite content release is unknown.',
    'sourceSkeleton':{'package':skeleton_asset,'decoded':to_dict(skeleton_path)},
    'targetRig':to_dict(target_path),
    'selectedDerivatives':proofs,
    'retarget':{'mappedJoints':len(mapping), 'axisConversion':'UE positions (X,Z,Y)/100; rotations (-X,-Z,-Y,W)',
                'absolutePoses':'Matching parent hierarchy; reference-relative world rotations with anatomical segment alignment, then converted back to target local space. ACL null channels inherit the named source pose.',
                'rootMotion':'No root motion. Ground locomotion transfers the source lowest toe height above its idle contact reference onto the target foot height through the visual pelvis only. Collision and jump displacement remain the controller responsibility.',
                'pickaxeGrip':'Cooked source wrist positions relative to the shoulder midpoint and authored weapon_r relative to hand_r. The existing two-bone transfer preserves target arm lengths.',
                'pickaxeVisibility':'The local Melee_Equip montage has FortHideWeapon from 0 to 0.033333335 s.',
                'blueprintEquip':'Local composition of the cooked rotation deltas onto Pose_Blueprint_Place_CMF, consistent with the deltas approaching identity at the final frame. The cooked Blueprint_Equip sequence does not serialize a reference animation import.',
                'jump':'Player POV lower-body layers compose the recovered jumps onto the recovered neutral idle frame, selecting NoWep when hands are empty and ARDS additions while equipped, as identified in the cooked AnimAssets. Each apex uses three frames so the viewer can transition to fall during its existing short airborne phase.',
                'loopSampling':'Restores sample zero at the omitted loop endpoint for wrap-optimized clips. Duplicates a sole sample at one tick for static poses.'},
    'sourceGraphPackages': {
        name:audited_asset(next(path for path in extraction_index if path.endswith(f'/{name}.uasset') and path.startswith('FortniteGame/Content/')))
        for name in ('FortPlayerDefault_AnimAsset','Melee_AnimAsset','PaperBlueprint_AnimAsset','Player_Jump_AnimBP','Melee_Equip')
    },
    'animationRanges':ranges,
    'locomotionFootMarkers':to_dict(SNAPSHOT/'marcadores-de-pisada.json'),
    'localConversionScript':to_dict(Path(__file__)),
    'runtimeOutputs':[{**to_dict(staging/name),'path':f'public/animations/{name}'} for name in ('character.json','character.glb')],
}
write_project_json(staging/'pov-animation-ue54-evidence.json','src/app/animations/reference/pov-animation-ue54-evidence.json',evidence)
print(f'Converted {len(sources)} cooked source sequences to {len(clips)} PlayCanvas tracks ({len(mapping)} mapped joints, {len(glb)} bytes).')
