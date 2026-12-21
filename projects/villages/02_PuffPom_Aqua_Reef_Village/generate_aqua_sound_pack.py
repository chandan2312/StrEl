#!/usr/bin/env python3
"""Studio-quality physical-modeling & Foley sound effect generator for StreamElements Village Widgets.

Generates 15 real acoustic/Foley MP3 sound files (11 SFX + 4 seamless ambient loops) using:
- Karplus-Strong plucked string synthesis (authentic harp / kalimba / celesta)
- Modal hollow woodblock resonance (tactile cartoon bonk & marimba)
- Minnaert water-bubble chirp physics (authentic bubble pop)
- Multi-layered stereo Foley crackles, rain droplets, wind breezes, cricket stridulations
- Stereo Schroeder/convolution-style cozy room reverb
- Clean ffmpeg MP3 encoding (lightweight, OBS-ready)
"""

import os
import subprocess
import tempfile
import wave
import numpy as np
from scipy.signal import butter, sosfilt

SR = 44100


def butter_filter(sig, low=None, high=None, order=3):
    nyq = SR * 0.5
    if low and high:
        sos = butter(order, [max(20, low) / nyq, min(nyq - 100, high) / nyq], btype="band", output="sos")
    elif low:
        sos = butter(order, max(20, low) / nyq, btype="high", output="sos")
    elif high:
        sos = butter(order, min(nyq - 100, high) / nyq, btype="low", output="sos")
    else:
        return sig
    return sosfilt(sos, sig)


def apply_reverb(stereo, wet=0.28, decay=0.45):
    """Lush stereo early-reflections + warm lowpassed reverb tail."""
    delays_l = [0.017, 0.031, 0.047, 0.073, 0.109, 0.151]
    delays_r = [0.021, 0.037, 0.053, 0.079, 0.117, 0.163]
    pad = int(SR * 0.45)
    out = np.zeros((stereo.shape[0] + pad, 2), dtype=np.float64)
    out[: stereo.shape[0]] = stereo
    wet_sig = np.zeros_like(out)
    for idx, (dl, dr) in enumerate(zip(delays_l, delays_r)):
        g = (decay ** (idx + 1)) * 0.65
        sl = int(dl * SR)
        sr_s = int(dr * SR)
        wet_sig[sl : sl + stereo.shape[0], 0] += stereo[:, 0] * g
        wet_sig[sr_s : sr_s + stereo.shape[0], 1] += stereo[:, 1] * g
    wet_sig[:, 0] = butter_filter(wet_sig[:, 0], high=4200, order=2)
    wet_sig[:, 1] = butter_filter(wet_sig[:, 1], high=4200, order=2)
    return out * (1.0 - wet * 0.35) + wet_sig * wet


def pan_stereo(mono, pan=0.0):
    """Constant-power stereo pan (-1 left .. +1 right)."""
    angle = (pan + 1.0) * 0.25 * np.pi
    return np.stack([mono * np.cos(angle), mono * np.sin(angle)], axis=-1)


def mix_into(canvas, clip, start_sec, gain=1.0):
    s = int(start_sec * SR)
    if s < 0:
        clip = clip[-s:]
        s = 0
    end = min(canvas.shape[0], s + clip.shape[0])
    if end > s:
        canvas[s:end] += clip[: end - s] * gain


def pluck_string(freq, dur=0.9, brightness=0.55, seed=0):
    """Karplus-Strong physical-modeling acoustic harp/kalimba pluck."""
    rng = np.random.default_rng(seed)
    n_samples = int(dur * SR)
    period = max(2, int(round(SR / freq)))
    # Warm noise excitation shaped by soft lowpass
    buf = rng.uniform(-1.0, 1.0, period)
    buf = butter_filter(buf, high=min(9000, freq * (3.5 + brightness * 5.0)), order=2)
    out = np.zeros(n_samples, dtype=np.float64)
    damping = 0.992 + 0.0065 * brightness
    for i in range(n_samples):
        idx = i % period
        nxt = (idx + 1) % period
        val = buf[idx]
        out[i] = val
        buf[idx] = damping * 0.5 * (val + buf[nxt])
    # Soft wooden pluck attack & natural decay
    env = np.ones(n_samples)
    att = min(n_samples, int(0.004 * SR))
    env[:att] = np.linspace(0, 1, att)
    rel = min(n_samples, int(0.12 * SR))
    env[-rel:] = np.linspace(1, 0, rel)
    out = butter_filter(out * env, low=90, high=8500, order=2)
    return out / (np.max(np.abs(out)) + 1e-9)


