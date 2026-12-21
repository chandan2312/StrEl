#!/usr/bin/env python3
"""Studio-quality 100% Pure Water & Underwater Foley SFX Pack Generator
for PuffPom Aqua Reef (v5.1).

Generates 15 authentic water/ocean MP3s (11 tactile Water SFX + 4 seamless Ocean Ambient loops):
- Minnaert resonant water-bubble physics (f(t) upward chirp)
- Hydrodynamic splash bursts (multi-band filtered white/pink noise + droplet scatter)
- Muffled underwater low-pass plunge & swirling current sweeps
- Crisp underwater acoustic sonar ping + bioluminescent harmonic shimmer
- Rolling stereo shoreline waves, rain-on-ocean, underwater current, and tidepool bubbles
"""
import os
import subprocess
import tempfile
import wave
from pathlib import Path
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


def pan_stereo(mono, pan=0.0):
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


def apply_aqua_reverb(stereo, wet=0.28, decay=0.44):
    delays_l = [0.019, 0.037, 0.059, 0.089, 0.127]
    delays_r = [0.023, 0.043, 0.067, 0.097, 0.139]
    pad = int(SR * 0.38)
    out = np.zeros((stereo.shape[0] + pad, 2), dtype=np.float64)
    out[: stereo.shape[0]] = stereo
    wet_sig = np.zeros_like(out)
    for idx, (dl, dr) in enumerate(zip(delays_l, delays_r)):
        g = (decay ** (idx + 1)) * 0.62
        sl, sr_s = int(dl * SR), int(dr * SR)
        wet_sig[sl : sl + stereo.shape[0], 0] += stereo[:, 0] * g
        wet_sig[sr_s : sr_s + stereo.shape[0], 1] += stereo[:, 1] * g
    wet_sig[:, 0] = butter_filter(wet_sig[:, 0], high=3400, order=2)
    wet_sig[:, 1] = butter_filter(wet_sig[:, 1], high=3400, order=2)
    return out * (1.0 - wet * 0.3) + wet_sig * wet


def minnaert_bubble(f0=380.0, f1=980.0, dur=0.095, amp=1.0):
    """Physical Minnaert water-bubble chirp (rising pitch as bubble detaches)."""
    n = int(dur * SR)
    t = np.arange(n) / SR
    # Exponential frequency sweep upward
    phase = 2 * np.pi * (f0 * t + (f1 - f0) * (t ** 2) / (2.0 * dur))
    env = np.sin(np.pi * (t / dur) ** 0.65) * np.exp(-t * (14.0 / max(0.05, dur * 10)))
    sig = np.sin(phase) * env
    att = min(n, int(0.003 * SR))
    sig[:att] *= np.linspace(0, 1, att)
    return (sig / (np.max(np.abs(sig)) + 1e-9)) * amp


def water_splash_burst(dur=0.65, brightness=1.0, seed=1):
    """Realistic hydrodynamic water splash burst + spray droplets."""
    rng = np.random.default_rng(seed)
    n = int(dur * SR)
    t = np.arange(n) / SR
    noise = rng.normal(0, 1, n)
    # Initial plunge thump (low-mid water displacement)
    thump = butter_filter(noise, low=75, high=420, order=2) * np.exp(-t * 9.5) * 1.15
    # Crisp splashing spray (mid-high foam fizz)
    spray = butter_filter(rng.normal(0, 1, n), low=650, high=min(6200, 4200 * brightness), order=2) * (1 - np.exp(-t * 45)) * np.exp(-t * 4.4) * 0.9
    mono = thump + spray
    # Scatter tiny post-splash droplet plinks
    for i in range(6):
        pos = int(rng.uniform(0.06, min(dur - 0.08, 0.42)) * SR)
        b = minnaert_bubble(rng.uniform(420, 920), rng.uniform(950, 1900), dur=0.055, amp=0.22)
        end = min(n, pos + len(b))
        mono[pos:end] += b[: end - pos]
    return mono / (np.max(np.abs(mono)) + 1e-9)


def water_drop_tone(freq, dur=0.42):
    """Glassy aquatic water-marimba note with crisp droplet transient."""
    t = np.arange(int(dur * SR)) / SR
    sig = (
        1.0 * np.sin(2 * np.pi * freq * t) * np.exp(-t * 7.2)
        + 0.24 * np.sin(2 * np.pi * freq * 2.0 * t) * np.exp(-t * 14.0)
        + 0.12 * np.sin(2 * np.pi * freq * 3.01 * t) * np.exp(-t * 22.0)
    )
    bloop = minnaert_bubble(freq * 0.65, freq * 1.05, dur=0.045, amp=0.45)
    sig[: len(bloop)] += bloop
    att = int(0.003 * SR)
    sig[:att] *= np.linspace(0, 1, att)
    return sig / (np.max(np.abs(sig)) + 1e-9)


