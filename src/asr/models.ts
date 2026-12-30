/* The speech models on offer. In a file of its own so code that never touches the browser can read the list. */

export interface Model {
  id: string;
  name: string;
  note: string;
  /** Download size in megabytes, once; the browser keeps it afterwards. */
  megabytes: number;
  /** Set for models that know several languages. */
  language?: string;
}

/** English models that return a time for every word. */
export const MODELS: Model[] = [
  { id: 'onnx-community/whisper-base.en_timestamped', name: 'Standard', note: 'Best balance of speed and accuracy', megabytes: 77 },
  { id: 'onnx-community/whisper-tiny.en_timestamped', name: 'Fast', note: 'Half the download, more mistakes', megabytes: 41 },
  { id: 'onnx-community/whisper-small.en_timestamped', name: 'Careful', note: 'Fewer mistakes, a big download and slow', megabytes: 249 },
];
