"""Prepare inpainted real-photo bronze projections and calligraphy stone textures (.npz)
from Wikimedia Commons Gwanghwamun reference photos for Blender 5.0 offline splat baking.
"""
from pathlib import Path
import numpy as np
from PIL import Image, ImageDraw, ImageFont
from scipy.ndimage import distance_transform_edt, gaussian_filter

SCRATCH_ROOT = Path(r'C:\Users\PC\.gemini\antigravity\brain\a5a376d1-2ff8-409f-91a1-22400ccad6d5\scratch')
SCRATCH_REF = SCRATCH_ROOT / 'ref_photos'
SEJONG_PHOTO = SCRATCH_REF / 'sejong_real_5_198781711.jpg'
FONT_HAN_PATH = Path(r'C:\Windows\Fonts\HANBatangB.ttf')
OUT_NPZ = SCRATCH_ROOT / 'statue_ref_textures.npz'


def load_inpainted_sejong_photo():
    """Load 4K King Sejong photo and Retinex-equalize coarse glare/shadows into uniform PBR bronze albedo."""
    im = Image.open(SEJONG_PHOTO).convert('RGB')
    arr = np.asarray(im, dtype=np.float32) / 255.0
    h, w, _ = arr.shape
    yy, xx = np.mgrid[0:h, 0:w]
    xn = xx / max(1.0, w - 1.0)
    yn = yy / max(1.0, h - 1.0)
    in_box = (xn >= 0.328) & (xn <= 0.684) & (yn >= 0.296) & (yn <= 0.974)
    bronze_mask = in_box & ((arr[..., 0] - arr[..., 2]) > 0.045) & (arr[..., 0] > 0.16)
    _, idx = distance_transform_edt(~bronze_mask, return_indices=True)
    inpainted = arr[idx[0], idx[1]]
    # Extract ONLY high-frequency micro-relief luminance detail (dragon chest medallion, jade belt,
    # facial sculpting) while completely discarding broad fold shadows and blue-sky chroma so
    # antique bronze stays uniformly rich honey-gold with zero pink/lemon clipping!
    lum = inpainted[..., 0] * 0.30 + inpainted[..., 1] * 0.59 + inpainted[..., 2] * 0.11
    smooth_lum = np.maximum(0.24, gaussian_filter(lum, sigma=5.5))
    detail = np.clip(lum / smooth_lum, 0.90, 1.10)
    base_bronze = np.array([0.74, 0.55, 0.28], dtype=np.float32)
    albedo = base_bronze * detail[..., None]
    return np.clip(albedo, 0.22, 0.88).astype(np.float32)


def make_yi_calligraphy_tex():
    w, h = 256, 896
    rng = np.random.default_rng(7)
    base = np.full((h, w, 3), [176, 173, 167], dtype=np.float32)
    base += rng.normal(0.0, 6.0, (h, w, 3))
    for sy in range(80, h, 145):
        base[sy:sy + 5] *= 0.72
    im = Image.fromarray(np.clip(base, 0, 255).astype(np.uint8), 'RGB')
    mask_im = Image.new('L', (w, h), 0)
    f = ImageFont.truetype(str(FONT_HAN_PATH), 92)
    dr = ImageDraw.Draw(mask_im)
    glyphs = '忠武公李舜臣將軍像'
    for idx, ch in enumerate(glyphs):
        cy = 22 + idx * 93
        dr.text((w // 2 - 46, cy), ch, font=f, fill=255, stroke_width=2, stroke_fill=255)
    m = np.asarray(mask_im, dtype=np.float32)[..., None] / 255.0
    rgb = np.asarray(im, dtype=np.float32)
    gold = np.array([154.0, 114.0, 46.0], dtype=np.float32)
    out = rgb * (1.0 - m * 0.96) + gold * (m * 0.96)
    return (out / 255.0).astype(np.float32), (m[..., 0] > 0.35)


def make_sejong_sign_tex():
    w, h = 1024, 384
    rng = np.random.default_rng(9)
    base = np.full((h, w, 3), [204, 202, 196], dtype=np.float32)
    base += rng.normal(0.0, 6.0, (h, w, 3))
    for sy in (95, 190, 285):
        base[sy:sy + 4] *= 0.78
    for sx in range(128, w, 128):
        base[:, sx:sx + 3] *= 0.84
    base[244:h, 250:774] = base[244:h, 250:774] * 0.24 + np.array([28.0, 27.0, 25.0])
    im = Image.fromarray(np.clip(base, 0, 255).astype(np.uint8), 'RGB')
    mask_im = Image.new('L', (w, h), 0)
    f = ImageFont.truetype(str(FONT_HAN_PATH), 124)
    dr = ImageDraw.Draw(mask_im)
    text = '세 종 대 왕'
    bbox = dr.textbbox((0, 0), text, font=f)
    tw = bbox[2] - bbox[0]
    dr.text(((w - tw) // 2, 48), text, font=f, fill=255, stroke_width=1, stroke_fill=255)
    m = np.asarray(mask_im, dtype=np.float32)[..., None] / 255.0
    rgb = np.asarray(im, dtype=np.float32)
    charcoal = np.array([28.0, 27.0, 25.0], dtype=np.float32)
    out = rgb * (1.0 - m * 0.94) + charcoal * (m * 0.94)
    return (out / 255.0).astype(np.float32), (m[..., 0] > 0.35)


def main():
    sejong_photo = load_inpainted_sejong_photo()
    yi_c_tex, yi_c_mask = make_yi_calligraphy_tex()
    sj_s_tex, sj_s_mask = make_sejong_sign_tex()
    np.savez_compressed(
        OUT_NPZ,
        sejong_photo=sejong_photo,
        yi_c_tex=yi_c_tex,
        yi_c_mask=yi_c_mask,
        sj_s_tex=sj_s_tex,
        sj_s_mask=sj_s_mask,
    )
    print(f'Saved textures to {OUT_NPZ}: photo={sejong_photo.shape}')


if __name__ == '__main__':
    main()
