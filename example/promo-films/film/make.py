#!/usr/bin/env python3
"""Deliverable build for one film: render frames once, scan for dropped frames, re-render the bad ones, then encode two files from the
same frames (with and without music). usage: make.py <Enterprise|Owner> <basename> [--keep] [--audio-only] [--vo]   e.g. make.py Owner hestia-owner
--guitar writes <basename>-guitar (guitar music, no voice) instead. --vo writes the voice-over pair instead: <basename>-vo (voice + music) and <basename>-vo-nobgm (voice + SFX).
--compare (Owner only) writes out/compare/<basename>-<music>-<voice>.mp4 for every music × voice pair, picture kept (--voices=b limits the voices).
--audio-only keeps the picture of the existing out/<basename>.mp4 (stream copy) and only re-renders and re-muxes the sound."""
import array, glob, json, os, re, shutil, subprocess, sys
comp, base = sys.argv[1], sys.argv[2]
CHROME = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
frames = f'out/frames-{comp.lower()}'
W, H = 48, 27

def remotion(*args):
    for attempt in range(3):  # the local render server occasionally fails to answer; a retry is enough
        r = subprocess.run(['npx', 'remotion', *args, f'--browser-executable={CHROME}', '--log=error'], capture_output=True, text=True)
        if r.returncode == 0: return
    sys.exit(r.stdout[-1500:] + r.stderr[-1500:])

def files():
    return sorted(glob.glob(f'{frames}/element-*.jpeg'), key=lambda p: int(re.findall(r'(\d+)\.jpeg$', p)[0]))

def thumbs(paths):
    pattern = re.sub(r'\d+\.jpeg$', lambda m: f'%0{len(m.group(0)) - 5}d.jpeg', paths[0])
    raw = subprocess.run(['ffmpeg', '-v', 'error', '-start_number', '0', '-i', pattern, '-vf', f'scale={W}:{H},format=gray', '-f', 'rawvideo', '-'], capture_output=True).stdout
    n = W * H
    return [array.array('B', raw[i:i + n]) for i in range(0, len(raw) - n + 1, n)]

def diff(a, b): return sum(abs(x - y) for x, y in zip(a, b)) / len(a)

def scan(t):
    """A run of 1–3 frames that differs from both neighbours while the neighbours agree with each other = dropped content."""
    bad = set()
    for k in (1, 2, 3):
        for i in range(1, len(t) - k):
            a, b = t[i - 1], t[i + k]
            edge = diff(a, b)
            inner = min(min(diff(t[j], a), diff(t[j], b)) for j in range(i, i + k))
            if inner > 3.0 and inner > 2.5 * edge + 1.0: bad.update(range(i, i + k))
    return sorted(bad)

VARIANTS = ((('-vo', 'props-vo.json'), ('-vo-nobgm', 'props-vo-nobgm.json')) if '--vo' in sys.argv
            else (('-guitar', 'props-guitar.json'),) if '--guitar' in sys.argv
            else (('', None), ('-nobgm', 'props-nobgm.json')))

def picture_source():
    """Every variant carries the same picture, so any existing one will do."""
    for suffix in ('', '-nobgm', '-vo', '-vo-nobgm', '-guitar'):
        if os.path.exists(f'out/{base}{suffix}.mp4'): return f'out/{base}{suffix}.mp4'
    sys.exit(f'no out/{base}*.mp4 to take the picture from; run a full build first')

def mux_audio_only():
    video = f'out/{base}.video.mp4'
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', picture_source(), '-map', '0:v', '-c', 'copy', video], check=True)
    for name, props in ((base + suffix, props) for suffix, props in VARIANTS):
        wav = f'out/{name}.wav'
        remotion('render', 'src/index.ts', comp, wav, *([f'--props={props}'] if props else []))
        subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', video, '-i', wav, '-map', '0:v', '-map', '1:a', '-c:v', 'copy', '-c:a', 'aac', '-b:a', '256k', '-shortest',
                        '-movflags', '+faststart', f'out/{name}.mp4'], check=True)
        os.remove(wav); print('wrote', f'out/{name}.mp4 (picture kept)')
    os.remove(video)

def compare():
    os.makedirs('out/compare', exist_ok=True)
    video = f'out/{base}.video.mp4'
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', picture_source(), '-map', '0:v', '-c', 'copy', video], check=True)
    for music in ('piano', 'guitar'):
        for voice in next((a.split('=')[1].split(',') for a in sys.argv if a.startswith('--voices=')), ['a', 'b']):
            name = f'out/compare/{base}-{music}-{voice}'
            remotion('render', 'src/index.ts', comp, name + '.wav', '--props=' + json.dumps({'music': music, 'voice': voice}))
            subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', video, '-i', name + '.wav', '-map', '0:v', '-map', '1:a', '-c:v', 'copy', '-c:a', 'aac', '-b:a', '256k',
                            '-shortest', '-movflags', '+faststart', name + '.mp4'], check=True)
            os.remove(name + '.wav'); print('wrote', name + '.mp4')
    os.remove(video)

if '--compare' in sys.argv:
    compare(); sys.exit(0)
if '--audio-only' in sys.argv:
    mux_audio_only(); sys.exit(0)
if '--keep' not in sys.argv:
    shutil.rmtree(frames, ignore_errors=True)
    remotion('render', 'src/index.ts', comp, frames, '--sequence', '--image-format=jpeg', '--jpeg-quality=95', '--concurrency=2')
paths = files(); print('frames', len(paths))
for attempt in range(4):
    bad = scan(thumbs(paths)); print(f'pass {attempt}: bad frames {bad}')
    if not bad: break
    for i in bad:
        remotion('still', 'src/index.ts', comp, paths[i], f'--frame={i}', '--image-format=jpeg', '--jpeg-quality=95')
else:
    sys.exit('bad frames remain after repair')

pattern = re.sub(r'\d+\.jpeg$', lambda m: f'%0{len(m.group(0)) - 5}d.jpeg', paths[0])
for name, props in ((base + suffix, props) for suffix, props in VARIANTS):
    wav = f'out/{name}.wav'
    remotion('render', 'src/index.ts', comp, wav, *([f'--props={props}'] if props else []))
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-framerate', '30', '-start_number', '0', '-i', pattern, '-i', wav, '-c:v', 'libx264', '-crf', '16', '-preset', 'slow',
                    '-pix_fmt', 'yuv420p', '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-c:a', 'aac', '-b:a', '256k', '-shortest', '-movflags', '+faststart', f'out/{name}.mp4'], check=True)
    os.remove(wav); print('wrote', f'out/{name}.mp4')
