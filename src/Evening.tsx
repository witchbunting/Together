// A static vector scene. No remote fonts, animation loop or network requests.
export function Evening() {
  return (
    <svg
      className="evening"
      viewBox="0 0 460 690"
      preserveAspectRatio="xMidYMid slice"
      aria-hidden="true"
    >
      <defs>
        <linearGradient id="sky" x2="0" y2="1">
          <stop stopColor="#343771" />
          <stop offset=".37" stopColor="#777ac9" />
          <stop offset=".63" stopColor="#e99ba8" />
          <stop offset=".75" stopColor="#ffca95" />
          <stop offset="1" stopColor="#7973ad" />
        </linearGradient>
        <radialGradient id="halo">
          <stop stopColor="#ffe7bb" stopOpacity=".4" />
          <stop offset="1" stopColor="#ffe7bb" stopOpacity="0" />
        </radialGradient>
        <linearGradient id="water" x2="0" y2="1">
          <stop stopColor="#ffc698" />
          <stop offset="1" stopColor="#7165a4" />
        </linearGradient>
        <linearGradient id="tail">
          <stop stopColor="#292843" />
          <stop offset="1" stopColor="#444071" />
        </linearGradient>
      </defs>
      <rect width="460" height="690" fill="url(#sky)" />
      <circle cx="309" cy="242" r="144" fill="url(#halo)" />
      <circle cx="309" cy="242" r="45" fill="#fff3cf" />
      {Array.from({ length: 54 }, (_, i) => (
        <circle
          key={i}
          cx={(i * 127 + 7) % 458}
          cy={30 + ((i * i * 103 + 47) % 315)}
          r={i % 4 === 1 ? 1.5 : 0.85}
          opacity={0.26 + (i % 5) * 0.13}
          fill="#fff9e3"
        />
      ))}
      <g fill="#fff4d0">
        {[
          [90, 214],
          [216, 148],
          [401, 285],
          [154, 293],
          [364, 95],
        ].map(([x, y], i) => (
          <path
            key={x}
            transform={'translate(' + x + ' ' + y + ') scale(' + (i % 2 ? 0.62 : 1) + ')'}
            d="M0 -8 Q1 -1 6 0 Q1 1 0 8 Q-1 1 -6 0 Q-1 -1 0 -8"
          />
        ))}
      </g>
      <path d="M102 326 Q158 304 217 265" stroke="#fff4df" strokeWidth="1.3" opacity=".6" fill="none" />
      <circle cx="103" cy="326" r="2.2" fill="#fff5e2" />
      <g fill="#ffddcd" opacity=".34">
        <path d="M0 366 Q34 349 61 358 Q80 349 114 369 L0 371M247 339 Q298 329 313 331 Q342 311 366 320 Q400 300 460 309 V338" />
        <path d="M0 389 L185 392 L0 394 M276 361 L460 353 V360 M193 405 L460 396 V403" />
      </g>
      <path
        fill="#9780b0"
        d="M0 428 L53 410 L110 420 L135 411 L203 444 L269 421 L307 434 L385 401 L460 418 V545 H0"
      />
      <path fill="#70699e" d="M0 400 Q72 405 141 452 L228 473 L304 453 Q388 403 460 401 V530 H0" />
      <rect y="473" width="460" height="140" fill="url(#water)" />
      <path
        fill="#4c4b82"
        d="M0 426 Q62 423 138 470 L182 478 L0 488M460 426 Q410 434 373 454 Q357 466 296 478 L460 485"
      />
      <g fill="#ffe5b2" opacity=".8">
        {Array.from({ length: 18 }, (_, i) => (
          <rect
            key={i}
            x={232 + ((i * 27) % 82)}
            y={476 + i * 4.5}
            height="1.7"
            width={12 + ((i * 13) % 38)}
            rx="1"
          />
        ))}
      </g>
      <path
        fill="#34345e"
        d="M0 450 L52 470 L56 476 L96 480 L139 505 L0 510 M460 448 Q427 461 409 485 L339 499 L460 505"
      />
      <g fill="#2e3057">
        {Array.from({ length: 19 }, (_, i) => {
          const x = i < 10 ? i * 12 : 347 + (i - 10) * 14,
            y = 500 - ((i * 19) % 37) - Math.abs(x - 220) * 0.06
          return (
            <g key={i}>
              <rect x={x} y={y} width="15" height="70" />
              <rect x={x + 5} y={y + 8} width="3" height="4" fill="#ffcf90" />
              {i % 3 === 0 && <rect x={x + 5} y={y + 17} width="3" height="4" fill="#fbad81" />}
            </g>
          )
        })}
      </g>
      <path fill="#242647" d="M0 504 Q54 493 127 520 T251 545 Q349 489 460 493 V690 H0" />
      <g fill="#ffcd94" opacity=".85">
        {Array.from({ length: 24 }, (_, i) => (
          <circle key={i} cx={(i * 37) % 460} cy={531 + ((i * 11) % 37)} r={1 + (i % 3) * 0.45} />
        ))}
      </g>
      <path d="M0 596 L460 585 V690 H0" fill="#171b39" />
      <path d="M0 596 L460 585 V603 L0 615" fill="#525078" />
      <path
        d="M192 594 Q149 588 145 610 T109 629"
        fill="none"
        stroke="#353454"
        strokeWidth="16"
        strokeLinecap="round"
      />
      <path
        fill="url(#tail)"
        stroke="#615a82"
        strokeWidth="1.4"
        d="M148 594 Q140 554 163 524 Q146 509 154 466 L177 481 Q197 475 212 481 L233 466 Q240 508 222 525 Q245 559 237 595 Q187 601 148 594"
      />
      <path
        fill="#ebe2ec"
        d="M222 594 Q219 560 241 538 Q225 517 230 487 L252 501 Q270 496 285 501 L305 487 Q312 523 296 539 Q314 564 312 590 Q275 602 222 594"
      />
      <path
        fill="#c1b8d6"
        d="M230 487 L252 501 L242 520 L230 515 Z M305 487 L285 501 Q280 520 309 526 L307 501Z"
      />
      <path
        d="M291 588 Q343 581 349 602 T325 635"
        stroke="#ebe2ec"
        strokeWidth="14"
        fill="none"
        strokeLinecap="round"
      />
      <path
        d="M344 624 Q339 631 325 635"
        stroke="#c1b8d6"
        strokeWidth="14"
        fill="none"
        strokeLinecap="round"
      />
      <path
        d="M224 454 C209 441 194 434 202 424 Q211 415 224 429 Q236 415 245 424 C254 435 238 444 224 454"
        fill="#ffede0"
      />
    </svg>
  )
}
