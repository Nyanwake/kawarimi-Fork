//! Local character cards. A clip receives its own copy of both visual inputs.
use crate::{job::atomically, wan::reference};
use anyhow::{Context, Result, ensure};
use image::{DynamicImage, ImageDecoder, ImageReader, Rgb, RgbImage, imageops};
use serde::{Deserialize, Serialize};
use std::{
    collections::BTreeMap,
    fs,
    path::{Path, PathBuf},
    time::{SystemTime, UNIX_EPOCH},
};

const SLOTS: [&str; 5] = ["front", "face", "threeQuarter", "side", "back"];

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct Card {
    pub id: String,
    pub name: String,
    pub description: String,
    pub images: BTreeMap<String, PathBuf>,
}

#[derive(Clone, Debug, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub enum Mode {
    Single,
    Face,
    Sheet,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct Applied {
    pub id: String,
    pub name: String,
    pub description: String,
    pub view: String,
    pub mode: Mode,
    pub vision: Option<PathBuf>,
}

impl Applied {
    pub fn prompt(&self, scene: String) -> String {
        if self.description.is_empty() {
            scene
        } else {
            format!("Character appearance: {}\n{}", self.description, scene)
        }
    }
}

fn stamp() -> Result<String> {
    Ok(SystemTime::now()
        .duration_since(UNIX_EPOCH)?
        .as_nanos()
        .to_string())
}

pub fn directory(root: &Path, id: &str) -> Result<PathBuf> {
    ensure!(
        !id.is_empty() && id.bytes().all(|c| c.is_ascii_digit()),
        "Invalid character ID"
    );
    Ok(root.join(id))
}

pub fn read(root: &Path, id: &str) -> Result<Card> {
    let dir = directory(root, id)?;
    let mut card: Card = serde_json::from_slice(&fs::read(dir.join("card.json"))?)?;
    ensure!(card.id == id, "Incorrect character ID");
    for path in card.images.values_mut() {
        ensure!(
            path.file_name().is_some_and(|s| Path::new(s) == path),
            "Invalid local reference"
        );
        *path = dir.join(&*path);
    }
    Ok(card)
}

pub fn list(root: &Path) -> Result<Vec<Card>> {
    fs::create_dir_all(root)?;
    let mut cards = Vec::new();
    for entry in fs::read_dir(root)? {
        let entry = entry?;
        if entry.path().join("card.json").is_file() {
            cards.push(read(root, &entry.file_name().to_string_lossy())?);
        }
    }
    cards.sort_by_cached_key(|c| c.name.to_lowercase());
    Ok(cards)
}

fn normalize(source: &Path) -> Result<RgbImage> {
    let mut decoder = ImageReader::open(source)?
        .with_guessed_format()?
        .into_decoder()?;
    let (w, h) = decoder.dimensions();
    ensure!(
        w.min(h) >= 16 && u64::from(w) * u64::from(h) <= 64_000_000,
        "Use images of at least 16×16 and up to 64 MP"
    );
    let orientation = decoder.orientation()?;
    let mut image = DynamicImage::from_decoder(decoder)?;
    image.apply_orientation(orientation);
    if w.max(h) > 2048 {
        image = image.resize(2048, 2048, imageops::FilterType::Lanczos3);
    }
    let mut base = image::RgbaImage::from_pixel(
        image.width(),
        image.height(),
        image::Rgba([128, 128, 128, 255]),
    );
    imageops::overlay(&mut base, &image.into_rgba8(), 0, 0);
    Ok(DynamicImage::ImageRgba8(base).into_rgb8())
}

pub fn save(root: &Path, mut card: Card) -> Result<Card> {
    card.name = card.name.trim().to_owned();
    card.description = card.description.trim().to_owned();
    ensure!(
        !card.name.is_empty() && card.name.chars().count() <= 80,
        "Enter a name up to 80 characters"
    );
    ensure!(
        card.description.chars().count() <= 600,
        "Keep the appearance under 600 characters"
    );
    ensure!(
        card.images.contains_key("front")
            && card.images.keys().all(|k| SLOTS.contains(&k.as_str())),
        "A front view is required"
    );
    let version = stamp()?;
    let old = if card.id.is_empty() {
        card.id = version.clone();
        None
    } else {
        Some(read(root, &card.id)?)
    };
    let dir = directory(root, &card.id)?;
    fs::create_dir_all(&dir)?;
    let mut written = Vec::new();
    let result = (|| -> Result<()> {
        for (slot, path) in &mut card.images {
            if old.as_ref().and_then(|c| c.images.get(slot)) == Some(&*path) && path.is_file() {
                *path = path.file_name().unwrap().into();
            } else {
                let rgb = normalize(path).with_context(|| format!("Cannot read {slot}"))?;
                *path = format!("{slot}-{version}.png").into();
                let file = dir.join(&*path);
                written.push(file.clone());
                rgb.save(file)?;
            }
        }
        atomically(&dir.join("card.json"), |part| {
            Ok(fs::write(part, serde_json::to_vec_pretty(&card)?)?)
        })
    })();
    if let Err(e) = result {
        for file in written {
            let _ = fs::remove_file(file);
        }
        return Err(e);
    }
    let saved = read(root, &card.id)?;
    if let Some(old) = old {
        for path in old
            .images
            .values()
            .filter(|p| !saved.images.values().any(|v| v == *p))
        {
            if path.extension().is_some_and(|s| s == "png") {
                let _ = fs::remove_file(path);
            }
        }
    }
    Ok(saved)
}

