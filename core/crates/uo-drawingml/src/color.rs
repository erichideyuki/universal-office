//! Colour modifiers of DrawingML (`lumMod`, `tint`, `shade`, `hueOff`...) on sRGB triples, port
//! of `shared/drawingml/src/color.ts`: `shade` and `tint` on the exact sRGB curve in linear
//! light, `lumMod`/`lumOff`/`lum`, `satMod`/`satOff`/`sat` and `hueMod`/`hueOff`/`hue` in HSL
//! (saturation without a ceiling: the channels are clipped at the end), `comp`, `inv`, `gray`.
//! Every operation is `f64` and keeps the TS expression order; `Math.*` goes through
//! `uo_jsnum::math` (`pow` included, so the bits are V8's).

use uo_jsnum::math::{abs, floor, max, max_n, min, min_n, pow};

/// An sRGB colour, each channel 0..1.
pub type Rgb = [f64; 3];

/// `clamp01` of the TS: `max(0, min(1, v))` (NaN stays NaN, `-0` becomes `+0`).
fn clamp01(v: f64) -> f64 {
    max(0.0, min(1.0, v))
}

/// The sRGB transfer curve to linear light.
pub fn srgb_to_lin(v: f64) -> f64 {
    if v <= 0.04045 { v / 12.92 } else { pow((v + 0.055) / 1.055, 2.4) }
}

/// Linear light to the sRGB transfer curve (the input is clamped to 0..1 first).
pub fn lin_to_srgb(v: f64) -> f64 {
    lin_to_srgb_open(clamp01(v))
}

/// The same curve carried on past both ends.
fn lin_to_srgb_open(v: f64) -> f64 {
    if v <= 0.003_130_8 { v * 12.92 } else { 1.055 * pow(v, 1.0 / 2.4) - 0.055 }
}

/// The colour modifiers `apply_color_mods` knows; any other name has no effect in the TS.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum ColorModKind {
    Gamma,
    InvGamma,
    Comp,
    Inv,
    Gray,
    Shade,
    Tint,
    LumMod,
    LumOff,
    Lum,
    SatMod,
    SatOff,
    Sat,
    HueMod,
    HueOff,
    Hue,
    /// `red`, `green`, `blue` (the channel, 0..2): the linear channel is the value (`slides/draw/color-channels`)
    Channel(u8),
    /// `redMod`, `greenMod`, `blueMod`: the linear channel times the value
    ChannelMod(u8),
    /// `redOff`, `greenOff`, `blueOff`: the value added to the linear channel
    ChannelOff(u8),
}

impl ColorModKind {
    /// [`ColorModKind::from_name`] and the channel modifiers, which 0.9 did not know (measured in PowerPoint; Word, which reads
    /// the names of 0.9, was not asked).
    pub fn office_from_name(name: &str) -> Option<Self> {
        let channel = ["red", "green", "blue"].into_iter().zip(0..).find_map(|(c, i)| Some((name.strip_prefix(c)?, i)));
        if let Some((rest, i)) = channel {
            return match rest {
                "" => Some(ColorModKind::Channel(i)),
                "Mod" => Some(ColorModKind::ChannelMod(i)),
                "Off" => Some(ColorModKind::ChannelOff(i)),
                _ => None,
            };
        }
        ColorModKind::from_name(name)
    }

    /// The modifier of an element name (`lumMod`, `satOff`...); `None` for the names the TS ignores.
    pub fn from_name(name: &str) -> Option<Self> {
        Some(match name {
            "gamma" => ColorModKind::Gamma,
            "invGamma" => ColorModKind::InvGamma,
            "comp" => ColorModKind::Comp,
            "inv" => ColorModKind::Inv,
            "gray" => ColorModKind::Gray,
            "shade" => ColorModKind::Shade,
            "tint" => ColorModKind::Tint,
            "lumMod" => ColorModKind::LumMod,
            "lumOff" => ColorModKind::LumOff,
            "lum" => ColorModKind::Lum,
            "satMod" => ColorModKind::SatMod,
            "satOff" => ColorModKind::SatOff,
            "sat" => ColorModKind::Sat,
            "hueMod" => ColorModKind::HueMod,
            "hueOff" => ColorModKind::HueOff,
            "hue" => ColorModKind::Hue,
            _ => return None,
        })
    }
}

