//! Full-frame input for the first Wan window.
use std::path::Path;
use anyhow::{Context, Result};
use image::RgbImage;
use kawarimi_media::Ffmpeg;
use crate::render::Clip;

pub fn first_frame(ffmpeg: &Ffmpeg, video: &Path, width: u32, height: u32) -> Result<RgbImage> {
    let rgb = ffmpeg.frames(video, width, height, None)?.next().context("the video has no frames")??;
    RgbImage::from_raw(width, height, rgb).context("a short frame")
}

/// Decode before queueing so retries never depend on the user's original file.
pub fn custom_frame(path: &Path, clip: &Clip) -> Result<image::RgbImage> {
    use image::{ImageFormat, ImageReader};
    let reader = ImageReader::open(path)?.with_guessed_format()?;
    anyhow::ensure!(matches!(reader.format(), Some(ImageFormat::Png | ImageFormat::Jpeg | ImageFormat::WebP)), "Choose PNG, JPEG or WebP");
    let mut decoder = reader.into_decoder()?;
    let orientation = image::ImageDecoder::orientation(&mut decoder)?;
    let mut frame = image::DynamicImage::from_decoder(decoder)?;
    frame.apply_orientation(orientation);
    let (w, h) = (frame.width(), frame.height());
    anyhow::ensure!(w >= 16 && h >= 16 && clip.width > 0 && clip.height > 0, "Invalid frame dimensions");
    let ratio = (w as f64 * clip.height as f64) / (h as f64 * clip.width as f64);
    anyhow::ensure!((ratio - 1.0).abs() <= 0.02, "Image {w}×{h} must match the clip aspect ratio ({}×{}, ±2%)", clip.width, clip.height);
    Ok(frame.into_rgb8())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn full_frame_formats_and_aspect_ratio() {
        let tmp = tempfile::tempdir().unwrap();
        let clip = Clip { width: 1920, height: 1080, frames: 40 };
        for ext in ["jpg", "png", "webp"] {
            let path = tmp.path().join(format!("test.{ext}"));
            RgbImage::new(160, 90).save(&path).unwrap();
            assert_eq!(custom_frame(&path, &clip).unwrap().dimensions(), (160, 90));
            RgbImage::new(90, 160).save(&path).unwrap();
            assert!(custom_frame(&path, &clip).is_err());
            std::fs::write(&path, b"invalid").unwrap();
            assert!(custom_frame(&path, &clip).is_err());
        }
    }
}