def make_seamless_loop(stereo, crossfade_sec=1.0):
    cf = int(crossfade_sec * SR)
    n = stereo.shape[0] - cf
    out = stereo[:n].copy()
    fade_out = np.linspace(1.0, 0.0, cf)[:, None]
    fade_in = np.linspace(0.0, 1.0, cf)[:, None]
    out[:cf] = out[:cf] * fade_in + stereo[n:] * fade_out
    return out


def save_mp3(stereo, out_path, bitrate="112k", target_peak=0.88):
    peak = np.max(np.abs(stereo))
    if peak > 1e-6:
        stereo = stereo * (target_peak / peak)
    pcm = np.clip(stereo * 32767.0, -32768, 32767).astype(np.int16)
    with tempfile.NamedTemporaryFile(suffix=".wav", delete=False) as tmp:
        wav_path = tmp.name
    try:
        with wave.open(wav_path, "wb") as wf:
            wf.setnchannels(2)
            wf.setsampwidth(2)
            wf.setframerate(SR)
            wf.writeframes(pcm.tobytes())
        subprocess.run(
            ["ffmpeg", "-y", "-loglevel", "error", "-i", wav_path, "-b:a", bitrate, "-ar", "44100", str(out_path)],
            check=True,
        )
    finally:
        if os.path.exists(wav_path):
            os.remove(wav_path)


# === 15 Pure Waterworld SFX & Ambience Generators ===

def gen_01_pearl_drop_chime():
    canvas = np.zeros((int(0.85 * SR), 2))
    mix_into(canvas, pan_stereo(minnaert_bubble(440, 1180, 0.085, 0.85), -0.2), 0.0)
    mix_into(canvas, pan_stereo(water_drop_tone(783.99, 0.42), -0.15), 0.04, 0.75)
    mix_into(canvas, pan_stereo(water_drop_tone(1046.5, 0.48), 0.2), 0.13, 0.85)
    mix_into(canvas, pan_stereo(minnaert_bubble(680, 1520, 0.07, 0.55), 0.35), 0.19)
    return apply_aqua_reverb(canvas, wet=0.30)


def gen_02_tide_fanfare():
    canvas = np.zeros((int(1.65 * SR), 2))
    mix_into(canvas, pan_stereo(water_splash_burst(0.55, 0.9, seed=2), 0.0), 0.0, 0.35)
    notes = [523.25, 659.25, 783.99, 1046.5, 1318.5]
    for i, f in enumerate(notes):
        mix_into(canvas, pan_stereo(water_drop_tone(f, 0.65), -0.4 + i * 0.2), 0.05 + i * 0.11, 0.72)
        mix_into(canvas, pan_stereo(minnaert_bubble(f * 0.7, f * 1.25, 0.07, 0.4), -0.3 + i * 0.15), 0.04 + i * 0.11)
    return apply_aqua_reverb(canvas, wet=0.38)


def gen_03_splash_boop():
    canvas = np.zeros((int(0.58 * SR), 2))
    mix_into(canvas, pan_stereo(water_splash_burst(0.45, 1.15, seed=3), 0.0), 0.0, 0.88)
    mix_into(canvas, pan_stereo(minnaert_bubble(240, 740, 0.11, 0.9), 0.1), 0.02)
    mix_into(canvas, pan_stereo(minnaert_bubble(520, 1280, 0.07, 0.55), -0.25), 0.14)
    return apply_aqua_reverb(canvas, wet=0.18)


def gen_04_water_drop_pat():
    canvas = np.zeros((int(0.75 * SR), 2))
    mix_into(canvas, pan_stereo(minnaert_bubble(390, 960, 0.09, 0.85), -0.2), 0.02)
    mix_into(canvas, pan_stereo(water_drop_tone(659.25, 0.35), -0.1), 0.04, 0.55)
    mix_into(canvas, pan_stereo(minnaert_bubble(520, 1240, 0.085, 0.9), 0.2), 0.17)
    mix_into(canvas, pan_stereo(water_drop_tone(880.0, 0.42), 0.15), 0.19, 0.6)
    return apply_aqua_reverb(canvas, wet=0.28)