def kalimba_tine(freq, dur=0.55, seed=0):
    """Warm wooden kalimba/marimba tone: fundamental + metallic tine transient + woody thump."""
    t = np.arange(int(dur * SR)) / SR
    rng = np.random.default_rng(seed)
    # Tine harmonics (fundamental + 2.9x + 5.8x overtones typical of kalimba/marimba)
    sig = (
        1.0 * np.sin(2 * np.pi * freq * t) * np.exp(-t * 6.5)
        + 0.28 * np.sin(2 * np.pi * freq * 2.92 * t) * np.exp(-t * 18.0)
        + 0.10 * np.sin(2 * np.pi * freq * 5.8 * t) * np.exp(-t * 32.0)
    )
    # Soft thumb/mallet strike click
    click_len = int(0.012 * SR)
    click = rng.normal(0, 1, click_len) * np.exp(-np.arange(click_len) / (0.0025 * SR))
    click = butter_filter(click, low=900, high=3600, order=2)
    sig[:click_len] += click * 0.32
    att = int(0.003 * SR)
    sig[:att] *= np.linspace(0, 1, att)
    return sig / (np.max(np.abs(sig)) + 1e-9)


def save_mp3(stereo, out_path, bitrate="112k", target_peak=0.88):
    peak = np.max(np.abs(stereo))
    if peak > 1e-6:
        stereo = stereo * (target_peak / peak)
    stereo = np.clip(stereo, -1.0, 1.0)
    pcm = (stereo * 32767.0).astype(np.int16)
    with tempfile.NamedTemporaryFile(suffix=".wav", delete=False) as tf:
        wav_path = tf.name
    try:
        with wave.open(wav_path, "wb") as wf:
            wf.setnchannels(2)
            wf.setsampwidth(2)
            wf.setframerate(SR)
            wf.writeframes(pcm.tobytes())
        subprocess.run(
            ["ffmpeg", "-y", "-loglevel", "error", "-i", wav_path, "-b:a", bitrate, "-ar", "44100", out_path],
            check=True,
        )
    finally:
        if os.path.exists(wav_path):
            os.remove(wav_path)


def make_seamless_loop(stereo, crossfade_sec=0.6):
    """Crossfade the tail back into the head so looping is 100% seamless with zero clicks."""
    cf = int(crossfade_sec * SR)
    n = stereo.shape[0] - cf
    out = stereo[:n].copy()
    fade_out = np.linspace(1.0, 0.0, cf)[:, None]
    fade_in = np.linspace(0.0, 1.0, cf)[:, None]
    out[:cf] = out[:cf] * fade_in + stereo[n:] * fade_out
    return out


# === 11 Custom Studio SFX ===

def gen_01_harvest():
    c = np.zeros((int(0.85 * SR), 2))
    mix_into(c, pan_stereo(kalimba_tine(659.25, 0.45, 1), -0.15), 0.0, 0.8)
    mix_into(c, pan_stereo(kalimba_tine(987.77, 0.55, 2), 0.18), 0.075, 0.95)
    mix_into(c, pan_stereo(pluck_string(1318.51, 0.55, 0.7, 3), 0.05), 0.14, 0.45)
    return apply_reverb(c, wet=0.25, decay=0.4)


def gen_02_levelup():
    c = np.zeros((int(1.85 * SR), 2))
    notes = [(523.25, -0.3), (659.25, -0.15), (783.99, 0.0), (987.77, 0.15), (1046.5, 0.25), (1318.51, 0.0)]
    for i, (freq, pan) in enumerate(notes):
        t0 = i * 0.085
        mix_into(c, pan_stereo(pluck_string(freq, 1.15, 0.75, 10 + i), pan), t0, 0.75)
        mix_into(c, pan_stereo(kalimba_tine(freq * 2.0 if i >= 4 else freq, 0.65, 20 + i), -pan * 0.5), t0, 0.45)
    # Warm bass root support
    mix_into(c, pan_stereo(pluck_string(261.63, 1.3, 0.45, 30), 0.0), 0.0, 0.55)
    return apply_reverb(c, wet=0.36, decay=0.52)


