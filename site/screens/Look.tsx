import { BellRing, Check, ImagePlus, Pipette, RotateCcw, Smile, UserRound, VolumeX, type LucideIcon } from 'lucide-react';
import { useEffect, useRef, type ReactNode } from 'react';
import type { Settings } from '../../src/app/project';
import { PRODUCT } from '../../src/product';
import { drawFrame, FORMATS, templateById, TEMPLATES, type Assets, type Brand, type Format, type Scene, type Template } from '../../src/render';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { cn } from '@/lib/utils';

/** Sixteen colours that all carry white or dark text well: warm ones first, then greens, blues, purples and neutrals. */
const COLOURS: [string, string][] = [
  ['#f0703a', 'Orange'],
  ['#e0453a', 'Red'],
  ['#e23d7a', 'Pink'],
  ['#b4532a', 'Rust'],
  ['#d4a017', 'Gold'],
  ['#7a9a1c', 'Olive'],
  ['#2f9e6b', 'Green'],
  ['#0f9f9a', 'Teal'],
  ['#0ea5e9', 'Sky'],
  ['#1e6fd9', 'Blue'],
  ['#5b5bd6', 'Indigo'],
  ['#8b5cf6', 'Violet'],
  ['#a8479f', 'Plum'],
  ['#7a5c45', 'Brown'],
  ['#475569', 'Slate'],
  ['#22211c', 'Ink'],
];

const PAUSES: Record<Settings['pauses'], string> = {
  natural: 'Shorten only long waits (over 1.5 s)',
  tight: 'Shorten every pause',
  keep: 'Keep the call as it is',
};

/** The outline of each size, so the choice can be seen before it is read. */
const SHAPES: Record<Format, string> = { vertical: 'h-[18px] w-[11px]', square: 'size-[15px]', wide: 'h-[11px] w-[18px]' };

/** What a look or a colour would be like, shown in the big preview while the pointer rests on it. Nothing is changed yet. */
export interface Peek {
  template?: string;
  accent?: string;
}

const ring = 'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring';
/** One of a few choices in a row, like the Words and Look tabs above: a soft track, the chosen one lifted. */
const track = 'flex gap-1 rounded-[10px] bg-primary/8 p-1';
const piece = cn('flex min-w-0 flex-1 items-center justify-center gap-2 rounded-md px-3 py-1.5 text-sm font-medium whitespace-nowrap text-muted-foreground transition-colors hover:text-foreground aria-pressed:bg-card aria-pressed:text-foreground aria-pressed:shadow-sm', ring);
/** Where there is little room a piece puts its picture over its name, so three still fit side by side. */
const stacked = '@max-md:flex-col @max-md:gap-1 @max-md:px-1 @max-md:py-2 @max-md:text-[13px] @max-md:leading-none';
const stackedFace = '@max-sm/person:flex-col @max-sm/person:gap-1 @max-sm/person:px-1 @max-sm/person:py-2 @max-sm/person:text-[13px] @max-sm/person:leading-none';

/**
 * How the video looks and sounds, in four parts: the style (look, size, colour), the brand (name, lines, logo),
 * the people (names and faces) and the sound (hidden words, pauses). Every change shows in the preview at once,
 * and a look or a colour already shows while the pointer rests on it.
 */
