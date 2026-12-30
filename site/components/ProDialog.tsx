import { BadgeCheck, ExternalLink, KeyRound, LoaderCircle } from 'lucide-react';
import { useId, useState, type FormEvent } from 'react';
import { PRODUCT } from '../../src/product';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import type { Pro } from '@/lib/pro';

const DATE = new Intl.DateTimeFormat('en', { day: 'numeric', month: 'long', year: 'numeric' });

/** Where a license key goes in, and where an unlocked one can be taken out again. */
export function ProDialog({ pro, open, onOpenChange }: { pro: Pro; open: boolean; onOpenChange: (open: boolean) => void }) {
  const [key, setKey] = useState('');
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<'bad' | 'unreachable' | null>(null);
  const field = useId();
  const note = useId();

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (busy || !key.trim()) return;
    setBusy(true);
    setProblem(null);
    const state = await pro.unlock(key);
    setBusy(false);
    if (state === 'good') setKey('');
    else setProblem(state);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="rounded-[26px] p-7 sm:max-w-[460px]" data-testid="pro-dialog">
        {pro.on && pro.licence ? (
          <>
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2.5 text-xl tracking-[-0.02em]">
                <BadgeCheck className="size-5 text-brand-ink" aria-hidden="true" />
                Pro is unlocked
              </DialogTitle>
              <DialogDescription className="text-[15px] leading-relaxed">Your clips are made without the &ldquo;Made with {PRODUCT}&rdquo; mark.</DialogDescription>
            </DialogHeader>
            <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-5 gap-y-2 rounded-2xl bg-muted px-4 py-3.5 text-sm">
              <dt className="text-muted-foreground">Key</dt>
              <dd className="font-mono" data-testid="pro-key">
                {pro.licence.shown}
              </dd>
              {pro.licence.expiresAt && (
                <>
                  <dt className="text-muted-foreground">Good until</dt>
                  <dd>{DATE.format(new Date(pro.licence.expiresAt))}</dd>
                </>
              )}
            </dl>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <p className="max-w-[26ch] text-xs text-muted-foreground">The key is kept in this browser only.</p>
              <Button variant="outline" size="sm" data-testid="pro-forget" onClick={pro.forget}>
                Remove the key
              </Button>
            </div>
          </>
        ) : (
          <>
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2.5 text-xl tracking-[-0.02em]">
                <KeyRound className="size-5 text-brand-ink" aria-hidden="true" />
                Unlock Pro
              </DialogTitle>
              <DialogDescription className="text-[15px] leading-relaxed">Pro takes the &ldquo;Made with {PRODUCT}&rdquo; mark off your clips. Paste the license key from your order.</DialogDescription>
            </DialogHeader>
            <form onSubmit={submit} className="grid gap-3">
              <label htmlFor={field} className="text-sm font-medium">
                License key
              </label>
              <Input
                id={field}
                value={key}
                onChange={(event) => {
                  setKey(event.target.value);
                  setProblem(null);
                }}
                autoComplete="off"
                spellCheck={false}
                aria-invalid={problem === 'bad'}
                aria-describedby={problem ? note : undefined}
                className="h-11 rounded-xl font-mono"
                data-testid="pro-input"
              />
              {problem && (
                <p id={note} role="alert" className="text-sm text-destructive" data-testid="pro-problem">
                  {problem === 'bad' ? 'That key did not work. Check it for a missing character, or it may have ended.' : 'The key could not be checked just now. Look at your connection and try again.'}
                </p>
              )}
              <Button type="submit" variant="brand" size="xl" disabled={busy || !key.trim()} data-testid="pro-unlock">
                {busy && <LoaderCircle className="animate-spin" aria-hidden="true" />}
                {busy ? 'Checking' : 'Unlock'}
              </Button>
            </form>
            <div className="grid gap-2 border-t pt-4 text-sm">
              {pro.checkout && (
                <a className="inline-flex w-fit items-center gap-1.5 font-medium underline decoration-foreground/25 underline-offset-4 hover:decoration-foreground" href={pro.checkout} target="_blank" rel="noreferrer" data-testid="pro-buy">
                  No key yet? Get Pro
                  <ExternalLink className="size-3.5" aria-hidden="true" />
                </a>
              )}
              <p className="text-xs leading-relaxed text-muted-foreground">Only the key is sent, to Polar, the service that handles the payment. Your recording still never leaves this computer.</p>
            </div>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
