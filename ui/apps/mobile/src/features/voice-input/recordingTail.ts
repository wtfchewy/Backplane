/** Reads a 16-bit WAV recording while it is still being written. */

export interface RecordingFile {
  offset: number | null;
  readonly size: number | null;
  readBytesSync(length: number): Uint8Array;
  close(): void;
}

const HEADER_LIMIT = 64 * 1024;

const tag = (bytes: Uint8Array, at: number) => String.fromCharCode(...bytes.subarray(at, at + 4));

/** Where the samples begin, or null while the header is not whole yet. The recorder pads it. */
export function wavDataStart(bytes: Uint8Array): number | null {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let at = 12;
  while (at + 8 <= bytes.length) {
    if (tag(bytes, at) === "data") return at + 8;
    const size = view.getUint32(at + 4, true);
    at += 8 + size + (size % 2);
  }
  return null;
}

export class RecordingTail {
  readonly #open: () => RecordingFile;
  #file: RecordingFile | null = null;
  #at: number | null = null;

  constructor(open: () => RecordingFile) {
    this.#open = open;
  }

  /** The whole samples written since the last read; empty when there are none yet. */
  read(): Uint8Array {
    const file = (this.#file ??= this.#open());
    const size = file.size ?? 0;
    if (this.#at === null) {
      file.offset = 0;
      this.#at = wavDataStart(file.readBytesSync(Math.min(size, HEADER_LIMIT)));
      if (this.#at === null) return new Uint8Array(0);
    }
    const length = size - this.#at;
    const whole = length - (length % 2);
    if (whole <= 0) return new Uint8Array(0);
    file.offset = this.#at;
    const bytes = file.readBytesSync(whole);
    this.#at += bytes.length;
    return bytes;
  }

  close(): void {
    this.#file?.close();
    this.#file = null;
  }
}
