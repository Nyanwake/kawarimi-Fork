import { useEffect, useState } from "react";
import { ArrowRight, LoaderCircle, Plus, TriangleAlert, X } from "lucide-react";
import { open } from "@tauri-apps/plugin-dialog";
import { profiles, slots, type Profile, type VisionMode, type Slot, clipApi, joinPath, type ClipView } from "../../lib/api";
import { Note, Segmented, Toggle, fileUrl } from "./Step";

export const IMAGE_EXTENSIONS = ["png", "jpg", "jpeg"];
/** Below this the renderer loses the face and details (docs/RENDER.md). */
const SMALL_IMAGE = 800;

export async function pickImage(): Promise<string | null> {
  const path = await open({ multiple: false, filters: [{ name: "Images", extensions: IMAGE_EXTENSIONS }] });
  return typeof path === "string" ? path : null;
}

/** Step 3: for every person being replaced, who they are now → the character they become, cut out on grey. */
export function CharactersStep({ clip, busy, onPick }: { clip: ClipView; busy: number[]; onPick: (person: number, image?: string) => void }) {
  if (!clip.manifest || !clip.prepDir) {
    return <Note tone="faint">Prepare the clip to assign a saved character or a single image.</Note>;
  }
  return (
    <div className="flex flex-col gap-2">
      {clip.targets.map((person) => (
        <PersonRow key={person} clip={clip} person={person} busy={busy.includes(person)} onPick={onPick} />
      ))}
      <Note tone="faint">
        Apply to save the selected views with this clip. Later edits in Characters take effect when you apply again.
      </Note>
    </div>
  );
}

function PersonRow({ clip, person, busy, onPick }: { clip: ClipView; person: number; busy: boolean; onPick: (person: number) => void }) {
  const character = clip.characters[String(person)];
  const identity = clip.manifest!.identities.find((i) => i.id === person);
  const face = identity?.face ? `${person}-face.png` : `${person}.png`;
  const [size, setSize] = useState<number | null>(null);
  const shown = character ? (character.useCutout && character.cutout ? character.cutout : character.image) : null;
  const change = (c: Parameters<typeof clipApi.changeCharacter>[2]) => clipApi.changeCharacter(clip.id, person, c);

  return (
    <div className="flex flex-col gap-2 rounded-field border border-stroke bg-well p-2">
      <div className="flex items-center gap-2">
        <img
          src={fileUrl(joinPath(clip.prepDir!, "people", face))}
          alt={`Person ${person} as prep found them`}
          className="size-12 rounded-small object-cover"
        />
        <ArrowRight size={13} className={character ? "text-accent" : "text-faint"} />
        <button
          onClick={() => onPick(person)}
          disabled={busy}
          title={character ? `Pick another image for Person ${person}` : `Pick the image for Person ${person}`}
          className={`grid size-12 place-items-center overflow-hidden rounded-small border ${
            character ? "border-stroke" : "border-dashed border-accent"
          } bg-well`}
        >
          {busy ? (
            <LoaderCircle size={16} className="animate-spin text-accent" />
          ) : shown ? (
            <img src={fileUrl(shown)} alt="" className="h-full w-full object-cover" onLoad={(e) => setSize(Math.min(e.currentTarget.naturalWidth, e.currentTarget.naturalHeight))} />
          ) : (
            <Plus size={16} className="text-accent" />
          )}
        </button>
        <div className="min-w-0">
          <div className="text-body font-semibold">Person {person}</div>
          <div className={`text-meta ${character ? "text-muted" : "text-warning"}`}>
            {busy
              ? "Cutting the character out…"
              : character
                ? `Ready${character.useCutout ? " · cut out" : ""}`
                : "Click or drop the image they become"}
          </div>
          {character && size !== null && size < SMALL_IMAGE && (
            <div className="flex items-center gap-1 text-meta text-warning" title="Wan keeps the face and details better from a larger image">
              <TriangleAlert size={11} /> Small image ({size} px); 800 px or more works better
            </div>
          )}
        </div>
        {character && (
          <button className="ml-auto rounded-full p-1.5 text-muted hover:bg-glass hover:text-text" title="Take this image off" onClick={() => change({ remove: true })}>
            <X size={14} />
          </button>
        )}
      </div>
      <ProfilePicker key={clip.id + ":" + person + ":" + character?.image} clip={clip} person={person} busy={busy} />
      {character?.cutout && (
        <div className="flex items-center gap-2 border-t border-stroke pt-2">
          <img src={fileUrl(character.image)} alt="Before the cutout" className="size-9 rounded-small object-cover" />
          <ArrowRight size={11} className="text-faint" />
          <img src={fileUrl(character.cutout)} alt="The cutout on grey" className="size-9 rounded-small object-cover" />
          <div className="min-w-0 flex-1">
            <div className="text-note font-semibold">Cut out</div>
            <div className="text-meta text-faint">On plain grey, so its background stays out of the video</div>
          </div>
          <Toggle label="Cut out" on={character.useCutout} onChange={(v) => change({ useCutout: v })} />
        </div>
      )}
    </div>
  );
}

