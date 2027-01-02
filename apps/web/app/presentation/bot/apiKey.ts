/**
 * A provider's API key, in the browser only. An object, not a string: it
 * prints, concatenates and serializes as a placeholder, so that a log line,
 * an error message or a request body built from one carries no key. Only
 * `reveal` gives the characters back.
 */
export class ApiKey {
  readonly #value: string;

  private constructor(value: string) {
    this.#value = value;
  }

  /** `null` for an empty key or one with white space inside. */
  static parse(raw: string): ApiKey | null {
    const trimmed = raw.trim();
    return trimmed.length === 0 || /\s/.test(trimmed)
      ? null
      : new ApiKey(trimmed);
  }

  /** For the provider's request header and the browser's own storage. */
  reveal(): string {
    return this.#value;
  }

  toString(): string {
    return "[ApiKey]";
  }

  toJSON(): string {
    return "[ApiKey]";
  }
}