def gen_05_coral_bubble_hug():
    canvas = np.zeros((int(1.25 * SR), 2))
    for i, f in enumerate([440.0, 554.37, 659.25, 880.0]):
        mix_into(canvas, pan_stereo(water_drop_tone(f, 0.72), -0.35 + i * 0.24), 0.03 + i * 0.08, 0.65)
    rng = np.random.default_rng(5)
    for i in range(8):
        pos = 0.08 + i * 0.09
        mix_into(canvas, pan_stereo(minnaert_bubble(rng.uniform(320, 680), rng.uniform(850, 1650), 0.08, 0.45), rng.uniform(-0.6, 0.6)), pos)
    return apply_aqua_reverb(canvas, wet=0.35)


def gen_06_big_bubble_pop():
    canvas = np.zeros((int(0.55 * SR), 2))
    # Big rising glossy bubble chirp + crisp wet pop transient
    mix_into(canvas, pan_stereo(minnaert_bubble(220, 1480, 0.14, 1.0), 0.0), 0.02)
    mix_into(canvas, pan_stereo(minnaert_bubble(680, 2100, 0.045, 0.85), 0.15), 0.145)
    mix_into(canvas, pan_stereo(water_splash_burst(0.22, 1.2, seed=6), 0.0), 0.15, 0.38)
    return apply_aqua_reverb(canvas, wet=0.20)


def gen_07_tsunami_splash_crash():
    """Massive crashing ocean wave / tsunami splash + deep water roar + foam spray."""
    rng = np.random.default_rng(7)
    dur = 1.95
    n = int(dur * SR)
    t = np.arange(n) / SR
    # Rolling deep ocean wave swell
    deep = butter_filter(rng.normal(0, 1, n), low=45, high=360, order=2)
    swell_env = np.sin(np.pi * np.clip(t / 1.75, 0, 1)) ** 1.3
    # Explosive foamy crest crash at t = 0.28s
    foam = butter_filter(rng.normal(0, 1, n), low=480, high=4600, order=2)
    crash_env = np.where(t < 0.22, (t / 0.22) * 0.3, np.exp(-(t - 0.22) * 2.1))
    stereo = np.stack([
        deep * swell_env * 0.85 + foam * crash_env * 0.78,
        np.roll(deep, 600) * swell_env * 0.85 + np.roll(foam, 340) * crash_env * 0.78,
    ], axis=-1)
    # Trailing bubbles after crash
    for i in range(10):
        pos = rng.uniform(0.35, 1.45)
        mix_into(stereo, pan_stereo(minnaert_bubble(rng.uniform(280, 620), rng.uniform(750, 1500), 0.08, 0.32), rng.uniform(-0.7, 0.7)), pos)
    return apply_aqua_reverb(stereo, wet=0.32)


def gen_08_whirlpool_swirl_whoosh():
    """Swirling underwater current whoosh + spiraling stereo bubbles."""
    rng = np.random.default_rng(8)
    dur = 1.65
    n = int(dur * SR)
    t = np.arange(n) / SR
    noise = butter_filter(rng.normal(0, 1, n), low=110, high=1650, order=2)
    env = np.sin(np.pi * (t / dur)) ** 1.1
    pan_l = 0.5 + 0.5 * np.cos(2 * np.pi * 2.2 * t)
    pan_r = 0.5 - 0.5 * np.cos(2 * np.pi * 2.2 * t)
    stereo = np.stack([noise * env * (0.4 + 0.6 * pan_l), noise * env * (0.4 + 0.6 * pan_r)], axis=-1)
    for i in range(12):
        pos = 0.08 + i * 0.11
        f0 = 260 + i * 48
        mix_into(stereo, pan_stereo(minnaert_bubble(f0, f0 * 2.1, 0.08, 0.45), np.sin(i * 0.9) * 0.75), pos)
    return apply_aqua_reverb(stereo, wet=0.36)