def gen_03_bonk():
    """Tactile hollow wooden coconut/woodblock BONK!"""
    dur = 0.42
    t = np.arange(int(dur * SR)) / SR
    rng = np.random.default_rng(33)
    # Pitch-dropping hollow wood cavity modes
    f1 = 410.0 * np.exp(-t * 9.5) + 155.0
    ph1 = 2 * np.pi * np.cumsum(f1) / SR
    f2 = 960.0 * np.exp(-t * 14.0) + 390.0
    ph2 = 2 * np.pi * np.cumsum(f2) / SR
    body = (
        1.0 * np.sin(ph1) * np.exp(-t * 14.0)
        + 0.45 * np.sin(ph2) * np.exp(-t * 24.0)
        + 0.22 * np.sin(2 * np.pi * 1580 * t) * np.exp(-t * 48.0)
    )
    # Crisp mallet woody knock transient
    knock = rng.normal(0, 1, int(0.018 * SR)) * np.exp(-np.arange(int(0.018 * SR)) / (0.003 * SR))
    knock = butter_filter(knock, low=800, high=3400, order=2)
    body[: len(knock)] += knock * 0.85
    # Cute tiny cartoon spring rebound
    t2 = np.maximum(0, t - 0.09)
    rebound = np.sin(2 * np.pi * (240 + 90 * np.sin(2 * np.pi * 14 * t2)) * t2) * np.exp(-t2 * 18.0) * (t >= 0.09)
    sig = body + rebound * 0.22
    return apply_reverb(pan_stereo(sig, 0.0), wet=0.16, decay=0.3)


def gen_04_pet():
    """Warm cozy double kalimba chime + gentle soft purr flutter."""
    c = np.zeros((int(0.95 * SR), 2))
    mix_into(c, pan_stereo(kalimba_tine(587.33, 0.45, 41), -0.18), 0.0, 0.72)
    mix_into(c, pan_stereo(kalimba_tine(880.0, 0.55, 42), 0.18), 0.13, 0.82)
    # Soft warm purr flutter (bandpass filtered low flutter noise)
    t = np.arange(int(0.62 * SR)) / SR
    rng = np.random.default_rng(43)
    purr = butter_filter(rng.normal(0, 1, len(t)), low=95, high=290, order=3)
    purr *= (0.55 + 0.45 * np.sin(2 * np.pi * 24.0 * t)) * np.sin(np.pi * t / 0.62)
    mix_into(c, pan_stereo(purr / (np.max(np.abs(purr)) + 1e-9), 0.0), 0.08, 0.26)
    return apply_reverb(c, wet=0.28, decay=0.42)


def gen_05_hug():
    """Lush strummed acoustic harp Cmaj9 warm chord."""
    c = np.zeros((int(1.6 * SR), 2))
    chord = [(261.63, -0.35), (392.0, -0.18), (493.88, 0.0), (587.33, 0.16), (659.25, 0.3), (783.99, 0.1)]
    for i, (freq, pan) in enumerate(chord):
        mix_into(c, pan_stereo(pluck_string(freq, 1.35, 0.55, 50 + i), pan), i * 0.045, 0.65)
    return apply_reverb(c, wet=0.38, decay=0.5)


def gen_06_bubble():
    """Authentic Minnaert water-bubble chirp + crisp wet pop!"""
    dur = 0.55
    t = np.arange(int(dur * SR)) / SR
    rng = np.random.default_rng(61)
    # Rising bubble wobble
    f_bub = 240.0 * np.exp(t * 6.8)
    f_bub = np.minimum(f_bub, 1550.0)
    ph = 2 * np.pi * np.cumsum(f_bub) / SR
    env1 = np.exp(-((t - 0.14) ** 2) / (2 * 0.055 ** 2))
    bloop = np.sin(ph) * env1
    # Crisp wet pop at t=0.26s
    t_pop = np.arange(int(0.05 * SR)) / SR
    pop_chirp = np.sin(2 * np.pi * (950 + 1800 * t_pop) * t_pop) * np.exp(-t_pop * 95.0)
    pop_snap = butter_filter(rng.normal(0, 1, len(t_pop)), low=1600, high=6500, order=2) * np.exp(-t_pop * 140.0)
    c = np.zeros((int(dur * SR), 2))
    mix_into(c, pan_stereo(bloop, -0.1), 0.0, 0.85)
    mix_into(c, pan_stereo(pop_chirp + pop_snap * 0.6, 0.12), 0.25, 1.0)
    return apply_reverb(c, wet=0.2, decay=0.3)


