import { useId } from "react"

/** Instrument Serif 400 italic "phir" glyph outlines (300-unit scale at baseline 38,335). */
function PhirGlyphOutlines() {
  return (
    <g style={{ pointerEvents: "none", userSelect: "none" }}>
      <path
        transform="translate(38.0000 335) scale(0.3000000 -0.3000000)"
        d="M-76 -205Q-89 -205 -89 -194Q-89 -184 -73 -182L-59 -180Q-39 -177 -29.5 -168.5Q-20 -160 -15 -138L118 436Q120 444 115.5 448.5Q111 453 103 448Q93 443 84.0 437.5Q75 432 66 426Q57 420 51.0 422.5Q45 425 45 432Q45 439 55 446Q83 465 113 479Q130 487 134 505L147 562Q152 583 173 583H191Q203 583 209.0 576.0Q215 569 212 556L205 527Q202 510 218 513Q241 516 262 516Q336 516 383.0 474.0Q430 432 430 345Q430 277 405.0 213.5Q380 150 339.0 100.0Q298 50 249.0 20.5Q200 -9 151 -9Q124 -9 100 2Q85 9 82 -6L52 -138Q47 -160 52.5 -167.0Q58 -174 77 -177L103 -181Q121 -184 121 -193Q121 -205 104 -205ZM110 115Q92 16 153 16Q188 16 224.0 45.5Q260 75 291.0 124.5Q322 174 341.0 236.0Q360 298 360 363Q360 430 331.0 459.5Q302 489 246 489Q196 489 189 455Z"
      />
      <path
        transform="translate(173.0000 335) scale(0.3000000 -0.3000000)"
        d="M322 -9Q286 -9 268.0 21.0Q250 51 266 114L343 404Q354 443 346.5 458.0Q339 473 325 473Q303 473 275.5 445.5Q248 418 218.5 370.5Q189 323 161.5 263.5Q134 204 111.0 138.5Q88 73 74 11Q71 0 60 0H18Q4 0 7 13L153 640Q158 658 153.5 665.0Q149 672 135 673L105 676Q90 677 92 689Q94 698 106 700Q142 706 170.0 714.5Q198 723 215 737Q223 743 230 743Q242 743 239 728L141 303Q140 296 144.0 295.0Q148 294 151 300Q191 382 227.0 429.0Q263 476 294.5 496.0Q326 516 352 516Q389 516 406.0 486.0Q423 456 406 394L330 104Q323 76 329.0 62.0Q335 48 351 48Q371 48 390.0 74.5Q409 101 431 175Q434 186 444 186Q452 186 453.5 180.0Q455 174 453 166Q434 98 412.0 59.5Q390 21 367.5 6.0Q345 -9 322 -9Z"
      />
      <path
        transform="translate(315.7969 335) scale(0.3000000 -0.3000000)"
        d="M204 605Q185 605 172.5 618.5Q160 632 160 651Q160 678 176.5 694.0Q193 710 214 710Q234 710 247.5 697.5Q261 685 261 665Q261 637 244.0 621.0Q227 605 204 605ZM122 -10Q89 -10 75.0 14.5Q61 39 74 95L148 412Q153 434 149.5 446.5Q146 459 131 459Q113 459 91.5 432.5Q70 406 43 332Q39 319 29 319Q14 319 21 337Q43 406 67.5 445.0Q92 484 117.0 500.0Q142 516 163 516Q198 516 212.0 491.5Q226 467 213 411L139 94Q134 72 137.5 59.5Q141 47 156 47Q174 47 195.5 73.5Q217 100 244 174Q248 187 258 187Q273 187 266 169Q245 101 219.5 61.5Q194 22 169.0 6.0Q144 -10 122 -10Z"
      />
      <path
        transform="translate(402.2031 335) scale(0.3000000 -0.3000000)"
        d="M64 0Q50 0 53 13L148 412Q153 434 149.5 446.5Q146 459 131 459Q113 459 91.5 432.5Q70 406 43 332Q39 319 29 319Q14 319 21 337Q43 406 67.5 445.0Q92 484 117.0 500.0Q142 516 163 516Q196 516 210.0 491.5Q224 467 211 411L200 364Q199 357 203.0 356.0Q207 355 210 361Q248 448 279.0 482.0Q310 516 350 516Q377 516 390.5 501.5Q404 487 404 462Q404 437 392.0 422.0Q380 407 361 407Q345 407 338.0 415.0Q331 423 327.5 433.5Q324 444 320.0 452.0Q316 460 307 460Q292 460 268.0 422.0Q244 384 216.5 319.5Q189 255 163.5 175.0Q138 95 119 11Q116 0 105 0Z"
      />
    </g>
  )
}

/** Hero base physical print layer (outlined Ice "phir" without baked circle, rim, or arcs). */
export function PhirHeroBasePrint({ className }: { className?: string }) {
  const uid = useId().replace(/[^a-zA-Z0-9_-]/g, "")
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 640 480"
      preserveAspectRatio="xMidYMid meet"
      className={className}
      style={{ pointerEvents: "none", userSelect: "none" }}
    >
      <defs>
        <filter id={`${uid}-shadow`} x="-15%" y="-25%" width="140%" height="160%">
          <feGaussianBlur stdDeviation="6" />
        </filter>
        <pattern
          id={`${uid}-engrave`}
          width="6"
          height="6"
          patternUnits="userSpaceOnUse"
          patternTransform="rotate(-12)"
        >
          <path d="M0 0 H6" fill="none" stroke="#07164D" strokeWidth="1" strokeOpacity="0.24" />
        </pattern>
        <clipPath id={`${uid}-wordclip`}>
          <PhirGlyphOutlines />
        </clipPath>
      </defs>

      <g transform="translate(0 14)" filter={`url(#${uid}-shadow)`} opacity="0.42" fill="#07164D">
        <PhirGlyphOutlines />
      </g>

      <g transform="translate(0 3)">
        <g fill="#DCE9FC" fillOpacity="0.82">
          <PhirGlyphOutlines />
        </g>
        <g clipPath={`url(#${uid}-wordclip)`}>
          <rect width="640" height="480" fill={`url(#${uid}-engrave)`} />
        </g>
      </g>
    </svg>
  )
}

/** Hero sampled print layer inside the rimless aperture (Butter glyph outlines sharing plate anchor). */
export function PhirHeroSamplePrint({ className }: { className?: string }) {
  const uid = useId().replace(/[^a-zA-Z0-9_-]/g, "")
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 640 480"
      preserveAspectRatio="xMidYMid meet"
      className={className}
      style={{ pointerEvents: "none", userSelect: "none" }}
    >
      <defs>
        <pattern
          id={`${uid}-engrave`}
          width="6"
          height="6"
          patternUnits="userSpaceOnUse"
          patternTransform="rotate(-12)"
        >
          <path d="M0 0 H6" fill="none" stroke="#07164D" strokeWidth="1" strokeOpacity="0.24" />
        </pattern>
        <clipPath id={`${uid}-wordclip`}>
          <PhirGlyphOutlines />
        </clipPath>
      </defs>

      <g transform="translate(0 3)">
        <g fill="#FFE066">
          <PhirGlyphOutlines />
        </g>
        <g clipPath={`url(#${uid}-wordclip)`}>
          <rect width="640" height="480" fill={`url(#${uid}-engrave)`} />
        </g>
      </g>
    </svg>
  )
}
