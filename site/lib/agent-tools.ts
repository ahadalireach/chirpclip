import { markPrivate } from '../../src/privacy/detect';
import type { Speaker, Word } from '../../src/types';

/* Two things an assistant working inside the browser can do here (WebMCP). Both stay in the tab, like the rest of the page. */

interface Tool {
  name: string;
  title: string;
  description: string;
  inputSchema: object;
  outputSchema: object;
  annotations: { readOnlyHint: boolean };
  execute: (input: Record<string, unknown>) => Promise<unknown>;
}

interface ToolHost {
  registerTool(tool: unknown, options?: { signal: AbortSignal }): unknown;
}

const answer = (result: Record<string, unknown>) => ({ content: [{ type: 'text', text: JSON.stringify(result) }], structuredContent: result });

/** The words of a written call that would be bleeped. Lines may begin with "Agent:" or "Caller:". */
export function findPrivate(transcript: string): { text: string; hidden: { word: string; reason: string }[] } {
  const words: Word[] = [];
  let time = 0;
  let speaker: Speaker = 'caller';
  const starts: number[] = [];
  for (const line of transcript.slice(0, 20_000).split(/\r?\n/)) {
    const who = /^\s*(agent|caller)\s*:/i.exec(line);
    if (who) speaker = who[1].toLowerCase() as Speaker;
    starts.push(words.length);
    for (const text of line.slice(who?.[0].length ?? 0).split(/\s+/).filter(Boolean)) {
      words.push({ text, start: time, end: time + 0.3, speaker });
      time += 0.35;
    }
    time += 0.4;
  }
  const marked = markPrivate(words);
  const lines = starts.map((from, i) =>
    marked
      .slice(from, starts[i + 1])
      .map((w) => (w.bleep ? '[hidden]' : w.text))
      .join(' '),
  );
  return { text: lines.join('\n'), hidden: marked.filter((w) => w.bleep).map((w) => ({ word: w.text, reason: w.reason ?? 'manual' })) };
}

export function registerAgentTools(openSample: () => Promise<void>, signal: AbortSignal): void {
  const tools: Tool[] = [
    {
      name: 'try_sample_call',
      title: 'Open the sample call',
      description: 'Opens a made-up voice agent call in the Chirpclip editor, with its words and private details already found, so the person can see the finished clip and save it as a video.',
      inputSchema: { type: 'object', properties: {} },
      outputSchema: { type: 'object', properties: { opened: { type: 'boolean' } } },
      annotations: { readOnlyHint: false },
      execute: async () => {
        await openSample();
        return answer({ opened: true });
      },
    },
    {
      name: 'find_private_details',
      title: 'Find private details in a call transcript',
      description: 'Checks an English call transcript for names, phone and card numbers, emails, street addresses and dates of birth, using the same rules as the clips. Runs in this tab; nothing is sent anywhere. It can miss things.',
      inputSchema: {
        type: 'object',
        properties: { transcript: { type: 'string', maxLength: 20000, description: 'The call, one line per turn. Lines may begin with "Agent:" or "Caller:".' } },
        required: ['transcript'],
      },
      outputSchema: {
        type: 'object',
        properties: { text: { type: 'string' }, hidden: { type: 'array', items: { type: 'object', properties: { word: { type: 'string' }, reason: { type: 'string' } } } } },
      },
      annotations: { readOnlyHint: true },
      execute: async (input) => answer(findPrivate(String(input?.transcript ?? ''))),
    },
  ];
  const current = (window as unknown as { toolManager?: ToolHost }).toolManager;
  const older = (document as unknown as { modelContext?: ToolHost }).modelContext;
  for (const { name, execute, ...about } of tools) {
    try {
      if (current?.registerTool) void Promise.resolve(current.registerTool({ name, naturalLanguageProperties: about, execute }, { signal })).catch(() => {});
      else if (older?.registerTool) void Promise.resolve(older.registerTool({ name, ...about, execute }, { signal })).catch(() => {});
    } catch {
      // A browser with a different version of this: the page works the same without it.
    }
  }
}