def gen_07_fireworks():
    """Mortar whoosh -> deep punchy firework boom -> wide stereo crackle & shimmer."""
    c = np.zeros((int(2.1 * SR), 2))
    rng = np.random.default_rng(71)
    # 1. Rising whistle/whoosh
    t_w = np.arange(int(0.28 * SR)) / SR
    whoosh = butter_filter(rng.normal(0, 1, len(t_w)), low=600, high=2800, order=2) * np.sin(np.pi * t_w / 0.28)
    mix_into(c, pan_stereo(whoosh / (np.max(np.abs(whoosh)) + 1e-9), -0.15), 0.0, 0.35)
    # 2. Deep punchy sub-boom + air burst at 0.24s & 0.62s
    for b_idx, (t_b, pan_b, g_b) in enumerate([(0.24, -0.2, 1.0), (0.62, 0.25, 0.82)]):
        t_bm = np.arange(int(0.55 * SR)) / SR
        sub = np.sin(2 * np.pi * (88 * np.exp(-t_bm * 7.5) + 38) * t_bm) * np.exp(-t_bm * 6.5)
        blast = butter_filter(rng.normal(0, 1, len(t_bm)), low=120, high=1600, order=2) * np.exp(-t_bm * 9.0)
        boom = sub * 0.9 + (blast / (np.max(np.abs(blast)) + 1e-9)) * 0.75
        mix_into(c, pan_stereo(boom, pan_b), t_b, g_b)
        # 18 stereo sparkler crackle pops after each boom
        for k in range(18):
            dt = t_b + 0.08 + rng.uniform(0.0, 0.85)
            clen = int(0.028 * SR)
            cr = butter_filter(rng.normal(0, 1, clen), low=2200, high=9500, order=2) * np.exp(-np.arange(clen) / (0.004 * SR))
            cr /= np.max(np.abs(cr)) + 1e-9
            mix_into(c, pan_stereo(cr, rng.uniform(-0.85, 0.85)), dt, rng.uniform(0.18, 0.42))
    return apply_reverb(c, wet=0.32, decay=0.48)


def gen_08_magic():
    """Airy wand/broom whoosh + sparkling cascading celesta/harp glissando."""
    c = np.zeros((int(1.65 * SR), 2))
    rng = np.random.default_rng(81)
    # Soft magical wind swell
    t_w = np.arange(int(0.9 * SR)) / SR
    wind = butter_filter(rng.normal(0, 1, len(t_w)), low=450, high=2400, order=2) * (np.sin(np.pi * t_w / 0.9) ** 1.6)
    mix_into(c, pan_stereo(wind / (np.max(np.abs(wind)) + 1e-9), 0.0), 0.0, 0.32)
    # Cascading fairy harp notes (Lydian sparkle scale)
    scale = [523.25, 659.25, 739.99, 783.99, 987.77, 1174.66, 1318.51, 1567.98]
    for i, freq in enumerate(scale):
        pan = -0.55 + (i / (len(scale) - 1)) * 1.1
        mix_into(c, pan_stereo(pluck_string(freq, 0.9, 0.85, 82 + i), pan), 0.05 + i * 0.062, 0.55)
    return apply_reverb(c, wet=0.42, decay=0.55)


