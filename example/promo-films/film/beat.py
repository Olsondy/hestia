# Pure-stdlib beat grid fit: low-band onset envelope -> tempo/phase search around a BPM hint. usage: beat.py file bpm_hint [start_s] [len_s]
import sys, subprocess, array, math
f, hint = sys.argv[1], float(sys.argv[2]); start = float(sys.argv[3]) if len(sys.argv) > 3 else 0; length = float(sys.argv[4]) if len(sys.argv) > 4 else 45
sr = 4000
raw = subprocess.run(['ffmpeg', '-v', 'error', '-ss', str(start), '-t', str(length), '-i', f, '-af', 'lowpass=f=160', '-ac', '1', '-ar', str(sr), '-f', 's16le', '-'], capture_output=True).stdout
a = array.array('h'); a.frombytes(raw)
hop = 20  # 5 ms
env = [math.sqrt(sum(x * x for x in a[i:i + hop]) / hop) for i in range(0, len(a) - hop, hop)]
on = [max(0.0, env[i] - env[i - 2]) for i in range(2, len(env))]
fps_env = sr / hop
best = (0, 0, 0)
bpm = hint - 3
while bpm <= hint + 3:
    period = 60 / bpm * fps_env
    for ph in range(0, int(period)):
        s, t = 0.0, float(ph)
        while t < len(on) - 1:
            i = int(t); s += max(on[i - 1] if i else 0, on[i], on[i + 1]); t += period
        if s > best[0]: best = (s, bpm, ph)
    bpm += 0.02
_, bpm, ph = best
period = 60 / bpm
first = start + (ph + 2) / fps_env
# coverage: share of grid beats with a clear onset within ±25 ms
thr = sorted(on)[int(len(on) * 0.9)]
hits = n = 0; t = ph
while t < len(on) - 6:
    i = int(t); n += 1; hits += max(on[max(0, i - 5):i + 6]) > thr; t += period * fps_env
# loudness profile per 2 s to find where the full groove starts
prof = [round(sum(env[i:i + int(2 * fps_env)]) / (2 * fps_env)) for i in range(0, len(env), int(2 * fps_env))]
print(f'bpm={bpm:.2f} beat={period * 30:.3f}f first_beat={first:.3f}s coverage={hits}/{n}'); print('energy/2s:', prof)