function ProfilePicker({ clip, person, busy }: { clip: ClipView; person: number; busy: boolean }) {
  const applied = clip.characters[String(person)]?.profile;
  const [cards, setCards] = useState<Profile[]>([]);
  const [id, setId] = useState(applied?.id ?? "");
  const [view, setView] = useState<Slot>(applied?.view ?? "front");
  const [mode, setMode] = useState<VisionMode>(applied?.mode ?? "single");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    profiles.list().then(setCards, (e) => setError(String(e)));
  }, []);
  const card = cards.find((c) => c.id === id);
  const body = card?.images[view] ? view : "front";
  const canSheet = card && Object.keys(card.images).length > 1;
  const vision = (mode === "face" && !card?.images.face) || (mode === "sheet" && !canSheet) ? "single" : mode;
  async function apply() {
    setSaving(true);
    setError("");
    try { await profiles.apply(clip.id, person, id, body, vision); }
    catch (e) { setError(String(e)); }
    finally { setSaving(false); }
  }
  return (
    <fieldset disabled={busy || saving} className="flex min-w-0 flex-col gap-2">
      {applied && <div className="flex items-center gap-2 text-note text-accent">
        {applied.vision && <img className="size-12 rounded-small object-contain" src={fileUrl(applied.vision)} alt="Applied CLIP Vision input"/>}
        <span className="break-all">Applied · {applied.name} · {slots[applied.view]} · {applied.mode}</span>
      </div>}
      {cards.length > 0 ? <select aria-label="Saved character" className="w-full rounded-small border border-stroke bg-sidebar p-2 text-body"
        value={card ? id : ""} onChange={(e) => { setId(e.target.value); setView("front"); setMode("single"); setError(""); }}>
        <option value="">Choose saved character…</option>
        {cards.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
      </select> : <Note tone="faint">Add reusable references in Characters.</Note>}
      {card && <>
        <div className="flex items-center gap-2">
          <img alt="Body reference" src={fileUrl(card.images[body]!)} className="h-16 w-12 rounded-small object-contain"/>
          <label className="flex flex-1 flex-col gap-1 text-note text-muted">Body reference · VAE
            <select className="rounded-small border border-stroke bg-sidebar p-1.5 text-body text-text" value={body} onChange={(e) => setView(e.target.value as Slot)}>
              {(Object.keys(slots) as Slot[]).filter((s) => s !== "face" && card.images[s]).map((s) => <option key={s} value={s}>{slots[s]}</option>)}
            </select>
          </label>
        </div>
        <Segmented<VisionMode> value={vision} onChange={setMode} options={[
          { value:"single", label:"Single" }, { value:"face", label:"Face", disabled:!card.images.face },
          { value:"sheet", label:"Sheet", disabled:!canSheet },
        ]}/>
        <Note tone="faint">{vision === "single" ? "Both inputs use the selected body view."
          : vision === "face" ? "Experimental · CLIP Vision uses the portrait. The body stays on VAE."
          : "Experimental · CLIP Vision uses a grid of all saved views. Fine details may blend."}</Note>
        <button className="rounded-full bg-glass py-2 text-body font-semibold hover:bg-glass-hover disabled:opacity-50" onClick={apply}>
          {saving ? "Preparing…" : "Apply to Person " + person}
        </button>
      </>}
      {error && <Note tone="bad">{error}</Note>}
    </fieldset>
  );
}
