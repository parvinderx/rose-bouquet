import '@fontsource/great-vibes/latin-400.css'
import '@fontsource/cormorant-garamond/latin-400-italic.css'
import '@fontsource/cormorant-garamond/latin-500.css'

/*
  The apology letter that fades in, line by line, once the bouquet is in full bloom.
  Edit TITLE and LINES to change the words, and SIGN_OFF / SIGNATURE for the closing.
*/
const TITLE = "I'm sorry."
const LINES = [
  "I know words can't undo what happened, but I want you to know that I see how much I hurt you, and I regret it deeply. You deserved love, care and kindness from me, and I fell short.",
  "Earning back your trust will take longer, and I'm willing to wait, and to do better every single day.",
  "I miss your smile, I miss the way we were, I miss your laugh, I miss you. I hope that, in time, you can forgive me.",
]
const SIGN_OFF = 'With all my sincerity'
const SIGNATURE = '....'

// thin rose-gold rule with a small heart in the middle
function Divider() {
  return (
    <svg className="letter-divider" viewBox="0 0 240 20" aria-hidden="true">
      <defs>
        <linearGradient id="letter-rule" x1="0" x2="1">
          <stop offset="0" stopColor="#e8b4a0" stopOpacity="0" />
          <stop offset="0.5" stopColor="#e8b4a0" stopOpacity="0.9" />
          <stop offset="1" stopColor="#e8b4a0" stopOpacity="0" />
        </linearGradient>
      </defs>
      <line x1="10" y1="10" x2="104" y2="10" stroke="url(#letter-rule)" strokeWidth="0.8" />
      <line x1="136" y1="10" x2="230" y2="10" stroke="url(#letter-rule)" strokeWidth="0.8" />
      <circle cx="100" cy="10" r="1.3" fill="#e8b4a0" />
      <circle cx="140" cy="10" r="1.3" fill="#e8b4a0" />
      <path
        d="M120 16.5 C112 11 110.5 7.5 112.5 5 C114.5 2.6 118 3.2 120 6 C122 3.2 125.5 2.6 127.5 5 C129.5 7.5 128 11 120 16.5 Z"
        fill="#d94a5f"
      />
    </svg>
  )
}

export default function SorryLetter({ height }) {
  let step = 0
  const delay = () => ({ animationDelay: `${1.2 + step++ * 1.3}s` })
  return (
    <div className="letter" style={{ '--h': `${height}px` }}>
      <div className="letter-card">
        <span className="corner tl" /><span className="corner tr" />
        <span className="corner bl" /><span className="corner br" />

        <h1 className="letter-title reveal" style={delay()}>{TITLE}</h1>
        <div className="reveal" style={delay()}><Divider /></div>

        {LINES.map((text, i) => (
          <p key={i} className="letter-body reveal" style={delay()}>{text}</p>
        ))}

        <p className="letter-close reveal" style={delay()}>{SIGN_OFF}</p>
        <p className="letter-sign reveal" style={delay()}>{SIGNATURE}</p>
      </div>
    </div>
  )
}