def gen_09_glitch():
    """Authentic modern cyber/tape-stutter digital glitch (granular slices + FM scatter + static zip)."""
    dur = 0.95
    c = np.zeros((int(dur * SR), 2))
    rng = np.random.default_rng(91)
    # Base metallic FM texture that gets micro-sliced & stuttered
    t = np.arange(int(dur * SR)) / SR
    fm = np.sin(2 * np.pi * 240 * t + 5.5 * np.sin(2 * np.pi * 73 * t))
    noise = rng.normal(0, 1, len(t))
    # Build 14 rapid glitch bursts with stereo panning & sample-hold bit-crush
    pos = 0.0
    for i in range(14):
        blen = int(rng.uniform(0.018, 0.068) * SR)
        if pos + blen / SR > dur - 0.04:
            break
        kind = i % 3
        if kind == 0:
            # Crisp bandpass static tear
            seg = butter_filter(rng.normal(0, 1, blen), low=rng.uniform(1400, 3500), high=rng.uniform(6000, 11000), order=2)
        elif kind == 1:
            # Downsampled/bit-crushed tape stutter
            step = int(rng.integers(14, 48))
            raw = fm[:blen] * 0.7 + noise[:blen] * 0.3
            seg = np.repeat(raw[::step], step)[:blen]
            seg = butter_filter(seg, low=300, high=7200, order=2)
        else:
            # Fast pitch-zip scratch
            ts = np.arange(blen) / SR
            f_zip = np.linspace(rng.uniform(1800, 3800), rng.uniform(180, 520), blen)
            seg = np.sin(2 * np.pi * np.cumsum(f_zip) / SR) * 0.65 + butter_filter(rng.normal(0, 1, blen), low=2000, high=8000, order=2) * 0.35
        seg /= np.max(np.abs(seg)) + 1e-9
        # Sharp gate envelope (authentic digital cut)
        seg *= np.hanning(blen) ** 0.25
        mix_into(c, pan_stereo(seg, rng.uniform(-0.75, 0.75)), pos, rng.uniform(0.55, 0.95))
        pos += blen / SR + rng.uniform(0.008, 0.032)
    return apply_reverb(c, wet=0.14, decay=0.25)


def gen_10_faint():
    """Playful breathy slide-whistle drop + soft cushioned thud + dizzy chime."""
    c = np.zeros((int(1.25 * SR), 2))
    rng = np.random.default_rng(101)
    # Breathy slide whistle descending 820 -> 210 Hz
    t_s = np.arange(int(0.52 * SR)) / SR
    f_s = 820.0 * np.exp(-t_s * 2.6) + 120.0
    ph = 2 * np.pi * np.cumsum(f_s) / SR
    breath = butter_filter(rng.normal(0, 1, len(t_s)), low=1000, high=3800, order=2) * 0.14
    whistle = (np.sin(ph) * 0.8 + 0.15 * np.sin(2 * ph) + breath) * np.sin(np.pi * t_s / 0.52)
    mix_into(c, pan_stereo(whistle, -0.1), 0.0, 0.72)
    # Soft pillow thud at 0.50s
    t_th = np.arange(int(0.24 * SR)) / SR
    thud = np.sin(2 * np.pi * (125 * np.exp(-t_th * 16.0) + 42) * t_th) * np.exp(-t_th * 14.0)
    thud += butter_filter(rng.normal(0, 1, len(t_th)), high=360, order=2) * np.exp(-t_th * 22.0) * 0.5
    mix_into(c, pan_stereo(thud, 0.05), 0.48, 0.95)
    # Tiny dizzy chime twinkle
    mix_into(c, pan_stereo(kalimba_tine(1174.66, 0.35, 102), -0.25), 0.66, 0.42)
    mix_into(c, pan_stereo(kalimba_tine(987.77, 0.4, 103), 0.25), 0.78, 0.38)
    return apply_reverb(c, wet=0.25, decay=0.38)


def gen_11_dance():
    """Upbeat cozy wooden marimba & shaker groove intro."""
    c = np.zeros((int(1.25 * SR), 2))
    rng = np.random.default_rng(111)
    riff = [(523.25, 0.0, -0.2), (659.25, 0.14, 0.15), (783.99, 0.28, -0.1), (659.25, 0.42, 0.2), (1046.5, 0.56, 0.0)]
    for i, (freq, t0, pan) in enumerate(riff):
        mix_into(c, pan_stereo(kalimba_tine(freq, 0.42, 112 + i), pan), t0, 0.85)
    # Crisp soft cabasa/shaker pulses
    for k in range(6):
        slen = int(0.055 * SR)
        sh = butter_filter(rng.normal(0, 1, slen), low=4500, high=11500, order=2) * np.hanning(slen)
        sh /= np.max(np.abs(sh)) + 1e-9
        mix_into(c, pan_stereo(sh, 0.35 if k % 2 == 0 else -0.35), k * 0.14, 0.24)
    return apply_reverb(c, wet=0.26, decay=0.4)