/// An adjustment in HSL (`h` cyclic, `s` without a ceiling: the resulting RGB is clipped to
/// 0..1): the `hsl` function of the TS.
fn hsl(c: Rgb, f: impl FnOnce(f64, f64, f64) -> [f64; 3]) -> Rgb {
    let [rf, gf, bf] = c;
    let mx = max_n(&[rf, gf, bf]);
    let mn = min_n(&[rf, gf, bf]);
    let d = mx - mn;
    let mut h = 0.0;
    let mut s = 0.0;
    let l = (mx + mn) / 2.0;
    if d != 0.0 {
        s = if l > 0.5 { d / (2.0 - mx - mn) } else { d / (mx + mn) };
        if mx == rf {
            h = ((gf - bf) / d) % 6.0;
        } else if mx == gf {
            h = (bf - rf) / d + 2.0;
        } else {
            h = (rf - gf) / d + 4.0;
        }
        h /= 6.0;
        if h < 0.0 {
            h += 1.0;
        }
    }
    let [h2, s2, l2] = f(h, s, l);
    let h2 = ((h2 % 1.0) + 1.0) % 1.0;
    let l2 = clamp01(l2);
    let k = (1.0 - abs(2.0 * l2 - 1.0)) * s2;
    let x = k * (1.0 - abs(((h2 * 6.0) % 2.0) - 1.0));
    let m = l2 - k / 2.0;
    // compared as f64 to 0..4 (NaN falls in the last branch), never cast to an integer
    let seg = floor(h2 * 6.0) % 6.0;
    let [r2, g2, b2] = if seg == 0.0 {
        [k, x, 0.0]
    } else if seg == 1.0 {
        [x, k, 0.0]
    } else if seg == 2.0 {
        [0.0, k, x]
    } else if seg == 3.0 {
        [0.0, x, k]
    } else if seg == 4.0 {
        [x, 0.0, k]
    } else {
        [k, 0.0, x]
    };
    [clamp01(r2 + m), clamp01(g2 + m), clamp01(b2 + m)]
}

/// One channel (0..2) changed in linear light.
fn channel(mut c: Rgb, i: u8, f: impl FnOnce(f64) -> f64) -> Rgb {
    if let Some(v) = c.get_mut(usize::from(i)) {
        *v = lin_to_srgb(f(srgb_to_lin(*v)));
    }
    c
}

/// The colour of `a:scrgbClr`: linear channels, in 1/100000 as written. A channel may be below 0 or above 1: only
/// [`office_color_mods`] says what is left of that.
pub fn sc_rgb_color(r: f64, g: f64, b: f64) -> Rgb {
    [r, g, b].map(|v| if v.is_finite() { lin_to_srgb_open(v / 100_000.0) } else { 0.0 })
}

/// The colour of `a:hslClr`: the hue in 1/60000 of a degree, the saturation and the luminance in 1/100000, as written.
pub fn hsl_color(hue: f64, sat: f64, lum: f64) -> Rgb {
    let v = |v: f64, k: f64| if v.is_finite() { v / k } else { 0.0 };
    let (h, s, l) = (v(hue, 21_600_000.0), max(0.0, v(sat, 100_000.0)), v(lum, 100_000.0));
    hsl([0.0; 3], |_, _, _| [h, s, l])
}

/// The modifiers as PowerPoint and Excel apply them (`slides/draw/color-*` of the conformance corpus): [`apply_color_mods`],
/// where `inv` inverts the linear channels and `gamma`/`invGamma` are conversions of the colour itself (the sRGB curve once
/// more, and undone), not a mode; a saturation may be less than nothing (the colour turns to its opposite), and a grey, which
/// has no hue, gets the one of no colour ([`saturate_grey`]).
///
/// The channels of an `a:scrgbClr` beyond 0..1 count in what is done in linear light: `tint` leaves them beyond, `shade` cuts its
/// result, and a modifier of one channel cuts that one only. Every other modifier begins with the colour cut to 0..1
/// (`slides/draw/color-over`, `color-over2`). The result is within 0..1.
pub fn office_color_mods(c: Rgb, mods: &[(ColorModKind, Option<f64>)]) -> Rgb {
    let c = mods.iter().fold(c, |c, m| {
        let val = m.1.filter(|r| r.is_finite()).map(|r| r / 100_000.0);
        let cut = c.map(clamp01);
        match (m.0, val) {
            (ColorModKind::Shade, Some(val)) => c.map(|v| lin_to_srgb(srgb_to_lin(v) * val)),
            (ColorModKind::Tint, Some(val)) => c.map(|v| lin_to_srgb_open(srgb_to_lin(v) * val + (1.0 - val))),
            (ColorModKind::Channel(_) | ColorModKind::ChannelMod(_) | ColorModKind::ChannelOff(_), _) => {
                apply_color_mods(c, std::slice::from_ref(m))
            }
            (ColorModKind::Gamma, _) => cut.map(lin_to_srgb),
            (ColorModKind::InvGamma, _) => cut.map(srgb_to_lin),
            (ColorModKind::Inv, _) => cut.map(|v| lin_to_srgb(1.0 - srgb_to_lin(v))),
            (ColorModKind::Sat | ColorModKind::SatOff, Some(val)) if max_n(&cut) == min_n(&cut) => saturate_grey(cut, val),
            (ColorModKind::Sat, Some(val)) => hsl(cut, |h, _, l| [h, val, l]),
            (ColorModKind::SatOff, Some(val)) => hsl(cut, |h, s, l| [h, s + val, l]),
            (ColorModKind::Comp | ColorModKind::Gray, _) | (_, Some(_)) => apply_color_mods(cut, std::slice::from_ref(m)),
            (_, None) => c,
        }
    });
    c.map(clamp01)
}