def gen_09_dolphin_sonar_zap():
    """Crisp underwater submarine/dolphin acoustic sonar ping + harmonic shimmer."""
    dur = 1.25
    n = int(dur * SR)
    t = np.arange(n) / SR
    # Pure resonant sonar ping at 1320 Hz + subtle second echo
    ping1 = np.sin(2 * np.pi * 1320 * t) * np.exp(-t * 4.8) * (1 - np.exp(-t * 180))
    ping2 = np.sin(2 * np.pi * 1980 * t) * np.exp(-t * 8.5) * 0.25
    canvas = np.zeros((n, 2))
    mix_into(canvas, pan_stereo(ping1 + ping2, -0.12), 0.02, 0.85)
    mix_into(canvas, pan_stereo((ping1 + ping2) * 0.42, 0.28), 0.32, 0.55)
    mix_into(canvas, pan_stereo(minnaert_bubble(580, 1420, 0.07, 0.45), 0.0), 0.01)
    return apply_aqua_reverb(canvas, wet=0.42, decay=0.52)


def gen_10_deep_dive_plunge():
    """Rapid underwater plunge downward + muffled sub-bass thud + rising bubble trail."""
    rng = np.random.default_rng(10)
    dur = 1.15
    n = int(dur * SR)
    t = np.arange(n) / SR
    # Downward pitch dive sweep (muffled underwater)
    f_sweep = 480 * np.exp(-t * 4.2) + 65
    phase = 2 * np.pi * np.cumsum(f_sweep) / SR
    sub = np.sin(phase) * np.exp(-t * 3.8) * 0.75
    whoosh = butter_filter(rng.normal(0, 1, n), low=80, high=950, order=2) * np.exp(-t * 3.2) * 0.65
    canvas = pan_stereo(sub + whoosh, 0.0)
    mix_into(canvas, pan_stereo(water_splash_burst(0.45, 0.75, seed=10), 0.0), 0.0, 0.7)
    for i in range(7):
        pos = 0.28 + i * 0.09
        mix_into(canvas, pan_stereo(minnaert_bubble(rng.uniform(280, 560), rng.uniform(760, 1380), 0.08, 0.42), rng.uniform(-0.5, 0.5)), pos)
    return apply_aqua_reverb(canvas, wet=0.28)


def gen_11_reef_bubbles_dance():
    """Upbeat bubbly underwater water-marimba + bubble pop dance riff."""
    canvas = np.zeros((int(1.35 * SR), 2))
    melody = [(0.0, 523.25), (0.14, 659.25), (0.28, 783.99), (0.42, 659.25), (0.56, 1046.5), (0.74, 880.0), (0.90, 1046.5)]
    for idx, (pos, f) in enumerate(melody):
        mix_into(canvas, pan_stereo(water_drop_tone(f, 0.34), -0.35 + (idx % 3) * 0.35), pos, 0.78)
        mix_into(canvas, pan_stereo(minnaert_bubble(f * 0.6, f * 1.18, 0.065, 0.5), 0.3 - (idx % 3) * 0.3), pos + 0.03)
    return apply_aqua_reverb(canvas, wet=0.28)


def gen_12_ambient_ocean_waves(dur=10.5, seed=12):
    """Seamless stereo rolling shoreline ocean waves & gentle surf foam."""
    rng = np.random.default_rng(seed)
    n = int(dur * SR)
    t = np.arange(n) / SR
    surf_l = butter_filter(rng.normal(0, 1, n), low=55, high=640, order=2)
    surf_r = butter_filter(rng.normal(0, 1, n), low=60, high=690, order=2)
    lfo_l = 0.32 + 0.50 * (0.5 + 0.5 * np.sin(2 * np.pi * t / (dur - 1.2) * 2.0)) ** 1.6
    lfo_r = 0.32 + 0.50 * (0.5 + 0.5 * np.sin(2 * np.pi * t / (dur - 1.2) * 2.0 + 0.5)) ** 1.6
    foam = butter_filter(rng.normal(0, 1, n), low=850, high=3200, order=2) * 0.14 * (lfo_l ** 2)
    stereo = np.stack([surf_l * lfo_l + foam, surf_r * lfo_r + foam * 0.9], axis=-1)
    return make_seamless_loop(stereo, crossfade_sec=1.2)


def gen_13_ambient_rain_on_ocean(dur=10.5, seed=13):
    """Seamless stereo rain pattering onto open ocean surface with soft splashes."""
    rng = np.random.default_rng(seed)
    n = int(dur * SR)
    bed_l = butter_filter(rng.normal(0, 1, n), low=260, high=4200, order=2) * 0.34
    bed_r = butter_filter(rng.normal(0, 1, n), low=280, high=4400, order=2) * 0.34
    stereo = np.stack([bed_l, bed_r], axis=-1)
    for _ in range(38):
        pos = rng.uniform(0.1, dur - 1.3)
        mix_into(stereo, pan_stereo(minnaert_bubble(rng.uniform(460, 1100), rng.uniform(1100, 2200), 0.045, 0.16), rng.uniform(-0.85, 0.85)), pos)
    return make_seamless_loop(stereo, crossfade_sec=1.2)