export function Look({
  settings,
  scene,
  assets,
  onSet,
  onBrand,
  onPeek,
  logo,
  logoColour,
  onLogo,
  faces,
  onFace,
  onReset,
}: {
  settings: Settings;
  scene: Scene;
  assets: Assets;
  onSet: (patch: Partial<Settings>) => void;
  onBrand: (patch: Partial<Brand>) => void;
  onPeek: (peek: Peek | null) => void;
  logo: string | null;
  /** The main colour of the logo, when it has one. */
  logoColour: string | null;
  onLogo: (file: File | null) => void;
  faces: { agent: string | null; caller: string | null };
  onFace: (who: 'agent' | 'caller', file: File | null) => void;
  onReset: () => void;
}) {
  const picker = useRef<HTMLInputElement>(null);
  const agentPicker = useRef<HTMLInputElement>(null);
  const callerPicker = useRef<HTMLInputElement>(null);
  const field = (label: string, key: keyof Brand, hint = ''): ReactNode => (
    <div className="grid gap-1.5">
      <Label htmlFor={`brand-${key}`} className="font-normal text-muted-foreground">
        {label}
      </Label>
      <Input id={`brand-${key}`} className="bg-background text-ellipsis" value={settings.brand[key]} placeholder={hint} data-testid={`brand-${key}`} onChange={(event) => onBrand({ [key]: event.target.value })} />
    </div>
  );
  const accent = settings.brand.accent.toLowerCase();
  const known = COLOURS.some(([colour]) => colour === accent);
  const look = templateById(settings.template);
  /** Shows a look or a colour in the preview for as long as the pointer or the focus is on it. */
  const peek = (what: Peek) => ({
    onMouseEnter: () => onPeek(what),
    onMouseLeave: () => onPeek(null),
    onFocus: () => onPeek(what),
    onBlur: () => onPeek(null),
  });

  return (
    <section className="@container rounded-xl border bg-card" aria-label="Look">
      <Part title="Style" note="Point at a look or a colour to try it. Click to keep it.">
        <Field label="Look" value={`${look.name}. ${look.note}`} valueId="look-note">
          <div className="grid grid-cols-3 gap-2.5 @xl:grid-cols-5" role="group" aria-label="Look">
            {TEMPLATES.map((t) => {
              const on = settings.template === t.id;
              return (
                <button
                  type="button"
                  key={t.id}
                  className={cn('rounded-[10px] border bg-background p-1.5 text-left transition-[border-color,box-shadow,transform] hover:-translate-y-0.5 hover:border-input hover:shadow-soft', ring, on && 'border-brand ring-1 ring-brand hover:border-brand')}
                  aria-pressed={on}
                  title={t.note}
                  data-testid={`look-${t.id}`}
                  onClick={() => onSet({ template: t.id })}
                  {...peek({ template: t.id })}
                >
                  <span className="grid h-28 place-items-center overflow-hidden rounded-md bg-muted">
                    <Thumb template={t} scene={scene} assets={assets} />
                  </span>
                  <span className="flex items-center justify-center gap-1.5 px-1 pt-2 pb-0.5 text-sm font-medium">
                    {on && <Check className="size-3.5 text-brand-ink" aria-hidden="true" />}
                    {t.name}
                  </span>
                </button>
              );
            })}
          </div>
        </Field>

        <Field label="Size" value={FORMATS[settings.format].hint.split(' · ')[1] ?? ''}>
          <div className={track} role="group" aria-label="Size">
            {(Object.keys(FORMATS) as Format[]).map((f) => (
              <button type="button" key={f} className={cn(piece, stacked)} aria-pressed={settings.format === f} data-testid={`size-${f}`} onClick={() => onSet({ format: f })}>
                <span className="grid size-5 shrink-0 place-items-center">
                  <span className={cn('rounded-[3px] border-2 border-current', SHAPES[f], settings.format === f && 'text-brand-ink')} />
                </span>
                {FORMATS[f].label}
                <span className="hidden font-normal text-muted-foreground @md:inline">{FORMATS[f].hint.split(' · ')[0]}</span>
              </button>
            ))}
          </div>
        </Field>

        <Field label="Colour" value={COLOURS.find(([colour]) => colour === accent)?.[1] ?? accent}>
          <div className="grid grid-cols-8 items-center gap-1.5 @md:flex @md:flex-wrap @md:gap-2" role="group" aria-label="Main colour">
            {COLOURS.map(([colour, name]) => (
              <button
                type="button"
                key={colour}
                className={cn('aspect-square w-full rounded-full border border-foreground/15 transition-transform hover:scale-110 @md:size-7', ring, accent === colour && 'ring-2 ring-foreground ring-offset-2 ring-offset-card')}
                style={{ background: colour }}
                title={name}
                aria-label={name}
                aria-pressed={accent === colour}
                data-testid={`colour-${name.toLowerCase()}`}
                onClick={() => onBrand({ accent: colour })}
                {...peek({ accent: colour })}
              />
            ))}
          </div>
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <label className={cn('flex h-8 cursor-pointer items-center gap-2 rounded-full border bg-background pr-3 pl-1 text-sm transition-colors hover:border-input has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-ring', !known && accent !== logoColour && 'border-brand ring-1 ring-brand')}>
              <span className="relative grid size-6 place-items-center overflow-hidden rounded-full" style={{ background: known || accent === logoColour ? 'conic-gradient(#f0703a, #d4a017, #2f9e6b, #0ea5e9, #5b5bd6, #e23d7a, #f0703a)' : settings.brand.accent }}>
                <Pipette className="size-3 text-white drop-shadow-[0_0_1px_rgb(0_0_0/0.6)]" aria-hidden="true" />
                <input type="color" className="absolute inset-0 size-full cursor-pointer opacity-0" value={settings.brand.accent} data-testid="brand-accent" aria-label="Any other colour" onChange={(event) => onBrand({ accent: event.target.value })} />
              </span>
              Any other colour
            </label>
            {logoColour && (
              <button
                type="button"
                className={cn('flex h-8 items-center gap-2 rounded-full border bg-background pr-3 pl-1 text-sm transition-colors hover:border-input', ring, accent === logoColour && 'border-brand ring-1 ring-brand')}
                aria-pressed={accent === logoColour}
                data-testid="colour-logo"
                onClick={() => onBrand({ accent: logoColour })}
                {...peek({ accent: logoColour })}
              >
                <span className="size-6 rounded-full border border-foreground/15" style={{ background: logoColour }} />
                From your logo
              </button>
            )}
          </div>
        </Field>
      </Part>

      <Part title="Brand" note="Your name on every frame, and what the viewer should do next.">
        <div className="grid gap-x-3 gap-y-3.5 @md:grid-cols-2">
          {field('Business name', 'name')}
          {field('Small line next to it', 'tagline')}
          {field('Headline above the call', 'headline', 'Optional')}
          {field('Last screen: what to do next', 'cta', 'Optional, like yoursite.com')}
        </div>
        <div className="mt-4 flex flex-wrap items-center gap-2.5">
          <span className="grid size-9 shrink-0 place-items-center overflow-hidden rounded-lg border bg-background text-muted-foreground">
            {logo ? <img src={logo} alt="Your logo" width={36} height={36} className="size-full object-cover" /> : <ImagePlus className="size-4" aria-hidden="true" />}
          </span>
          <Button variant="outline" size="sm" onClick={() => picker.current?.click()}>
            {logo ? 'Change the logo' : 'Add a logo'}
          </Button>
          {logo ? (
            <Button variant="ghost" size="sm" data-testid="logo-remove" onClick={() => onLogo(null)}>
              Remove
            </Button>
          ) : (
            <span className="text-xs text-muted-foreground">Shown next to your name. Without one, the first letter is used.</span>
          )}
          <input
            ref={picker}
            type="file"
            accept="image/png,image/jpeg,image/webp"
            hidden
            data-testid="logo-file"
            onChange={(event) => {
              const file = event.target.files?.[0];
              event.target.value = '';
              if (file) onLogo(file);
            }}
          />
        </div>
      </Part>

      <Part title="People" note="A mascot, a plain figure, or a picture of your own. A picture stays in this browser.">
        <div className="grid gap-3 @xl:grid-cols-2">
          <Person
            title="The agent"
            name={field('Name', 'agentName')}
            picture={faces.agent}
            note={faces.agent ? 'Your picture. It swells a little with the voice.' : 'A mascot picked from the name. It talks and blinks.'}
            onRemove={() => onFace('agent', null)}
            who="agent"
          >
            <Piece face Icon={Smile} name="Mascot" on={!faces.agent} testid="agent-mascot" onClick={() => onFace('agent', null)} />
            <Piece face Icon={ImagePlus} name="Picture" hint="Use a picture of your own" on={Boolean(faces.agent)} testid="agent-picture" onClick={() => agentPicker.current?.click()} />
          </Person>
          <Person
            title="The caller"
            name={field('Name', 'callerName')}
            picture={faces.caller}
            note={faces.caller ? 'Your picture.' : settings.callerFace === 'mascot' ? 'Its own mascot, picked from the name.' : 'A neutral outline of a person.'}
            onRemove={() => onFace('caller', null)}
            who="caller"
          >
            {(
              [
                ['figure', 'Figure', UserRound],
                ['mascot', 'Mascot', Smile],
              ] as const
            ).map(([id, name, Icon]) => (
              <Piece
                face
                key={id}
                Icon={Icon}
                name={name}
                on={!faces.caller && settings.callerFace === id}
                testid={`caller-${id}`}
                onClick={() => {
                  if (faces.caller) onFace('caller', null);
                  onSet({ callerFace: id });
                }}
              />
            ))}
            <Piece face Icon={ImagePlus} name="Picture" hint="Use a picture of your own" on={Boolean(faces.caller)} testid="caller-picture" onClick={() => callerPicker.current?.click()} />
          </Person>
        </div>
        {(['agent', 'caller'] as const).map((who) => (
          <input
            key={who}
            ref={who === 'agent' ? agentPicker : callerPicker}
            type="file"
            accept="image/png,image/jpeg,image/webp"
            hidden
            data-testid={`${who}-picture-file`}
            onChange={(event) => {
              const file = event.target.files?.[0];
              event.target.value = '';
              if (file) onFace(who, file);
            }}
          />
        ))}
      </Part>

      <Part title="Sound" note="The sound is your own recording. Choose what is heard where a private word was, and how much dead air stays in.">
        <div className="grid gap-x-3 gap-y-4 @xl:grid-cols-2">
          <Field label="Hidden words" value={settings.cover === 'silence' ? 'No sound at all where the word was' : 'A quiet beep where the word was'} flush>
            <div className={track} role="group" aria-label="Hidden words">
              <Piece Icon={BellRing} name="Soft tone" on={settings.cover === 'tone'} testid="cover-tone" onClick={() => onSet({ cover: 'tone' })} />
              <Piece Icon={VolumeX} name="Silence" on={settings.cover === 'silence'} testid="cover-silence" onClick={() => onSet({ cover: 'silence' })} />
            </div>
          </Field>
          <Field label="Pauses" value="Dead air makes people scroll on" flush>
            <Select value={settings.pauses} onValueChange={(value) => onSet({ pauses: value as Settings['pauses'] })}>
              <SelectTrigger className="h-10 w-full bg-background" data-testid="pauses" aria-label="Pauses">
                <SelectValue />
              </SelectTrigger>
              <SelectContent position="popper">
                {(Object.keys(PAUSES) as Settings['pauses'][]).map((key) => (
                  <SelectItem key={key} value={key} data-testid={`pauses-${key}`}>
                    {PAUSES[key]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>
        </div>
      </Part>

      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3">
        <p className="min-w-[14rem] flex-1 text-sm text-muted-foreground">Your look is remembered in this browser for next time. Free clips carry a small "made with {PRODUCT}" mark.</p>
        <Button variant="ghost" size="sm" data-testid="reset-look" onClick={onReset}>
          <RotateCcw aria-hidden="true" />
          Start over
        </Button>
      </div>
    </section>
  );
}

/** One of the four parts: its name and a line about it on the left, its controls on the right. */
function Part({ title, note, children }: { title: string; note: string; children: ReactNode }) {
  return (
    <div className="grid gap-x-6 gap-y-3 border-b px-4 py-5 @3xl:grid-cols-[10.5rem_minmax(0,1fr)]">
      <div>
        <h3 className="text-[15px] font-semibold tracking-[-0.01em]">{title}</h3>
        <p className="mt-1 text-xs leading-snug text-muted-foreground">{note}</p>
      </div>
      <div className="min-w-0">{children}</div>
    </div>
  );
}

/** A control with its name over it and, next to the name, what is chosen now in plain words. */
function Field({ label, value, valueId, flush, children }: { label: string; value: string; valueId?: string; flush?: boolean; children: ReactNode }) {
  return (
    <div className={cn('min-w-0', !flush && 'not-first:mt-5')}>
      <p className="mb-2 flex flex-wrap items-baseline gap-x-2 text-sm">
        <span className="font-medium">{label}</span>
        <span className="text-xs text-muted-foreground" data-testid={valueId}>
          {value}
        </span>
      </p>
      {children}
    </div>
  );
}

/** One choice on a track. */
function Piece({ Icon, name, hint, on, face, testid, onClick }: { Icon: LucideIcon; name: string; hint?: string; on: boolean; face?: boolean; testid: string; onClick: () => void }) {
  return (
    <button type="button" className={cn(piece, face && stackedFace)} title={hint} aria-pressed={on} data-testid={testid} onClick={onClick}>
      <Icon className={cn('size-4 shrink-0', on && 'text-brand-ink')} aria-hidden="true" />
      {name}
    </button>
  );
}

/** One side of the call: its name, and its face as a choice on a track. */
function Person({ title, name, picture, note, who, onRemove, children }: { title: string; name: ReactNode; picture: string | null; note: string; who: 'agent' | 'caller'; onRemove: () => void; children: ReactNode }) {
  return (
    <div className="@container/person min-w-0 rounded-[10px] border bg-background/60 p-3">
      <p className="mb-2.5 text-sm font-medium">{title}</p>
      {name}
      <p className="mt-3.5 mb-1.5 text-sm text-muted-foreground">Face</p>
      <div className={track} role="group" aria-label={`${title}'s face`}>
        {children}
      </div>
      <p className="mt-2 flex min-h-7 items-center gap-2 text-xs text-muted-foreground">
        {picture && <img src={picture} alt="" width={28} height={28} className="size-7 shrink-0 rounded-full border object-cover" />}
        <span className="min-w-0 flex-1">{note}</span>
        {picture && (
          <button type="button" className={cn('shrink-0 rounded-md font-medium underline underline-offset-2 hover:text-foreground', ring)} data-testid={`${who}-picture-remove`} onClick={onRemove}>
            Remove
          </button>
        )}
      </p>
    </div>
  );
}

/** One moment of the person's own clip in a look, small. */
function Thumb({ template, scene, assets }: { template: Template; scene: Scene; assets: Assets }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  // Twice the size it is shown at, so it stays sharp.
  const height = 224;
  const width = Math.round((height * scene.width) / scene.height);
  // A moment with a caption on screen: a little into the first line that starts after the opening.
  const line = scene.lines.find((l) => l.start > 1) ?? scene.lines[0];
  const time = Math.min(line ? line.start + 0.9 : 1, Math.max(0, scene.talk - 0.1));
  useEffect(() => {
    const ctx = canvas.current?.getContext('2d');
    if (ctx) drawFrame(ctx, template, scene, time, assets, width);
  }, [template, scene, assets, width, time]);
  return <canvas ref={canvas} width={width} height={height} className="block h-auto max-h-28 w-auto max-w-full" aria-hidden="true" />;
}