/// A grey with the saturation `s` as PowerPoint makes it: a red whose blue it takes from the hue `0 - 1/3` without bringing
/// that back into the circle, so the blue falls five times as far as the red rises (`slides/draw/color-greys`: E0E0E0 with half
/// of the saturation is EFD092).
fn saturate_grey(c: Rgb, s: f64) -> Rgb {
    let l = c[0];
    let d = (1.0 - abs(2.0 * l - 1.0)) * s / 2.0;
    [clamp01(l + d), clamp01(l - d), clamp01(l - 5.0 * d)]
}

/// The opacity `a:alpha`, `a:alphaMod` and `a:alphaOff` leave, applied in order from 1 (`mods`: the local names and the
/// values in 1/100000); `None` without any of them.
pub fn office_alpha<'a>(mods: impl IntoIterator<Item = (&'a str, f64)>) -> Option<f64> {
    let mut alpha = None;
    for (name, raw) in mods {
        let (now, v) = (alpha.unwrap_or(1.0), raw / 100_000.0);
        let next = match name {
            "alpha" => v,
            "alphaMod" => now * v,
            "alphaOff" => now + v,
            _ => continue,
        };
        if next.is_finite() {
            alpha = Some(clamp01(next));
        }
    }
    alpha
}

/// Applies the modifiers in order; `raw` is the value in 1/100000 as read (`None` = absent). A
/// valued modifier whose `raw` is absent or not finite has no effect; `gamma`, `invGamma`,
/// `comp`, `inv` and `gray` always apply.
pub fn apply_color_mods(c: Rgb, mods: &[(ColorModKind, Option<f64>)]) -> Rgb {
    let mut c = c;
    let mut srgb_mode = false;
    for &(kind, raw) in mods {
        match kind {
            ColorModKind::Gamma => {
                srgb_mode = true;
                continue;
            }
            ColorModKind::InvGamma => {
                srgb_mode = false;
                continue;
            }
            ColorModKind::Comp => {
                c = hsl(c, |h, s, l| [h + 0.5, s, l]);
                continue;
            }
            ColorModKind::Inv => {
                c = [1.0 - c[0], 1.0 - c[1], 1.0 - c[2]];
                continue;
            }
            ColorModKind::Gray => {
                let y = 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
                c = [y, y, y];
                continue;
            }
            _ => {}
        }
        let Some(raw) = raw.filter(|r| r.is_finite()) else { continue };
        let val = raw / 100_000.0;
        c = match kind {
            ColorModKind::Shade => c.map(|v| if srgb_mode { v * val } else { lin_to_srgb(srgb_to_lin(v) * val) }),
            ColorModKind::Tint => {
                c.map(|v| if srgb_mode { v * val + (1.0 - val) } else { lin_to_srgb(srgb_to_lin(v) * val + (1.0 - val)) })
            }
            ColorModKind::LumMod => hsl(c, |h, s, l| [h, s, clamp01(l * val)]),
            ColorModKind::LumOff => hsl(c, |h, s, l| [h, s, clamp01(l + val)]),
            ColorModKind::Lum => hsl(c, |h, s, _| [h, s, clamp01(val)]),
            ColorModKind::SatMod => hsl(c, |h, s, l| [h, max(0.0, s * val), l]),
            ColorModKind::SatOff => hsl(c, |h, s, l| [h, max(0.0, s + val), l]),
            ColorModKind::Sat => hsl(c, |h, _, l| [h, max(0.0, val), l]),
            ColorModKind::HueMod => hsl(c, |h, s, l| [h * val, s, l]),
            ColorModKind::HueOff => hsl(c, |h, s, l| [h + raw / 21_600_000.0, s, l]),
            ColorModKind::Hue => hsl(c, |_, s, l| [raw / 21_600_000.0, s, l]),
            ColorModKind::Channel(i) => channel(c, i, |_| val),
            ColorModKind::ChannelMod(i) => channel(c, i, |v| v * val),
            ColorModKind::ChannelOff(i) => channel(c, i, |v| v + val),
            _ => c,
        };
    }
    c
}

#[cfg(test)]
mod tests {
    use super::*;

    /// Read from PowerPoint's PDF (`slides/draw/color-greys*`).
    #[test]
    fn greys_and_saturations_below_nothing() {
        let rgb = |h: u32| [h >> 16, (h >> 8) & 255, h & 255].map(|v| f64::from(v) / 255.0);
        for (base, kind, val, want) in [
            (0xE0E0E0, ColorModKind::Sat, 50_000.0, 0xEFD092),
            (0xE0E0E0, ColorModKind::Sat, 100_000.0, 0xFFC145),
            (0x808080, ColorModKind::SatOff, 40_000.0, 0xB34D00),
            (0x808080, ColorModKind::SatOff, -20_000.0, 0x6799FF),
            (0x4472C4, ColorModKind::SatOff, -90_000.0, 0xB39155),
        ] {
            let got = office_color_mods(rgb(base), &[(kind, Some(val))]);
            let near = got.iter().zip(rgb(want)).all(|(a, b)| abs(a - b) * 255.0 < 1.01);
            assert!(near, "{base:06X} {kind:?} {val}: {got:?} for {want:06X}");
        }
    }
}