# === 4 Seamless 6-Second Studio Ambient Soundscape Loops ===

def gen_12_ambient_hearth():
    """Warm crackling cottage fireplace (6s seamless loop)."""
    dur = 6.6
    n = int(dur * SR)
    rng = np.random.default_rng(121)
    t = np.arange(n) / SR
    # Warm low flame rumble (modulated brown/lowpass noise)
    rumble_l = butter_filter(rng.normal(0, 1, n), low=35, high=240, order=3)
    rumble_r = butter_filter(rng.normal(0, 1, n), low=35, high=240, order=3)
    flutter = 0.72 + 0.28 * np.sin(2 * np.pi * 0.45 * t) * np.sin(2 * np.pi * 1.15 * t + 0.8)
    bed = np.stack([rumble_l * flutter, rumble_r * flutter], axis=-1)
    bed /= np.max(np.abs(bed)) + 1e-9
    c = bed * 0.48
    # Realistic wooden ember crackles & pops
    for _ in range(55):
        t0 = rng.uniform(0.05, dur - 0.1)
        clen = int(rng.uniform(0.008, 0.026) * SR)
        pop = rng.normal(0, 1, clen) * np.exp(-np.arange(clen) / (rng.uniform(0.0012, 0.0045) * SR))
        pop = butter_filter(pop, low=rng.uniform(1400, 3200), high=rng.uniform(5500, 10500), order=2)
        pop /= np.max(np.abs(pop)) + 1e-9
        mix_into(c, pan_stereo(pop, rng.uniform(-0.7, 0.7)), t0, rng.uniform(0.18, 0.72))
    return make_seamless_loop(c, 0.6)


def gen_13_ambient_rain():
    """Relaxing cottage rain on leaves & roof (6s seamless loop)."""
    dur = 6.6
    n = int(dur * SR)
    rng = np.random.default_rng(131)
    # Steady soft pink-ish stereo rain bed
    bed_l = butter_filter(rng.normal(0, 1, n), low=260, high=3400, order=2)
    bed_r = butter_filter(rng.normal(0, 1, n), low=260, high=3400, order=2)
    bed = np.stack([bed_l, bed_r], axis=-1)
    bed /= np.max(np.abs(bed)) + 1e-9
    c = bed * 0.42
    # 160 subtle raindrop plinks on leaves/puddles
    for _ in range(160):
        t0 = rng.uniform(0.02, dur - 0.08)
        dlen = int(0.028 * SR)
        td = np.arange(dlen) / SR
        f0 = rng.uniform(750, 2900)
        drop = np.sin(2 * np.pi * (f0 + 400 * td) * td) * np.exp(-td * rng.uniform(95, 190))
        drop += butter_filter(rng.normal(0, 1, dlen), low=2400, high=7500, order=2) * np.exp(-td * 220) * 0.35
        drop /= np.max(np.abs(drop)) + 1e-9
        mix_into(c, pan_stereo(drop, rng.uniform(-0.85, 0.85)), t0, rng.uniform(0.06, 0.24))
    return make_seamless_loop(c, 0.6)


def gen_14_ambient_forest():
    """Gentle autumn breeze + soft distant wooden wind-chimes (6s seamless loop)."""
    dur = 6.6
    n = int(dur * SR)
    rng = np.random.default_rng(141)
    t = np.arange(n) / SR
    breeze_l = butter_filter(rng.normal(0, 1, n), low=180, high=880, order=2)
    breeze_r = butter_filter(rng.normal(0, 1, n), low=180, high=880, order=2)
    swell = 0.55 + 0.45 * np.sin(2 * np.pi * (t / 6.0))
    bed = np.stack([breeze_l * swell, breeze_r * (0.55 + 0.45 * np.sin(2 * np.pi * (t / 6.0) + 0.7))], axis=-1)
    bed /= np.max(np.abs(bed)) + 1e-9
    c = bed * 0.32
    # 3 gentle distant pentatonic chimes
    for idx, (t0, freq, pan) in enumerate([(0.9, 659.25, -0.45), (2.7, 783.99, 0.4), (4.4, 987.77, -0.2)]):
        chime = pluck_string(freq, 1.3, 0.6, 142 + idx)
        mix_into(c, pan_stereo(chime, pan), t0, 0.32)
    c = apply_reverb(c, wet=0.35, decay=0.48)[:n]
    return make_seamless_loop(c, 0.6)