fn sheet(card: &Card) -> Result<RgbImage> {
    let views: Vec<_> = SLOTS.iter().filter_map(|s| card.images.get(*s)).collect();
    ensure!(views.len() >= 2, "Sheet needs at least two references");
    let mut out = RgbImage::from_pixel(1024, 1024, Rgb([128; 3]));
    let cols = if views.len() <= 4 { 2 } else { 3 };
    let rows = views.len().div_ceil(cols);
    let (w, h) = (1024 / cols, 1024 / rows);
    for (i, path) in views.iter().enumerate() {
        let cell = reference(&image::open(path)?, w as u32, h as u32);
        let count = cols.min(views.len() - i / cols * cols);
        let x = (1024 - count * w) / 2 + i % cols * w;
        imageops::replace(&mut out, &cell, x as i64, (i / cols * h) as i64);
    }
    Ok(out)
}

pub fn snapshot(card: Card, dir: &Path, view: String, mode: Mode) -> Result<(PathBuf, Applied)> {
    ensure!(view != "face", "Choose a full body view");
    let body = card.images.get(&view).context("Missing body view")?;
    let stamp = stamp()?;
    fs::create_dir_all(dir)?;
    let vision = dir.join(format!("{stamp}-vision.png"));
    let vision = match mode {
        Mode::Single => None,
        Mode::Face => {
            let face = card
                .images
                .get("face")
                .context("Add a face reference first")?;
            reference(&image::open(face)?, 768, 768).save(&vision)?;
            Some(vision)
        }
        Mode::Sheet => {
            sheet(&card)?.save(&vision)?;
            Some(vision)
        }
    };
    let image = dir.join(format!("{stamp}.png"));
    fs::copy(body, &image)?;
    Ok((
        image,
        Applied {
            id: card.id,
            name: card.name,
            description: card.description,
            mode,
            view,
            vision,
        },
    ))
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn cards_copy_and_isolate_references() {
        let tmp = tempfile::tempdir().unwrap();
        let root = tmp.path().join("cards");
        let clip = tmp.path().join("clip");
        let mut images = BTreeMap::new();
        for (i, slot) in SLOTS.iter().enumerate() {
            let path = tmp.path().join(format!("{slot}.png"));
            RgbImage::from_pixel(36, 64, Rgb([i as u8, 0, 0]))
                .save(&path)
                .unwrap();
            images.insert(slot.to_string(), path);
        }
        let card = save(
            &root,
            Card {
                id: String::new(),
                name: "  Test ".into(),
                description: "blue hair".into(),
                images,
            },
        )
        .unwrap();
        assert_eq!(list(&root).unwrap()[0].name, "Test");
        assert!(read(&root, "../").is_err());
        let (body, applied) = snapshot(card.clone(), &clip, "back".into(), Mode::Face).unwrap();
        assert_eq!(
            applied.prompt("Walking.".into()),
            "Character appearance: blue hair\nWalking."
        );
        assert_eq!(image::open(body).unwrap().to_rgb8().get_pixel(0, 0)[0], 4);
        let (_, multi) = snapshot(card.clone(), &clip, "front".into(), Mode::Sheet).unwrap();
        assert_eq!(
            image::image_dimensions(multi.vision.unwrap()).unwrap(),
            (1024, 1024)
        );
        let mut edit = card;
        edit.images.remove("face");
        let saved = save(&root, edit).unwrap();
        assert!(snapshot(saved.clone(), &clip, "front".into(), Mode::Face).is_err());
        assert!(
            snapshot(saved, &clip, "front".into(), Mode::Single)
                .unwrap()
                .1
                .vision
                .is_none()
        );
        assert_eq!(
            image::open(applied.vision.unwrap())
                .unwrap()
                .to_rgb8()
                .get_pixel(384, 384)[0],
            1
        );
    }
}