def gen_14_ambient_underwater_current(dur=10.5, seed=14):
    """Deep muffled underwater current + sparse distant sea-glass chimes."""
    rng = np.random.default_rng(seed)
    n = int(dur * SR)
    base_l = butter_filter(rng.normal(0, 1, n), low=50, high=340, order=2) * 0.35
    base_r = butter_filter(rng.normal(0, 1, n), low=55, high=360, order=2) * 0.35
    stereo = np.stack([base_l, base_r], axis=-1)
    notes = [523.25, 659.25, 783.99, 880.0, 1046.5]
    for i, pos in enumerate([0.8, 2.5, 4.4, 6.3, 8.1]):
        mix_into(stereo, pan_stereo(water_drop_tone(notes[i], 0.85) * 0.16, rng.uniform(-0.6, 0.6)), pos)
    stereo = apply_aqua_reverb(stereo[:n], wet=0.4, decay=0.5)[:n]
    return make_seamless_loop(stereo, crossfade_sec=1.2)


def gen_15_ambient_tidepool_bubbles(dur=10.5, seed=15):
    """Calm nocturnal underwater tidepool with periodic rising Minnaert bubbles."""
    rng = np.random.default_rng(seed)
    n = int(dur * SR)
    low = butter_filter(rng.normal(0, 1, n), low=65, high=320, order=2) * 0.26
    stereo = np.stack([low, np.roll(low, int(0.09 * SR))], axis=-1)
    for _ in range(18):
        pos = rng.uniform(0.25, dur - 1.3)
        mix_into(stereo, pan_stereo(minnaert_bubble(rng.uniform(280, 660), rng.uniform(760, 1580), rng.uniform(0.06, 0.11), 0.32), rng.uniform(-0.75, 0.75)), pos)
    return make_seamless_loop(stereo, crossfade_sec=1.2)


def main():
    out_dir = Path("05_Sound_Effects")
    out_dir.mkdir(parents=True, exist_ok=True)
    # Remove any old forest/witch-named MP3s
    for old in out_dir.glob("*.mp3"):
        old.unlink()

    jobs = [
        ("01_Aqua_Pearl_Drop_Chime.mp3", gen_01_pearl_drop_chime),
        ("02_Aqua_Tide_Fanfare.mp3", gen_02_tide_fanfare),
        ("03_Aqua_Splash_Boop.mp3", gen_03_splash_boop),
        ("04_Aqua_Water_Drop_Pat.mp3", gen_04_water_drop_pat),
        ("05_Aqua_Coral_Bubble_Hug.mp3", gen_05_coral_bubble_hug),
        ("06_Aqua_Big_Bubble_Pop.mp3", gen_06_big_bubble_pop),
        ("07_Aqua_Tsunami_Splash_Crash.mp3", gen_07_tsunami_splash_crash),
        ("08_Aqua_Whirlpool_Swirl_Whoosh.mp3", gen_08_whirlpool_swirl_whoosh),
        ("09_Aqua_Dolphin_Sonar_Zap.mp3", gen_09_dolphin_sonar_zap),
        ("10_Aqua_Deep_Dive_Plunge.mp3", gen_10_deep_dive_plunge),
        ("11_Aqua_Reef_Bubbles_Dance.mp3", gen_11_reef_bubbles_dance),
        ("12_Ambient_Ocean_Waves_Loop.mp3", gen_12_ambient_ocean_waves),
        ("13_Ambient_Rain_On_Ocean_Loop.mp3", gen_13_ambient_rain_on_ocean),
        ("14_Ambient_Underwater_Current_Loop.mp3", gen_14_ambient_underwater_current),
        ("15_Ambient_Night_Tidepool_Bubbles_Loop.mp3", gen_15_ambient_tidepool_bubbles),
    ]
    for fname, fn in jobs:
        audio = fn()
        save_mp3(audio, out_dir / fname, bitrate="112k", target_peak=0.88)
        kb = (out_dir / fname).stat().st_size / 1024
        print(f"[WATER MP3] {fname:44s} {kb:6.1f} KB")
    print("[OK] All 15 pure Waterworld SFX & Ocean Ambience MP3s generated!")


if __name__ == "__main__":
    main()
