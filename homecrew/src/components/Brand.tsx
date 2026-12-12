import { APP_BYLINE, APP_NAME, APP_TAGLINE } from '../lib/brand'

/**
 * Wordmark for the entry screens: "Home" in the text colour, "Crew" in the
 * accent, with the attribution line beneath. The name itself comes from
 * brand.ts; only the split point for the styling is decided here.
 */
export function Wordmark() {
  const split = 4 // "Home" | "Crew"
  return (
    <span className="wordmark">
      {APP_NAME.slice(0, split)}
      <span className="wordmark-accent">{APP_NAME.slice(split)}</span>
    </span>
  )
}

export function Brand({ subtitle }: { subtitle?: string }) {
  return (
    <div className="brand">
      <div className="brand-mark" aria-hidden="true">{APP_NAME.charAt(0)}</div>
      <div>
        <h1>
          <Wordmark />
        </h1>
        <p className="byline">{APP_BYLINE}</p>
        <p>{subtitle ?? APP_TAGLINE}</p>
      </div>
    </div>
  )
}
