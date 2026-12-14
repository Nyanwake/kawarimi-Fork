import { useEffect, useState } from "react";
import { ImagePlus, Plus, Trash2, X } from "lucide-react";
import { open } from "@tauri-apps/plugin-dialog";
import { Button, Card, PageHeader, SectionLabel } from "../components/ui";
import { profiles, slots, type Profile, type Slot } from "../lib/api";
import { fileUrl } from "./create/Step";

const blank: Profile = { id: "", name: "", description: "", images: {} };
const field = "w-full rounded-field border border-stroke bg-well p-3 text-body outline-none focus:border-accent";

export function Profiles({ onDirty }: { onDirty: (dirty: boolean) => void }) {
  const [all, setAll] = useState<Profile[]>([]);
  const [card, setCard] = useState(blank);
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState(false);
  const original = all.find((c) => c.id === card.id) ?? blank;
  const dirty = JSON.stringify(card) !== JSON.stringify(original);
  useEffect(() => onDirty(dirty), [dirty, onDirty]);
  useEffect(() => {
    profiles.list().then((items) => {
      setAll(items);
      setCard(items[0] ?? blank);
    }, (e) => setError(String(e))).finally(() => setBusy(false));
  }, []);

  function edit(next: Profile) {
    setError("");
    setSaved(false);
    setCard(next);
  }
  function select(next: Profile) {
    if (!dirty || confirm("Discard unsaved character changes?")) edit(next);
  }
  async function pick(slot: Slot) {
    try {
      const file = await open({ multiple: false, filters: [{ name: "Reference images", extensions: ["png", "jpg", "jpeg", "webp"] }] });
      if (file) edit({ ...card, images: { ...card.images, [slot]: file } });
    } catch (e) { setError(String(e)); }
  }
  async function persist(remove = false) {
    if (remove && !confirm(`Move “${original.name}” to the recycle bin? Existing clips keep their copies.`)) return;
    setBusy(true);
    try {
      const rest = all.filter((c) => c.id !== card.id);
      if (remove) {
        await profiles.remove(card.id);
        setAll(rest);
        edit(rest[0] ?? blank);
      } else {
        const updated = await profiles.save(card);
        setAll([...rest, updated].sort((a,b) => a.name.localeCompare(b.name)));
        edit(updated);
        setSaved(true);
      }
    } catch (e) { setError(String(e)); }
    finally { setBusy(false); }
  }
  return (
    <div className="flex h-full flex-col">
      <PageHeader title="Characters" subtitle="Save a look once. Assign it to a tracked person in Create → Characters." />
      <div className="grid min-h-0 flex-1 grid-cols-[minmax(190px,24%)_1fr] gap-5">
        <aside className="flex flex-col gap-2 overflow-auto">
          <Button disabled={busy} onClick={() => select(blank)} className="mb-2 flex items-center justify-center gap-2"><Plus size={16}/>New character</Button>
          {all.map((c) => (
            <button key={c.id} disabled={busy} onClick={() => select(c)}
              className={`flex items-center gap-3 rounded-field border p-2 text-left ${card.id === c.id ? "border-accent/50 bg-accent/10" : "border-transparent hover:bg-glass"}`}>
              <img src={fileUrl(c.images.face ?? c.images.front!)} alt="" className="size-12 rounded-small object-cover object-top"/>
              <div className="min-w-0"><div className="truncate text-row font-semibold">{c.name}</div>
                <div className="text-note text-muted">{Object.keys(c.images).length} / 5 views</div></div>
            </button>
          ))}
          {!all.length && <p className="px-2 text-body text-muted">Your saved characters will appear here.</p>}
        </aside>
        <div className="overflow-y-auto pr-1">
          <Card className="p-5">
            <fieldset disabled={busy} className="flex min-w-0 flex-col gap-4">
              <div>
                <SectionLabel trailing={card.id ? "Editing character" : "New character"}>Name</SectionLabel>
                <input aria-label="Name" className={field} maxLength={80} placeholder="Character name" value={card.name} onChange={(e) => edit({...card, name:e.target.value})}/>
              </div>
              <div>
                <SectionLabel trailing="PNG · JPG · WebP">Reference views</SectionLabel>
                <div className="grid grid-cols-5 gap-2">
                  {(Object.keys(slots) as Slot[]).map((slot) => {
                    const path = card.images[slot];
                    return <div key={slot} className="relative min-w-0">
                      <button onClick={() => pick(slot)} aria-label={slots[slot]} className="group w-full text-left">
                        <div className={`grid aspect-[3/4] place-items-center overflow-hidden rounded-field border bg-well group-hover:border-accent ${path ? "border-stroke" : "border-dashed border-glass-stroke"}`}>
                          {path ? <img src={fileUrl(path)} alt={slots[slot]} className="h-full min-h-0 w-full object-contain"/> : <ImagePlus className={slot === "front" ? "text-accent" : "text-muted"} size={22}/>}
                        </div>
                        <div className="mt-2 text-body font-semibold">{slots[slot]}{slot === "front" && <span className="text-accent"> *</span>}</div>
                      </button>
                      {path && <button title={`Clear ${slots[slot]}`} className="absolute top-1 right-1 rounded-full bg-page/80 p-1" onClick={() => {
                        const images = {...card.images};
                        delete images[slot];
                        edit({...card,images});
                      }}><X size={14}/></button>}
                    </div>;
                  })}
                </div>
                <p className="mt-2 text-note text-muted">Front is required. Use one outfit, a plain or transparent background and a close portrait for Face.</p>
              </div>
              <div>
                <SectionLabel trailing={`${card.description.length} / 600`}>Appearance</SectionLabel>
                <textarea aria-label="Appearance" maxLength={600} rows={3} className={field} value={card.description}
                  placeholder="Silver bob, amber eyes, long striped tail, dark jacket with a white collar."
                  onChange={(e) => edit({...card,description:e.target.value})}/>
                <p className="mt-1 text-note text-muted">Added before the clip prompt. Describe lasting features here. Put motion and camera directions in Create.</p>
              </div>
              {error && <p role="alert" className="text-body text-danger">{error}</p>}
              <div className="flex items-center gap-3">
                {card.id && <Button onClick={() => persist(true)} title="Delete character"><Trash2 size={16}/></Button>}
                {saved && <span role="status" className="text-note text-accent">Saved locally</span>}
                <Button className="ml-auto" variant="primary" disabled={!dirty || !card.name.trim() || !card.images.front} onClick={() => persist()}>
                  {busy ? "Working…" : "Save character"}
                </Button>
              </div>
            </fieldset>
          </Card>
        </div>
      </div>
    </div>
  );
}