def gen_15_ambient_night():
    """Calm starry night air + authentic field cricket stridulations (6s seamless loop)."""
    dur = 6.6
    n = int(dur * SR)
    rng = np.random.default_rng(151)
    air_l = butter_filter(rng.normal(0, 1, n), low=110, high=460, order=2)
    air_r = butter_filter(rng.normal(0, 1, n), low=110, high=460, order=2)
    bed = np.stack([air_l, air_r], axis=-1)
    bed /= np.max(np.abs(bed)) + 1e-9
    c = bed * 0.25
    # Authentic multi-pulse cricket chirps (~4.3 kHz carrier modulated by 42 Hz wing-rub pulses)
    chirp_times = [(0.5, 4280, -0.55), (1.35, 4280, -0.55), (2.4, 4560, 0.5), (3.25, 4560, 0.5), (4.35, 4280, -0.45), (5.2, 4560, 0.45)]
    for t0, freq, pan in chirp_times:
        clen = int(0.24 * SR)
        tc = np.arange(clen) / SR
        pulses = np.maximum(0, np.sin(2 * np.pi * 18.0 * tc)) ** 1.4
        env = np.sin(np.pi * tc / 0.24)
        chirp = (np.sin(2 * np.pi * freq * tc) + 0.25 * np.sin(2 * np.pi * (freq * 2) * tc)) * pulses * env
        mix_into(c, pan_stereo(chirp, pan), t0, 0.22)
    return make_seamless_loop(c, 0.6)


def main():
    out_dir = "autumn_herb_witch_village/05_Sound_Effects"
    os.makedirs(out_dir, exist_ok=True)
    jobs = [
        ("01_Harvest_Kalimba_Chime.mp3", gen_01_harvest, "112k"),
        ("02_LevelUp_Harp_Fanfare.mp3", gen_02_levelup, "112k"),
        ("03_Bonk_Woodblock_Pop.mp3", gen_03_bonk, "112k"),
        ("04_Pet_Warm_Chime.mp3", gen_04_pet, "112k"),
        ("05_Hug_Cozy_Chord.mp3", gen_05_hug, "112k"),
        ("06_Bubble_Pop.mp3", gen_06_bubble, "112k"),
        ("07_Fireworks_Burst.mp3", gen_07_fireworks, "112k"),
        ("08_Magic_Sparkle_Whoosh.mp3", gen_08_magic, "112k"),
        ("09_Glitch_Warp.mp3", gen_09_glitch, "112k"),
        ("10_Faint_Slide_Thud.mp3", gen_10_faint, "112k"),
        ("11_Dance_Marimba_Intro.mp3", gen_11_dance, "112k"),
        ("12_Ambient_Fireplace_Loop.mp3", gen_12_ambient_hearth, "96k"),
        ("13_Ambient_Gentle_Rain_Loop.mp3", gen_13_ambient_rain, "96k"),
        ("14_Ambient_Forest_Chimes_Loop.mp3", gen_14_ambient_forest, "96k"),
        ("15_Ambient_Night_Crickets_Loop.mp3", gen_15_ambient_night, "96k"),
    ]
    total_kb = 0.0
    for fname, fn, br in jobs:
        stereo = fn()
        fpath = os.path.join(out_dir, fname)
        save_mp3(stereo, fpath, bitrate=br)
        kb = os.path.getsize(fpath) / 1024.0
        total_kb += kb
        print(f"Generated {fname} ({kb:.1f} KB)")
    print(f"All {len(jobs)} custom MP3 files ready ({total_kb:.1f} KB total)")


if __name__ == "__main__":
    main()
