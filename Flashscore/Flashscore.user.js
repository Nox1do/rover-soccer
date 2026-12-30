// ==UserScript==
// @name         Rs - Flashscore Soccer
// @namespace    http://tampermonkey.net/
// @version      1.4.14
// @description  Flashscore Soccer modular para Rover. Odds directas, metadata no bloqueante, aliases robustos, AH/Total FT .0/.5 y orden Rover AWAY/HOME fijo.
// @author       noeg
// @match        *://www.roversport.net/adm/es/index.php*
// @match        *://roversport.net/adm/es/index.php*
// @match        *://www.roversport.lol/adm/es/index.php*
// @match        *://roversport.lol/adm/es/index.php*
// @grant        GM_setValue
// @grant        GM_registerMenuCommand
// @grant        GM_getValue
// @grant        GM_xmlhttpRequest
// @connect      rover-flashscore-api.noogux.workers.dev
// @connect      global.flashscore.ninja
// @connect      global.ds.lsapp.eu
// @updateURL    https://raw.githubusercontent.com/Nox1do/rover-soccer/main/Flashscore/Flashscore.user.js
// @downloadURL  https://raw.githubusercontent.com/Nox1do/rover-soccer/main/Flashscore/Flashscore.user.js
// @homepageURL  https://github.com/Nox1do/rover-soccer/tree/main/Flashscore
// @run-at       document-start
// ==/UserScript==

(function () {
    'use strict';

    if (!/(^|\.)roversport\.(net|lol)$/i.test(location.hostname)) {
        return;
    }

    const FS = {
        VERSION: '1.4.14'
    };


    // ============================================================
    // [MOD 01 START] CONFIG / STATE
    // ============================================================

   FS.config = {
    FS_SIGN: 'SW9D1eZo',

    PROJECT_ID: 130,

    GEO_IP_CODE: 'DO',
    GEO_SUBDIVISION: 'DO01',

    TIME_ZONE: 'America/New_York',

    API_URL:
        'https://rover-flashscore-api.noogux.workers.dev',
  

    DAILY_CACHE_MS: 5 * 60 * 1000,

    BOOK_PRIORITY: [
        'bet365',
        '1xbet',
        'unibet',
        'william hill',
        'betfair',
        'bwin'
    ]
};

  // La credencial se conserva en el almacenamiento privado de Tampermonkey.
  const CLOUD_KEY_STORAGE = 'FS_CLOUD_API_KEY';
  GM_registerMenuCommand('Flashscore: configurar clave Cloudflare', () => {
      const input = prompt('Introduce la clave de Cloudflare. En blanco para eliminarla. Cancelar conserva la clave actual.');
      if (input === null) return;
      GM_setValue(CLOUD_KEY_STORAGE, input.trim());
      alert(input.trim() ? 'Clave guardada localmente.' : 'Clave eliminada localmente.');
  });

  FS.state = {
    updateBlocks: [],

    docHandlersBound: false,
    keyHandlersBound: false,

    currentSearchEvents: [],
    currentSearchDateKey: '',

    pendingDaily: new Map(),

    syncedRoverIDs: new Set(),
    pendingCloudSync: new Map(),

    pendingMetadataRefresh: new Map()
};

    // ============================================================
    // [MOD 01 END]
    // ============================================================



  // ============================================================
// [MOD 02 START] TEXTO / NORMALIZACION
// v1.4.1
// - Soporta aliases de nombres Flashscore ↔ Rover
// - LASK (Aut) ↔ Linzer Athletik Spor
// ============================================================

FS.text = {};

FS.text.cleanDisplayText = function (value) {
    let out = String(value ?? '');

    if (
        /&(?:#\d+|#x[\da-f]+|[a-z][\w]+);/i
            .test(out)
    ) {
        try {
            const decoder =
                document.createElement(
                    'textarea'
                );

            decoder.innerHTML = out;
            out = decoder.value;
        } catch (e) {}
    }

    if (/[ÃÂ]/.test(out)) {
        try {
            const chars =
                Array.from(out);

            if (
                chars.every(
                    ch =>
                        ch.charCodeAt(0) <=
                        255
                )
            ) {
                const bytes =
                    Uint8Array.from(
                        chars,
                        ch =>
                            ch.charCodeAt(0)
                    );

                const decoded =
                    new TextDecoder(
                        'utf-8',
                        { fatal: true }
                    ).decode(bytes);

                const badBefore =
                    (
                        out.match(
                            /[ÃÂ�]/g
                        ) || []
                    ).length;

                const badAfter =
                    (
                        decoded.match(
                            /[ÃÂ�]/g
                        ) || []
                    ).length;

                if (
                    badAfter <
                    badBefore
                ) {
                    out = decoded;
                }
            }
        } catch (e) {}
    }

    return out.normalize('NFC');
};


FS.text.normStr = function (value) {
    return FS.text
        .cleanDisplayText(value)
        .normalize('NFKC')
        .replace(/\u00A0/g, ' ')
        .replace(/\s+/g, ' ')
        .replace(/\s*@\s*/g, ' @ ')
        .trim();
};


FS.text.normalize = function (value) {
    return String(value ?? '')
        .normalize('NFD')
        .replace(
            /[\u0300-\u036f]/g,
            ''
        )
        .toLowerCase()
        .replace(/&/g, ' and ')
        .replace(
            /[^a-z0-9]+/g,
            ' '
        )
        .replace(/\s+/g, ' ')
        .trim();
};


/*
 * ============================================================
 * ALIASES DE EQUIPOS
 * ============================================================
 *
 * La clave y el valor deben estar ya normalizados.
 *
 * Podemos añadir aquí futuros casos donde Rover y Flashscore
 * usen nombres totalmente diferentes.
 */
FS.text.TEAM_ALIASES = {

    /*
     * Flashscore:
     * LASK (Aut)
     *
     * Rover:
     * Linzer Athletik Spor
     *
     * Nombre completo:
     * Linzer Athletik Sport Klub
     */
    'lask':
        'linzer athletik sport',

    'linzer athletik spor':
        'linzer athletik sport',

    'linzer athletik sport':
        'linzer athletik sport',

    'linzer athletik sport klub':
        'linzer athletik sport',
    'qpr':
    'queens park rangers',

    'queens park rangers':
    'queens park rangers',

    /*
     * Flashscore: PSG
     * Rover: Paris Saint-Germain
     */
    'psg':
        'paris saint germain',

    'paris sg':
        'paris saint germain',

    'paris st germain':
        'paris saint germain',

    'paris saint germain':
        'paris saint germain',

    'olympique de marseil':
        'marseille',

    'olympique de marseille':
        'marseille',

    'marseille':
        'marseille',

    // GNK Dinamo Zagreb (Rover) / Din. Zagreb (Flashscore)
    'gnk dinamo zagreb': 'dinamo zagreb',
    'din zagreb': 'dinamo zagreb',
    'dinamo zagreb': 'dinamo zagreb',

    // Stade Rennais FC (Rover) / Rennes (Flashscore)
    'stade rennais': 'rennes',
    'rennes': 'rennes',

    // FC Viktoria Plze (Rover) / Plzen (Flashscore)
    'viktoria plze': 'plzen',
    'viktoria plzen': 'plzen',
    'plzen': 'plzen',

    // Wolverhampton Wander (Rover) / Wolves (Flashscore)
    'wolverhampton wander': 'wolverhampton wanderers',
    'wolverhampton wanderers': 'wolverhampton wanderers',
    'wolverhampton': 'wolverhampton wanderers',
    'wolves': 'wolverhampton wanderers',

    // FC København (Rover) / FC Copenhagen (Flashscore)
    'københavn': 'copenhagen',

    // Heart of Midlothian (Rover) / Hearts (Flashscore)
    'heart of midlothian': 'hearts',

    // Kuopion Palloseura (Rover) / KuPS (Flashscore)
    'kuopion palloseura': 'kups',

    // FC Nordsjælland (Rover) / Nordsjaelland (Flashscore)
    'nordsjælland': 'nordsjaelland',

    // Sint-Truidense VV (Rover) / St. Truiden (Flashscore)
    'sint truidense vv': 'st truiden'
};


/*
 * Convierte cualquier nombre a una forma comparable.
 *
 * Ejemplos:
 *
 * Bodo/Glimt (Nor)
 * -> bodo glimt
 *
 * FC Andorra
 * -> andorra
 *
 * LASK (Aut)
 * -> linzer athletik sport
 *
 * Linzer Athletik Spor
 * -> linzer athletik sport
 */
FS.text.teamKey = function (value) {
    let out =
        FS.text.normStr(value);

    /*
     * Eliminar sufijo de país:
     *
     * (Nor)
     * (Ned)
     * (Aut)
     * (Ita)
     */
    out = out.replace(
        /\s*\([A-Za-z]{2,4}\)\s*$/g,
        ''
    );

    out = out
        .normalize('NFD')
        .replace(
            /[\u0300-\u036f]/g,
            ''
        )

        /*
         * Bodo/Glimt
         * -> Bodo Glimt
         *
         * Linzer-Athletik
         * -> Linzer Athletik
         */
        .replace(
            /[\/\\_-]+/g,
            ' '
        )

        .replace(
            /[.,'’]/g,
            ''
        )

        .replace(
            /\bfootball club\b/ig,
            'fc'
        )

        .replace(
            /\bfutbol club\b/ig,
            'fc'
        )

        .replace(
            /\bsoccer club\b/ig,
            'sc'
        )

        /*
         * FC Andorra -> Andorra
         * Celtic FC -> Celtic
         */
        .replace(
            /^(FC|CF|SC)\s+/i,
            ''
        )

        .replace(
            /\s+(FC|CF|SC)$/i,
            ''
        )

        .replace(/\s+/g, ' ')
        .trim()
        .toLowerCase();


    /*
     * Aplicar alias DESPUÉS de la normalización.
     */
    if (
        FS.text.TEAM_ALIASES[out]
    ) {
        out =
            FS.text.TEAM_ALIASES[out];
    }

    return out;
};


FS.text.normalizeBookName = function (value) {
    return String(value ?? '')
        .trim()
        .toLowerCase();
};


FS.text.escapeHtml = function (value) {
    return String(value ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#039;');
};

// ============================================================
// [MOD 02 END]
// ============================================================



    // ============================================================
    // [MOD 03 START] ROVER FECHA / HORA / EQUIPOS
    // ============================================================

    FS.rover = {};

    FS.rover.getHeaderLine = function () {
        for (const td of document.querySelectorAll('td')) {
            const text = (td.innerText || '').trim();

            if (text.startsWith('EDITANDO:')) {
                return text.replace(/\s+/g, ' ');
            }
        }

        return '';
    };

    FS.rover.getDateTime = function () {
        const clean = FS.rover.getHeaderLine();

        if (!clean) {
            return null;
        }

        const match = clean.match(
            /EDITANDO:\s*\S+\s+(\d{2}\/\d{2}\/\d{4})\s+(\d{1,2}:\d{2}\s*(?:AM|PM))/i
        );

        if (!match) {
            return null;
        }

        const dateFull = match[1];

        const time = match[2]
            .toUpperCase()
            .replace(/\s+/g, ' ')
            .trim();

        const [dd, mm, yyyy] = dateFull.split('/');

        return {
            raw: `${time} ${dateFull}`,

            time,

            dateFull,

            dateShort:
                `${dd}/${mm}/${String(yyyy).slice(-2)}`,

            dateKey:
                `${yyyy}-${mm}-${dd}`
        };
    };

    FS.rover.getTeams = function () {
        const clean = FS.rover.getHeaderLine();

        if (!clean) {
            return [];
        }

        const match = clean.match(
            /\d{1,2}:\d{2}\s*(?:AM|PM)\s+(.+?)(?:\s*-\s*\d+)?\s*$/i
        );

        if (!match) {
            return [];
        }

        return match[1]
            .split(/\s+vs\.?\s+/i)
            .map(value => FS.text.normStr(value))
            .filter(Boolean)
            .slice(0, 2);
    };

    /*
     * 01:00 PM === 1:00 PM
     */
    FS.rover.normTime = function (value) {
        const text = String(value || '')
            .toUpperCase()
            .replace(/\./g, '')
            .replace(/\s+/g, ' ')
            .trim();

        const match = text.match(
            /^(\d{1,2}):(\d{2})\s*(AM|PM)$/
        );

        if (!match) {
            return text;
        }

        return (
            `${Number(match[1])}:` +
            `${match[2]} ` +
            `${match[3]}`
        );
    };

    // ============================================================
    // [MOD 03 END]
    // ============================================================



    // ============================================================
    // [MOD 04 START] FECHAS / TIMEZONE
    // ============================================================

    FS.date = {};

    FS.date.getDateKey = function (date) {
        if (
            !(date instanceof Date) ||
            Number.isNaN(date.getTime())
        ) {
            return null;
        }

        const parts =
            new Intl.DateTimeFormat(
                'en-CA',
                {
                    timeZone: FS.config.TIME_ZONE,
                    year: 'numeric',
                    month: '2-digit',
                    day: '2-digit'
                }
            ).formatToParts(date);

        const map = {};

        for (const part of parts) {
            if (part.type !== 'literal') {
                map[part.type] = part.value;
            }
        }

        return (
            `${map.year}-` +
            `${map.month}-` +
            `${map.day}`
        );
    };

    /*
     * Derivar la fecha desde el timestamp original UTC de Flashscore.
     * Los vínculos creados antes de v1.4.4 pueden contener dateKey
     * guardado en America/Santo_Domingo. No reescribir su identidad.
     */
    FS.date.resolveLinkDateKey = function (link) {
        const timestamp = Number(link?.timestamp);

        if (
            Number.isFinite(timestamp) &&
            timestamp > 0
        ) {
            const key = FS.date.getDateKey(
                new Date(timestamp * 1000)
            );

            if (key) {
                return key;
            }
        }

        return String(link?.dateKey || '');
    };

    FS.date.dateKeyToUTC = function (dateKey) {
        const [y, m, d] =
            String(dateKey)
                .split('-')
                .map(Number);

        return Date.UTC(
            y,
            m - 1,
            d
        );
    };

    FS.date.getDayOffset = function (dateKey) {
        const todayKey =
            FS.date.getDateKey(
                new Date()
            );

        return Math.round(
            (
                FS.date.dateKeyToUTC(dateKey) -
                FS.date.dateKeyToUTC(todayKey)
            ) /
            86400000
        );
    };

    FS.date.formatEventTime = function (timestamp) {
        const date =
            new Date(
                Number(timestamp) * 1000
            );

        if (Number.isNaN(date.getTime())) {
            return '';
        }

        return date.toLocaleTimeString(
            'en-US',
            {
                timeZone:
                    FS.config.TIME_ZONE,

                hour:
                    'numeric',

                minute:
                    '2-digit',

                hour12:
                    true
            }
        );
    };

    FS.date.formatShortDate = function (dateKey) {
        const [y, m, d] =
            String(dateKey)
                .split('-');

        if (!y || !m || !d) {
            return '';
        }

        return (
            `${d}/${m}/` +
            `${String(y).slice(-2)}`
        );
    };

    // ============================================================
    // [MOD 04 END]
    // ============================================================



    // ============================================================
    // [MOD 05 START] WHITELIST DE LIGAS
    // ============================================================

    FS.leagues = {};

    FS.leagues.canonicalCountry = function (country) {
        const c =
            FS.text.normalize(country);

        const aliases = {
            'united states': 'usa',
            'united states of america': 'usa',

            'uefa': 'europe',

            'conmebol': 'south america',

            'concacaf': 'north central america',
            'north and central america': 'north central america',
            'north central america': 'north central america',

            'fifa': 'world',
            'international': 'world'
        };

        return aliases[c] || c;
    };

    FS.leagues.RULES = [
        {
            canonical:
                'Argentina - Primera Division',
            country:
                'argentina',
            patterns: [
                /^liga profesional$/,
                /^liga profesional apertura$/,
                /^liga profesional clausura$/,
                /^liga profesional de futbol$/,
                /^primera division$/,
                /^primera division apertura$/,
                /^primera division clausura$/
            ]
        },

        {
            canonical:
                'Brazil - Serie A',
            country:
                'brazil',
            patterns: [
                /^serie a$/,
                /^serie a betano$/,
                /^brasileirao$/,
                /^brasileirao serie a$/
            ]
        },

        {
            canonical:
                'CONCACAF - Central America Cup',
            country:
                'north central america',
            patterns: [
                /^central american cup.*$/,
                /^central america cup.*$/,
                /^concacaf central american cup.*$/
            ]
        },

        {
            canonical:
                'CONCACAF - Champions Cup',
            country:
                'north central america',
            patterns: [
                /^champions cup.*$/,
                /^concacaf champions cup.*$/,
                /^concacaf champions league.*$/
            ]
        },

        {
            canonical:
                'CONCACAF - Gold Cup',
            country:
                'north central america',
            patterns: [
                /^gold cup.*$/,
                /^concacaf gold cup.*$/
            ]
        },

        {
            canonical:
                'CONCACAF - Nations League',
            country:
                'north central america',
            patterns: [
                /^nations league.*$/,
                /^concacaf nations league.*$/
            ]
        },

        {
            canonical:
                'CONMEBOL - Copa America',
            country:
                'south america',
            patterns: [
                /^copa america.*$/
            ]
        },

        {
            canonical:
                'CONMEBOL - Copa Libertadores',
            country:
                'south america',
            patterns: [
                /^copa libertadores.*$/,
                /^libertadores.*$/
            ]
        },

        {
            canonical:
                'CONMEBOL - Copa Sudamerica',
            country:
                'south america',
            patterns: [
                /^copa sudamericana.*$/,
                /^sudamericana.*$/
            ]
        },

        {
            canonical:
                'CONMEBOL - Nations League',
            country:
                'south america',
            patterns: [
                /^conmebol nations league.*$/
            ]
        },

        {
            canonical:
                'Chile - Primera Division',
            country:
                'chile',
            patterns: [
                /^liga de primera$/,
                /^primera division$/,
                /^primera division apertura$/,
                /^primera division clausura$/
            ]
        },

        {
            canonical:
                'Colombia - Primera A',
            country:
                'colombia',
            patterns: [
                /^primera a$/,
                /^primera a apertura$/,
                /^primera a clausura$/,
                /^primera a (?:apertura|clausura) (?:quadrangular|play offs|playoffs)$/
            ]
        },

        {
            canonical:
                'Costa Rica - Primera Division',
            country:
                'costa rica',
            patterns: [
                /^primera division$/,
                /^primera division apertura$/,
                /^primera division clausura$/,
                /^primera division (?:apertura|clausura) (?:play offs|playoffs)$/,
                /^primera division (?:apertura|clausura) final(?: final)?$/
            ]
        },

        {
            canonical:
                'England - Championship',
            country:
                'england',
            patterns: [
                /^championship$/
            ]
        },

        {
            canonical:
                'England - Premier League',
            country:
                'england',
            patterns: [
                /^premier league$/
            ]
        },

        {
            canonical:
                'FIFA - Club World Cup',
            country:
                'world',
            patterns: [
                /^club world cup$/,
                /^fifa club world cup$/
            ]
        },

        {
            canonical:
                'FIFA - World Cup',
            country:
                'world',
            patterns: [
                /^world cup$/,
                /^fifa world cup$/
            ]
        },

        {
            canonical:
                'FIFA - World Cup Qualifiers',
            country:
                'world',
            patterns: [
                /^world cup qualification.*$/,
                /^world cup qualifiers.*$/,
                /^world championship qualification.*$/
            ]
        },

        {
            canonical:
                'France - Coupe de France',
            country:
                'france',
            patterns: [
                /^coupe de france$/
            ]
        },

        {
            canonical:
                'France - Ligue 1',
            country:
                'france',
            patterns: [
                /^ligue 1$/
            ]
        },

        {
            canonical:
                'Germany - Bundesliga',
            country:
                'germany',
            patterns: [
                /^bundesliga$/
            ]
        },

        {
            canonical:
                'Germany - DFB Pokal',
            country:
                'germany',
            patterns: [
                /^dfb pokal$/
            ]
        },

        {
            canonical:
                'International - Friendlies',
            country:
                'world',
            patterns: [
                /^friendly international$/,
                /^international friendly$/,
                /^friendly internationals$/,
                /^friendlies$/
            ]
        },

        {
            canonical:
                'Italy - Serie A',
            country:
                'italy',
            patterns: [
                /^serie a$/
            ]
        },

        {
            canonical:
                'Mexico - Liga MX',
            country:
                'mexico',
            patterns: [
                /^liga mx$/,
                /^liga mx apertura$/,
                /^liga mx clausura$/,
                /^liga mx (?:apertura|clausura) (?:play offs|playoffs|play in|playin)(?: (?:quarter finals|quarterfinals|semi finals|semifinals|final|finals|round of 16|1 8 finals|1 16 finals))?$/
            ]
        },

        {
            canonical:
                'Portugal - Primeira Liga',
            country:
                'portugal',
            patterns: [
                /^liga portugal$/,
                /^primeira liga$/,
                /^liga portugal betclic$/
            ]
        },

        {
            canonical:
                'Spain - Copa del Rey',
            country:
                'spain',
            patterns: [
                /^copa del rey$/
            ]
        },

        {
            canonical:
                'Spain - La Liga',
            country:
                'spain',
            patterns: [
                /^laliga$/,
                /^la liga$/,
                /^laliga ea sports$/
            ]
        },

        {
            canonical:
                'Spain - La Liga 2',
            country:
                'spain',
            patterns: [
                /^laliga2$/,
                /^la liga 2$/,
                /^laliga hyermotion$/,
                /^segunda division$/
            ]
        },

        {
    canonical:
        'UEFA - Champions League',
    country:
        'europe',
    patterns: [
        /^champions league$/,
        /^champions league league phase$/,
        /^uefa champions league$/,
        /^uefa champions league league phase$/,
        /^champions league qualification.*$/,
        /^uefa champions league qualification.*$/
    ]
 },

        {
            canonical:
                'UEFA - Europa League',
            country:
                'europe',
            patterns: [
           /^europa league$/,
           /^europa league league phase$/,
           /^uefa europa league$/,
           /^uefa europa league league phase$/,
           /^europa league qualification.*$/,
           /^uefa europa league qualification.*$/
            ]
        },

        {
            canonical:
                'UEFA - Conference League',
            country:
                'europe',
            patterns: [
                /^conference league$/,
                /^conference league league phase$/,
                /^uefa conference league$/,
                /^uefa conference league league phase$/
            ]
        },

        {
            canonical:
                'UEFA - European Championship',
            country:
                'europe',
            patterns: [
                /^euro$/,
                /^european championship$/,
                /^uefa european championship$/
            ]
        },

        {
            canonical:
                'UEFA - European Championship Qualifiers',
            country:
                'europe',
            patterns: [
                /^euro qualification.*$/,
                /^euro qualifiers.*$/,
                /^european championship qualification.*$/,
                /^european championship qualifiers.*$/
            ]
        },

        {
            canonical:
                'UEFA - Nations League',
            country:
                'europe',
            patterns: [
                /^nations league.*$/,
                /^uefa nations league.*$/
            ]
        },

        {
            canonical:
                'USA - Major League Soccer',
            country:
                'usa',
            patterns: [
                /^mls$/,
                /^mls play offs(?: .*)?$/,
                /^mls playoffs(?: .*)?$/,
                /^major league soccer$/
            ]
        }
    ];

    FS.leagues.match = function (country, league) {
        const c =
            FS.leagues.canonicalCountry(
                country
            );

        const l =
            FS.text.normalize(
                league
            );

        for (const rule of FS.leagues.RULES) {
            if (rule.country !== c) {
                continue;
            }

            if (
                rule.patterns.some(
                    regex => regex.test(l)
                )
            ) {
                return rule.canonical;
            }
        }

        return null;
    };

    FS.leagues.isYouthTeam = function (name) {
        const n =
            FS.text.normalize(name);

        return (
            /\bu\s?(?:16|17|18|19|20|21|22|23)\b/.test(n) ||
            /\bunder\s?(?:16|17|18|19|20|21|22|23)\b/.test(n) ||
            /\breserves?\b/.test(n)
        );
    };

    FS.leagues.isWomenTeam = function (name) {
        const n =
            FS.text.normalize(name);

        return (
            /\bwomen\b/.test(n) ||
            /\bwoman\b/.test(n) ||
            /\bfemenin/.test(n)
        );
    };

    FS.leagues.shouldRejectEvent = function (event) {
        const tournament =
            FS.text.normalize(
                event.flashTournamentRaw
            );

        if (
            /\bwomen\b/.test(tournament) ||
            /\bu21\b/.test(tournament) ||
            /\bu20\b/.test(tournament) ||
            /\bu19\b/.test(tournament) ||
            /\bu18\b/.test(tournament) ||
            /\bu17\b/.test(tournament) ||
            /\bu23\b/.test(tournament) ||
            /\bnext pro\b/.test(tournament) ||
            /\bpremier league 2\b/.test(tournament)
        ) {
            return true;
        }

        if (
            event.canonicalLeague ===
            'International - Friendlies'
        ) {
            if (
                FS.leagues.isYouthTeam(event.home) ||
                FS.leagues.isYouthTeam(event.away) ||
                FS.leagues.isWomenTeam(event.home) ||
                FS.leagues.isWomenTeam(event.away)
            ) {
                return true;
            }
        }

        return false;
    };

    // ============================================================
    // [MOD 05 END]
    // ============================================================



    // ============================================================
    // [MOD 06 START] HTTP / FEED DIARIO FLASHSCORE
    // ============================================================

    FS.daily = {};

    FS.daily.request = function ({
        url,
        headers = {}
    }) {
        return new Promise(
            (resolve, reject) => {
                GM_xmlhttpRequest({
                    method: 'GET',

                    url,

                    headers,

                    timeout: 20000,

                    onload(response) {
                        if (
                            response.status >= 200 &&
                            response.status < 300
                        ) {
                            resolve(response);
                        } else {
                            reject(
                                new Error(
                                    `HTTP ${response.status}`
                                )
                            );
                        }
                    },

                    onerror() {
                        reject(
                            new Error(
                                'Error de red'
                            )
                        );
                    },

                    ontimeout() {
                        reject(
                            new Error(
                                'Timeout'
                            )
                        );
                    }
                });
            }
        );
    };

    FS.daily.parseBlock = function (block) {
        const obj = {};

        for (
            const part of
            String(block).split('¬')
        ) {
            const pos =
                part.indexOf('÷');

            if (pos < 0) {
                continue;
            }

            const key =
                part
                    .slice(0, pos)
                    .replace(
                        /^[^A-Z0-9]+/,
                        ''
                    )
                    .trim();

            const value =
                part.slice(
                    pos + 1
                );

            if (key) {
                obj[key] = value;
            }
        }

        return obj;
    };

    FS.daily.parseTournamentHeader = function (value) {
        const raw =
            String(value ?? '')
                .trim();

        if (!raw) {
            return {
                raw: '',
                country: '',
                league: ''
            };
        }

        const colon =
            raw.indexOf(':');

        if (colon >= 0) {
            return {
                raw,

                country:
                    raw
                        .slice(0, colon)
                        .trim(),

                league:
                    raw
                        .slice(colon + 1)
                        .trim()
            };
        }

        return {
            raw,
            country: '',
            league: raw
        };
    };

    FS.daily.cacheKey = function (dateKey) {
        return `fs_daily_ny_v7_${dateKey}`;
    };

    FS.daily.getCached = function (dateKey) {
        try {
            const pack =
                GM_getValue(
                    FS.daily.cacheKey(
                        dateKey
                    ),
                    null
                );

            if (
                !pack ||
                !Array.isArray(
                    pack.events
                )
            ) {
                return null;
            }

            if (
                Date.now() -
                Number(pack.ts || 0) >
                FS.config.DAILY_CACHE_MS
            ) {
                return null;
            }

            return pack.events;

        } catch (e) {
            return null;
        }
    };

    FS.daily.saveCache = function (
        dateKey,
        events
    ) {
        try {
            GM_setValue(
                FS.daily.cacheKey(
                    dateKey
                ),
                {
                    ts: Date.now(),
                    dateKey,
                    events
                }
            );
        } catch (e) {}
    };

    /*
     * IMPORTANTE:
     *
     * No usamos solamente el feed de "hoy".
     *
     * Para una fecha Rover consultamos:
     *
     *     day - 1
     *     day
     *     day + 1
     *
     * Después filtramos por la fecha REAL en
     * America/New_York (DST automático; independiente de la PC).
     */
    FS.daily.fetchEvents = async function (
        dateKey,
        force = false
    ) {
        if (!dateKey) {
            throw new Error(
                'Fecha Rover no disponible'
            );
        }

        if (!force) {
            const cached =
                FS.daily.getCached(
                    dateKey
                );

            if (cached) {
                return cached;
            }
        }

        if (
            FS.state.pendingDaily.has(
                dateKey
            )
        ) {
            return FS.state.pendingDaily.get(
                dateKey
            );
        }

        const promise =
            (async () => {
                const baseDay =
                    FS.date.getDayOffset(
                        dateKey
                    );

                const feedDays = [
                    baseDay - 1,
                    baseDay,
                    baseDay + 1
                ];

                console.log(
                    `[FS] Calendario ${dateKey} | feeds=${feedDays.join(',')}`
                );

                const allEvents =
                    new Map();

                for (const feedDay of feedDays) {
                    const url =
                        'https://global.flashscore.ninja/2/x/feed/' +
                        `f_1_${feedDay}_3_en_1`;

                    try {
                        const response =
                            await FS.daily.request({
                                url,

                                headers: {
                                    'x-fsign':
                                        FS.config.FS_SIGN,

                                    'Accept':
                                        '*/*'
                                }
                            });

                        const blocks =
                            String(
                                response.responseText
                            ).split('~');

                        let currentTournament = {
                            raw: '',
                            country: '',
                            league: ''
                        };

                        for (const rawBlock of blocks) {
                            const fields =
                                FS.daily.parseBlock(
                                    rawBlock
                                );

                            if (fields.ZA) {
                                currentTournament =
                                    FS.daily.parseTournamentHeader(
                                        fields.ZA
                                    );
                            }

                            if (!fields.AA) {
                                continue;
                            }

                            const tournament =
                                fields.ZA
                                    ? FS.daily.parseTournamentHeader(
                                        fields.ZA
                                    )
                                    : currentTournament;

                            const canonicalLeague =
                                FS.leagues.match(
                                    tournament.country,
                                    tournament.league
                                );

                            if (!canonicalLeague) {
                                continue;
                            }

                            const timestamp =
                                Number(fields.AD);

                            if (
                                !Number.isFinite(
                                    timestamp
                                )
                            ) {
                                continue;
                            }

                            const eventDateKey =
                                FS.date.getDateKey(
                                    new Date(
                                        timestamp * 1000
                                    )
                                );

                            if (
                                eventDateKey !==
                                dateKey
                            ) {
                                continue;
                            }

                            const event = {
                                eventId:
                                    String(
                                        fields.AA || ''
                                    ),

                                canonicalLeague,

                                flashTournamentRaw:
                                    tournament.raw,

                                home:
                                    FS.text.cleanDisplayText(
                                        fields.AE || ''
                                    ),

                                away:
                                    FS.text.cleanDisplayText(
                                        fields.AF || ''
                                    ),

                                /*
                                 * IDs correctos para Odds.
                                 */
                                homeId:
                                    String(
                                        fields.JA ||
                                        fields.AU ||
                                        ''
                                    ),

                                awayId:
                                    String(
                                        fields.JB ||
                                        fields.AV ||
                                        ''
                                    ),

                                timestamp,

                                dateKey:
                                    eventDateKey,

                                feedDay
                            };

                            if (
                                !event.eventId ||
                                !event.home ||
                                !event.away
                            ) {
                                continue;
                            }

                            if (
                                FS.leagues.shouldRejectEvent(
                                    event
                                )
                            ) {
                                continue;
                            }

                            /*
                             * Deduplicación.
                             */
                            allEvents.set(
                                event.eventId,
                                event
                            );
                        }

                    } catch (error) {
                        console.warn(
                            `[FS] Falló feed day=${feedDay}:`,
                            error.message ||
                            error
                        );
                    }
                }

                const events =
                    [
                        ...allEvents.values()
                    ];

                events.sort(
                    (a, b) =>
                        a.timestamp -
                        b.timestamp
                );

                FS.daily.saveCache(
                    dateKey,
                    events
                );

                console.log(
                    `[FS] Eventos válidos ${dateKey}: ${events.length}`
                );

                return events;
            })();

        FS.state.pendingDaily.set(
            dateKey,
            promise
        );

        try {
            return await promise;

        } finally {
            FS.state.pendingDaily.delete(
                dateKey
            );
        }
    };

    // ============================================================
    // [MOD 06 END]
    // ============================================================



    // ============================================================
    // [MOD 07 START] ODDS / BOOKMAKERS
    // ============================================================

    FS.odds = {};

    FS.odds.decimalToUS = function (decimal) {
        const d =
            Number(decimal);

        if (
            !Number.isFinite(d) ||
            d <= 1
        ) {
            return null;
        }

        const us =
            d >= 2
                ? Math.round(
                    (d - 1) * 100
                )
                : Math.round(
                    -100 / (d - 1)
                );

        return us > 0
            ? `+${us}`
            : String(us);
    };

    FS.odds.cleanZero = function (value) {
        const n = Number(value);

        return Object.is(n, -0)
            ? 0
            : n;
    };

    FS.odds.isHalfLine = function (value) {
        const n =
            Number(value);

        if (!Number.isFinite(n)) {
            return false;
        }

        return (
            Math.abs(
                n * 2 -
                Math.round(n * 2)
            ) <
            1e-9
        );
    };

    FS.odds.calculateBalance = function (
        decimalA,
        decimalB
    ) {
        const a =
            Number(decimalA);

        const b =
            Number(decimalB);

        if (
            !Number.isFinite(a) ||
            !Number.isFinite(b) ||
            a <= 1 ||
            b <= 1
        ) {
            return null;
        }

        const pA = 1 / a;
        const pB = 1 / b;

        const total =
            pA + pB;

        const fairA =
            pA / total;

        const fairB =
            pB / total;

        return {
            fairA,
            fairB,

            fairAPct:
                +(fairA * 100)
                    .toFixed(2),

            fairBPct:
                +(fairB * 100)
                    .toFixed(2),

            distance5050:
                Math.abs(
                    fairA - 0.5
                )
        };
    };

    /*
     * NO CACHE.
     *
     * Cada Update hace request fresco.
     */
    FS.odds.fetchRoot = async function (eventId) {
        const url =
            'https://global.ds.lsapp.eu/odds/pq_graphql' +
            '?_hash=oce' +
            `&eventId=${encodeURIComponent(eventId)}` +
            `&projectId=${FS.config.PROJECT_ID}` +
            `&geoIpCode=${FS.config.GEO_IP_CODE}` +
            `&geoIpSubdivisionCode=${FS.config.GEO_SUBDIVISION}` +
            `&_=${Date.now()}`;

        const response =
            await FS.daily.request({
                url
            });

        let json;

        try {
            json =
                JSON.parse(
                    response.responseText
                );

        } catch (e) {
            throw new Error(
                'JSON Odds inválido'
            );
        }

        const root =
            json?.data
                ?.findOddsByEventId;

        if (!root) {
            throw new Error(
                'findOddsByEventId vacío'
            );
        }

        return root;
    };

    FS.odds.getBookmakers = function (root) {
        const books =
            (
                root?.settings
                    ?.bookmakers ||
                []
            )
                .map(entry => ({
                    id:
                        entry
                            .bookmaker
                            ?.id,

                    name:
                        entry
                            .bookmaker
                            ?.name ||
                        ''
                }))
                .filter(book =>
                    book.id != null &&
                    FS.config.BOOK_PRIORITY.includes(
                        FS.text.normalizeBookName(
                            book.name
                        )
                    )
                );

        books.sort(
            (a, b) =>
                FS.config.BOOK_PRIORITY.indexOf(
                    FS.text.normalizeBookName(
                        a.name
                    )
                ) -
                FS.config.BOOK_PRIORITY.indexOf(
                    FS.text.normalizeBookName(
                        b.name
                    )
                )
        );

        return books;
    };

    FS.odds.findMarket = function (
        root,
        bookmakerId,
        bettingType
    ) {
        return (
            root?.odds?.find(
                market =>
                    Number(
                        market.bookmakerId
                    ) ===
                        Number(
                            bookmakerId
                        ) &&
                    market.bettingType ===
                        bettingType &&
                    market.bettingScope ===
                        'FULL_TIME'
            ) ||
            null
        );
    };

    // ============================================================
    // [MOD 07 END]
    // ============================================================



    // ============================================================
    // [MOD 08 START] MAIN TOTAL / ASIAN HANDICAP
    // ============================================================

    FS.market = {};

    // ---------------- TOTAL ----------------

    FS.market.buildTotalLines = function (market) {
        const map =
            new Map();

        for (
            const item of
            market?.odds || []
        ) {
            if (!item.active) {
                continue;
            }

            const line =
                Number(
                    item
                        .handicap
                        ?.value
                );

            if (
                !Number.isFinite(
                    line
                )
            ) {
                continue;
            }

            const selection =
                String(
                    item.selection || ''
                )
                    .trim()
                    .toUpperCase();

            if (!map.has(line)) {
                map.set(
                    line,
                    {
                        line,

                        overDecimal: null,
                        overUS: null,

                        underDecimal: null,
                        underUS: null
                    }
                );
            }

            const row =
                map.get(line);

            if (selection === 'OVER') {
                row.overDecimal =
                    Number(
                        item.value
                    );

                row.overUS =
                    FS.odds.decimalToUS(
                        item.value
                    );
            }

            if (selection === 'UNDER') {
                row.underDecimal =
                    Number(
                        item.value
                    );

                row.underUS =
                    FS.odds.decimalToUS(
                        item.value
                    );
            }
        }

        return [
            ...map.values()
        ]
            .filter(row =>
                Number.isFinite(
                    row.overDecimal
                ) &&
                Number.isFinite(
                    row.underDecimal
                )
            )
            .map(row => {
                const balance =
                    FS.odds.calculateBalance(
                        row.overDecimal,
                        row.underDecimal
                    );

                return {
                    ...row,

                    distance5050:
                        balance
                            ?.distance5050 ??
                        Infinity
                };
            });
    };

    FS.market.findRealTotalMain = function (rows) {
        if (!rows.length) {
            return null;
        }

        return [...rows]
            .sort(
                (a, b) =>
                    a.distance5050 -
                    b.distance5050
            )[0];
    };

    FS.market.findCompatibleTotalMain = function (
        rows,
        realMain
    ) {
        if (!realMain) {
            return null;
        }

        const candidates =
            rows
                .filter(row =>
                    FS.odds.isHalfLine(
                        row.line
                    )
                )
                .map(row => ({
                    ...row,

                    distanceToReal:
                        Math.abs(
                            row.line -
                            realMain.line
                        )
                }));

        if (!candidates.length) {
            return null;
        }

        candidates.sort(
            (a, b) => {
                if (
                    Math.abs(
                        a.distanceToReal -
                        b.distanceToReal
                    ) >
                    1e-9
                ) {
                    return (
                        a.distanceToReal -
                        b.distanceToReal
                    );
                }

                if (
                    Math.abs(
                        a.distance5050 -
                        b.distance5050
                    ) >
                    1e-9
                ) {
                    return (
                        a.distance5050 -
                        b.distance5050
                    );
                }

                return (
                    a.line -
                    b.line
                );
            }
        );

        return candidates[0];
    };

    // ---------------- ASIAN ----------------

    FS.market.buildAsianPairs = function (
        market,
        homeId,
        awayId
    ) {
        const expectedHomeId =
            String(homeId ?? '').trim();

        const expectedAwayId =
            String(awayId ?? '').trim();

        /*
         * Un AH solo es seguro si conocemos dos participantes
         * distintos. Nunca inferimos HOME/AWAY por la posicion
         * en que Flashscore devuelve las cuotas.
         */
        if (
            !expectedHomeId ||
            !expectedAwayId ||
            expectedHomeId === expectedAwayId
        ) {
            return [];
        }

        const items =
            (
                market?.odds ||
                []
            )
                .filter(item =>
                    item.active &&
                    Number.isFinite(
                        Number(
                            item
                                .handicap
                                ?.value
                        )
                    )
                );

        const index =
            new Map();

        for (const item of items) {
            const line =
                FS.odds.cleanZero(
                    item
                        .handicap
                        .value
                );

            index.set(
                `${String(item.eventParticipantId ?? '').trim()}|${line}`,
                item
            );
        }

        const rows = [];

        for (const homeItem of items) {
            if (
                String(
                    homeItem.eventParticipantId ?? ''
                ).trim() !==
                expectedHomeId
            ) {
                continue;
            }

            const homeLine =
                FS.odds.cleanZero(
                    homeItem
                        .handicap
                        .value
                );

            const awayLine =
                FS.odds.cleanZero(
                    -homeLine
                );

            const awayItem =
                index.get(
                    `${expectedAwayId}|${awayLine}`
                );

            if (!awayItem) {
                continue;
            }

            const homeDecimal =
                Number(
                    homeItem.value
                );

            const awayDecimal =
                Number(
                    awayItem.value
                );

            const balance =
                FS.odds.calculateBalance(
                    homeDecimal,
                    awayDecimal
                );

            if (!balance) {
                continue;
            }

            rows.push({
                homeParticipantId:
                    expectedHomeId,

                awayParticipantId:
                    expectedAwayId,

                homeLine,

                homeDecimal,

                homeUS:
                    FS.odds.decimalToUS(
                        homeDecimal
                    ),

                awayLine,

                awayDecimal,

                awayUS:
                    FS.odds.decimalToUS(
                        awayDecimal
                    ),

                distance5050:
                    balance.distance5050
            });
        }

        return rows;
    };

    FS.market.findRealAsianMain = function (rows) {
        if (!rows.length) {
            return null;
        }

        return [...rows]
            .sort(
                (a, b) =>
                    a.distance5050 -
                    b.distance5050
            )[0];
    };

    FS.market.findCompatibleAsianMain = function (
        rows,
        realMain
    ) {
        if (!realMain) {
            return null;
        }

        const candidates =
            rows
                .filter(row =>
                    FS.odds.isHalfLine(
                        row.homeLine
                    ) &&
                    FS.odds.isHalfLine(
                        row.awayLine
                    )
                )
                .map(row => ({
                    ...row,

                    distanceToReal:
                        Math.abs(
                            row.homeLine -
                            realMain.homeLine
                        )
                }));

        if (!candidates.length) {
            return null;
        }

        candidates.sort(
            (a, b) => {
                // 1. Línea más próxima al MAIN real.
                if (
                    Math.abs(
                        a.distanceToReal -
                        b.distanceToReal
                    ) >
                    1e-9
                ) {
                    return (
                        a.distanceToReal -
                        b.distanceToReal
                    );
                }

                // 2. Empate: más balanceada 50/50.
                if (
                    Math.abs(
                        a.distance5050 -
                        b.distance5050
                    ) >
                    1e-9
                ) {
                    return (
                        a.distance5050 -
                        b.distance5050
                    );
                }

                // 3. Tie-break neutral.
                return (
                    Math.abs(
                        a.homeLine
                    ) -
                    Math.abs(
                        b.homeLine
                    )
                );
            }
        );

        return candidates[0];
    };

    FS.market.resolveAsianForBook = function (
        root,
        book,
        event
    ) {
        const market =
            FS.odds.findMarket(
                root,
                book.id,
                'ASIAN_HANDICAP'
            );

        if (!market) {
            return null;
        }

        const rows =
            FS.market.buildAsianPairs(
                market,
                event.homeId,
                event.awayId
            );

        const realMain =
            FS.market.findRealAsianMain(
                rows
            );

        const main =
            FS.market.findCompatibleAsianMain(
                rows,
                realMain
            );

        if (!main) {
            return null;
        }

        return {
            bookmaker:
                book.name,

            bookmakerId:
                book.id,

            realMain,

            main
        };
    };

    FS.market.resolveTotalForBook = function (
        root,
        book
    ) {
        const market =
            FS.odds.findMarket(
                root,
                book.id,
                'OVER_UNDER'
            );

        if (!market) {
            return null;
        }

        const rows =
            FS.market.buildTotalLines(
                market
            );

        const realMain =
            FS.market.findRealTotalMain(
                rows
            );

        const main =
            FS.market.findCompatibleTotalMain(
                rows,
                realMain
            );

        if (!main) {
            return null;
        }

        return {
            bookmaker:
                book.name,

            bookmakerId:
                book.id,

            realMain,

            main
        };
    };

    FS.market.resolveWithFallback = function (
        root,
        event
    ) {
        const books =
            FS.odds.getBookmakers(
                root
            );

        let asian = null;
        let total = null;

        const attemptsAH = [];
        const attemptsTotal = [];

        for (const book of books) {
            if (!asian) {
                const result =
                    FS.market.resolveAsianForBook(
                        root,
                        book,
                        event
                    );

                attemptsAH.push({
                    bookmaker:
                        book.name,

                    ok:
                        !!result
                });

                if (result) {
                    asian = result;
                }
            }

            if (!total) {
                const result =
                    FS.market.resolveTotalForBook(
                        root,
                        book
                    );

                attemptsTotal.push({
                    bookmaker:
                        book.name,

                    ok:
                        !!result
                });

                if (result) {
                    total = result;
                }
            }

            if (
                asian &&
                total
            ) {
                break;
            }
        }

        return {
            asian,
            total,

            attemptsAH,
            attemptsTotal
        };
    };

    // ============================================================
    // [MOD 08 END]
    // ============================================================



    // ============================================================
    // [MOD 09 START] FORMATO ROVER / MATCHING
    // ============================================================

    FS.matching = {};

    /*
     * Regla de precio Rover:
     *
     * +125 -> -110
     *
     * -101 -> -105
     * -106 -> -110
     * -112 -> -115
     */
    FS.matching.corrPrice = function (price) {
        const n =
            parseInt(
                price,
                10
            );

        if (!Number.isFinite(n)) {
            return '';
        }

        if (n > 0) {
            return '-110';
        }

        if (n === 0) {
            return '0';
        }

        return String(
            -Math.ceil(
                Math.abs(n) / 5
            ) * 5
        );
    };

    FS.matching.formatRL = function (value) {
        const n =
            Number(value);

        if (!Number.isFinite(n)) {
            return '';
        }

        if (n === 0) {
            return '0.0';
        }

        const abs =
            Math.abs(n);

        const formatted =
            Number.isInteger(abs)
                ? abs.toFixed(1)
                : String(abs);

        return n > 0
            ? `+${formatted}`
            : `-${formatted}`;
    };

    FS.matching.formatTotal = function (value) {
        const n =
            Number(value);

        if (!Number.isFinite(n)) {
            return '';
        }

        return Number.isInteger(n)
            ? n.toFixed(1)
            : String(n);
    };

    FS.matching.teamMatchScore = function (
        roverTeam,
        flashTeam
    ) {
        const a =
            FS.text.teamKey(
                roverTeam
            );

        const b =
            FS.text.teamKey(
                flashTeam
            );

        if (!a || !b) {
            return 0;
        }

        // Plzen exige identidad canonica exacta: no confundir con
        // otros clubes Viktoria ni con equipos filiales como Plzen B.
        if ((a === 'plzen' || b === 'plzen') && a !== b) {
            return 0;
        }

        // Wolves requiere identidad exacta para excluir filiales y homonimos.
        if ((a === 'wolverhampton wanderers' || b === 'wolverhampton wanderers') && a !== b) {
            return 0;
        }

        let score = 0;

        if (a === b) {
            score += 100;
        }

        if (
            a.includes(b) ||
            b.includes(a)
        ) {
            score += 60;
        }

        const aTokens =
            a
                .split(' ')
                .filter(
                    token =>
                        token.length > 2
                );

        const bTokens =
            new Set(
                b
                    .split(' ')
                    .filter(
                        token =>
                            token.length > 2
                    )
            );

        for (const token of aTokens) {
            if (bTokens.has(token)) {
                score += 12;
                continue;
            }

            /*
             * Abreviaciones habituales entre Rover y Flashscore:
             *
             * Universitatea Craiov <-> Univ. Craiova
             *
             * Exigimos al menos cuatro caracteres comunes para no
             * convertir prefijos cortos en coincidencias fuertes.
             */
            const prefixMatch =
                [...bTokens].some(other => {
                    const shared =
                        Math.min(
                            token.length,
                            other.length
                        );

                    return (
                        shared >= 4 &&
                        (
                            token.startsWith(other) ||
                            other.startsWith(token)
                        )
                    );
                });

            if (prefixMatch) {
                score += 8;
            }
        }

        return score;
    };

    /*
     * Rover tiene un contrato posicional fijo:
     *
     * RL1 / fila superior = AWAY
     * RL2 / fila inferior = HOME
     *
     * Los nombres solo validan que el evento vinculado sea el
     * correcto; nunca deciden ni invierten el orden de salida.
     */
    FS.matching.mapRoverSides = function (event) {
        const roverTeams =
            FS.rover.getTeams();

        if (roverTeams.length < 2) {
            return null;
        }

        /*
         * Rover:
         * - equipo superior = AWAY
         * - equipo inferior = HOME
         *
         * Flashscore:
         * - event.home = HOME
         * - event.away = AWAY
         *
         * Por lo tanto:
         * roverTeams[0] debe compararse contra AWAY
         * roverTeams[1] debe compararse contra HOME
         */
        const selected = {
            sides: [
                'away',
                'home'
            ],

            scores: [
                FS.matching.teamMatchScore(
                    roverTeams[0],
                    event.away
                ),

                FS.matching.teamMatchScore(
                    roverTeams[1],
                    event.home
                )
            ]
        };

        const reverseScores = [
            FS.matching.teamMatchScore(
                roverTeams[0],
                event.home
            ),

            FS.matching.teamMatchScore(
                roverTeams[1],
                event.away
            )
        ];

        const directTotal =
            selected.scores[0] +
            selected.scores[1];

        const reverseTotal =
            reverseScores[0] +
            reverseScores[1];

        /*
         * Protección:
         *
         * No inyectar AH si no podemos
         * identificar ambos equipos.
         */
        if (
            selected.scores[0] < 12 ||
            selected.scores[1] < 12 ||
            directTotal <= reverseTotal
        ) {
            console.warn(
                '[FS] Matching insuficiente:',
                {
                    roverTeams,

                    flashHome:
                        event.home,

                    flashAway:
                        event.away,

                    selected,

                    reverseScores
                }
            );

            return null;
        }

        return {
            roverTeams,
            ...selected
        };
    };

    // ============================================================
    // [MOD 09 END]
    // ============================================================



    // ============================================================
    // [MOD 10 START] STORAGE / LINK
    // ============================================================

    FS.storage = {};

    FS.storage.getLinkKey = function (roverID) {
        return (
            `fs_link_event_${roverID}`
        );
    };

    FS.storage.getLink = function (roverID) {
        try {
            const raw =
                localStorage.getItem(
                    FS.storage.getLinkKey(
                        roverID
                    )
                );

            return raw
                ? JSON.parse(raw)
                : null;

        } catch (e) {
            return null;
        }
    };

    FS.storage.saveLink = function (
        roverID,
        event
    ) {
        localStorage.setItem(
            FS.storage.getLinkKey(
                roverID
            ),
            JSON.stringify({
                eventId:
                    event.eventId,

                canonicalLeague:
                    event.canonicalLeague,

                flashTournamentRaw:
                    event.flashTournamentRaw,

                home:
                    event.home,

                away:
                    event.away,

                homeId:
                    event.homeId,

                awayId:
                    event.awayId,

                timestamp:
                    event.timestamp,

                dateKey:
                    FS.date.resolveLinkDateKey(event)
            })
        );
    };

    FS.storage.removeLink = function (roverID) {
        localStorage.removeItem(
            FS.storage.getLinkKey(
                roverID
            )
        );
    };

    // ============================================================
    // [MOD 10 END]
    // ============================================================

 // ============================================================
// [MOD 10A START] CLOUD LINK API
// ============================================================

FS.cloud = {};

FS.cloud.request = function ({
    method = 'GET',
    path,
    body = null,
    useApiKey = false
}) {
    return new Promise(
        (resolve, reject) => {
            const baseUrl =
                String(
                    FS.config.API_URL ||
                    ''
                )
                    .trim()
                    .replace(/\/+$/, '');

            if (!baseUrl) {
                reject(
                    new Error(
                        'Cloud API: FS.config.API_URL no está configurado'
                    )
                );

                return;
            }

            const url =
                baseUrl +
                path;

            const headers = {
                'Accept':
                    'application/json'
            };

            if (body !== null) {
                headers[
                    'Content-Type'
                ] =
                    'application/json';
            }

            if (useApiKey) {
                const apiKey =
                    String(
                        GM_getValue(CLOUD_KEY_STORAGE, '') ||
                        ''
                    ).trim();

                if (!apiKey) {
                    reject(
                        new Error(
                            'Cloud API: configura la clave Cloudflare desde el menú de Tampermonkey'
                        )
                    );

                    return;
                }

                headers[
                    'X-API-Key'
                ] =
                    apiKey;
            }

            console.log(
                '[FS CLOUD] Request:',
                {
                    method,
                    url,
                    useApiKey
                }
            );

            try {
                GM_xmlhttpRequest({
                    method,

                    url,

                    headers,

                    data:
                        body !== null
                            ? JSON.stringify(
                                body
                            )
                            : undefined,

                    timeout:
                        15000,

                    onload(response) {
                        const status =
                            Number(
                                response.status
                            );

                        let data;

                        try {
                            data =
                                JSON.parse(
                                    response
                                        .responseText ||
                                    '{}'
                                );

                        } catch (error) {
                            console.error(
                                '[FS CLOUD] JSON inválido:',
                                {
                                    status,
                                    responseText:
                                        response
                                            .responseText
                                }
                            );

                            reject(
                                new Error(
                                    `Cloud API: JSON inválido | HTTP ${status}`
                                )
                            );

                            return;
                        }

                        console.log(
                            '[FS CLOUD] Response:',
                            {
                                status,
                                data
                            }
                        );

                        if (
                            status < 200 ||
                            status >= 300
                        ) {
                            reject(
                                new Error(
                                    `Cloud API HTTP ${status}: ` +
                                    `${
                                        data?.error ||
                                        'Error desconocido'
                                    }`
                                )
                            );

                            return;
                        }

                        resolve(data);
                    },

                    onerror(error) {
                        console.error(
                            '[FS CLOUD] Error de red:',
                            error
                        );

                        reject(
                            new Error(
                                'Cloud API: error de red'
                            )
                        );
                    },

                    ontimeout() {
                        console.error(
                            '[FS CLOUD] Timeout'
                        );

                        reject(
                            new Error(
                                'Cloud API: timeout'
                            )
                        );
                    },

                    onabort() {
                        console.error(
                            '[FS CLOUD] Request abortado'
                        );

                        reject(
                            new Error(
                                'Cloud API: request abortado'
                            )
                        );
                    }
                });

            } catch (error) {
                console.error(
                    '[FS CLOUD] Error síncrono:',
                    error
                );

                reject(error);
            }
        }
    );
};


FS.cloud.getLink = async function (
    roverID
) {
    const id =
        String(
            roverID ??
            ''
        ).trim();

    if (!id) {
        throw new Error(
            'Cloud API: roverID requerido'
        );
    }

    return FS.cloud.request({
        method:
            'GET',

        path:
            `/links/${encodeURIComponent(id)}`
    });
};


FS.cloud.saveLink = async function (
    roverID,
    flashscoreEventID
) {
    const roverId =
        String(
            roverID ??
            ''
        ).trim();

    const flashId =
        String(
            flashscoreEventID ??
            ''
        ).trim();

    if (
        !roverId ||
        !flashId
    ) {
        throw new Error(
            'Cloud API: roverID y flashscoreEventID requeridos'
        );
    }

    return FS.cloud.request({
        method:
            'POST',

        path:
            '/links',

        useApiKey:
            true,

        body: {
            rover_event_id:
                roverId,

            flashscore_event_id:
                flashId
        }
    });
};


FS.cloud.removeLink = async function (
    roverID
) {
    const id =
        String(
            roverID ??
            ''
        ).trim();

    if (!id) {
        throw new Error(
            'Cloud API: roverID requerido'
        );
    }

    return FS.cloud.request({
        method:
            'DELETE',

        path:
            `/links/${encodeURIComponent(id)}`,

        useApiKey:
            true
    });
};


// No se exponen operaciones Cloudflare privilegiadas a la página.

// ============================================================
// [MOD 10A END]
// ============================================================

// ============================================================
// [MOD 10B START] CLOUD -> LOCAL LINK SYNC
// ============================================================

FS.sync = {};

/*
 * Cloudflare es la fuente definitiva del vínculo.
 *
 * D1 guarda:
 *
 *     Rover ID -> Flashscore Event ID
 *
 * localStorage conserva la metadata completa de Flashscore
 * necesaria para mostrar el evento y actualizar las líneas.
 */
FS.sync.linkFromCloud = async function (
    roverID
) {
    const id =
        String(
            roverID ??
            ''
        ).trim();

    if (!id) {
        throw new Error(
            'Sync: roverID requerido'
        );
    }

    /*
     * 1. Consultar vínculo definitivo en Cloudflare.
     */
    const cloud =
        await FS.cloud.getLink(
            id
        );

    if (!cloud?.ok) {
        throw new Error(
            'Sync: Cloudflare no devolvió una respuesta válida'
        );
    }

    const local =
        FS.storage.getLink(
            id
        );

    /*
     * 2. Cloudflare todavía no conoce este vínculo.
     *
     * Si esta PC sí lo tiene localmente, lo migramos
     * automáticamente a Cloudflare.
     */
    if (!cloud.found) {
        if (local?.eventId) {
            console.log(
                '[FS SYNC] Migrando vínculo local a Cloudflare:',
                {
                    roverID:
                        id,

                    flashscoreEventId:
                        local.eventId
                }
            );

            const migrated =
                await FS.cloud.saveLink(
                    id,
                    local.eventId
                );

            if (
                !migrated?.ok ||
                !migrated?.saved
            ) {
                throw new Error(
                    'Sync: Cloudflare no confirmó la migración del vínculo local'
                );
            }

            console.log(
                '[FS SYNC] Vínculo local migrado correctamente:',
                {
                    roverID:
                        id,

                    flashscoreEventId:
                        local.eventId
                }
            );

            return {
                ok: true,

                status:
                    'migrated_local_to_cloud',

                roverID:
                    id,

                flashscoreEventId:
                    local.eventId,

                event:
                    local
            };
        }

        return {
            ok: true,

            status:
                'not_linked',

            roverID:
                id,

            flashscoreEventId:
                ''
        };
    }

    const flashscoreEventId =
        String(
            cloud.flashscore_event_id ??
            ''
        ).trim();

    if (!flashscoreEventId) {
        throw new Error(
            'Sync: Cloudflare devolvió un Flashscore ID vacío'
        );
    }

    /*
     * 3. Esta PC ya tiene exactamente el mismo vínculo.
     */
    if (
        local?.eventId ===
        flashscoreEventId
    ) {
        console.log(
            '[FS SYNC] Cache local válida:',
            {
                roverID:
                    id,

                flashscoreEventId
            }
        );

        return {
            ok: true,

            status:
                'local_cache',

            roverID:
                id,

            flashscoreEventId,

            event:
                local
        };
    }

    /*
     * 4. Cloudflare tiene vínculo pero esta PC no posee
     * la metadata correspondiente.
     */
    const rover =
        FS.rover.getDateTime();

    if (!rover?.dateKey) {
        throw new Error(
            'Sync: no se pudo determinar la fecha del evento Rover'
        );
    }

    let events =
        await FS.daily.fetchEvents(
            rover.dateKey
        );

    let event =
        events.find(
            item =>
                item.eventId ===
                flashscoreEventId
        );

    /*
     * Si no apareció por cache diario viejo,
     * hacemos un único refresh forzado.
     */
    if (!event) {
        events =
            await FS.daily.fetchEvents(
                rover.dateKey,
                true
            );

        event =
            events.find(
                item =>
                    item.eventId ===
                    flashscoreEventId
            );
    }

    /*
     * Cloudflare tiene el vínculo pero no pudimos
     * reconstruir todavía la metadata.
     */
    if (!event) {
        if (
            local &&
            local.eventId !==
                flashscoreEventId
        ) {
            FS.storage.removeLink(
                id
            );
        }

        console.warn(
            '[FS SYNC] Vínculo encontrado en Cloudflare, pero el evento no apareció en el calendario Flashscore:',
            {
                roverID:
                    id,

                flashscoreEventId,

                dateKey:
                    rover.dateKey
            }
        );

        return {
            ok: true,

            status:
                'metadata_not_found',

            roverID:
                id,

            flashscoreEventId
        };
    }

    /*
     * 5. Reconstruir cache local.
     */
    FS.storage.saveLink(
        id,
        event
    );

    console.log(
        '[FS SYNC] Vínculo restaurado desde Cloudflare:',
        {
            roverID:
                id,

            flashscoreEventId,

            event
        }
    );

    return {
        ok: true,

        status:
            'restored',

        roverID:
            id,

        flashscoreEventId,

        event
    };
};


/*
 * Ejecutar la sincronización una sola vez
 * por Rover ID durante esta carga de página.
 *
 * También evita dos requests simultáneos si Rover
 * reconstruye el DOM mientras una sincronización
 * todavía está en curso.
 */
FS.sync.linkFromCloudOnce = async function (
    roverID
) {
    const id =
        String(
            roverID ??
            ''
        ).trim();

    if (!id) {
        throw new Error(
            'Sync: roverID requerido'
        );
    }
/*
 * Ya sincronizado correctamente
 * y la cache local todavía existe.
 *
 * Si localStorage fue eliminado manualmente
 * después de sincronizar, permitimos volver
 * a consultar Cloudflare para restaurar.
 */
if (
    FS.state.syncedRoverIDs.has(id) &&
    FS.storage.getLink(id)
) {
    return {
        ok: true,
        status: 'already_synced',
        roverID: id
    };
}


    /*
     * Ya existe una sincronización en curso
     * para este Rover ID.
     */
    if (
        FS.state.pendingCloudSync.has(
            id
        )
    ) {
        return FS.state.pendingCloudSync.get(
            id
        );
    }

    const promise =
        (async () => {
            const result =
                await FS.sync.linkFromCloud(
                    id
                );

            FS.state.syncedRoverIDs.add(
                id
            );

            return result;
        })();

    FS.state.pendingCloudSync.set(
        id,
        promise
    );

    try {
        return await promise;

    } finally {
        FS.state.pendingCloudSync.delete(
            id
        );
    }
};

// ============================================================
// [MOD 10B END]
// ============================================================


// ============================================================
// [MOD 10C START] FAST UPDATE / METADATA
// ============================================================

FS.update = {};

FS.update.now = function () {
    return (
        globalThis.performance &&
        typeof globalThis.performance.now ===
            'function'
    )
        ? globalThis.performance.now()
        : Date.now();
};

FS.update.elapsed = function (startedAt) {
    return Math.max(
        0,
        Math.round(
            FS.update.now() -
            startedAt
        )
    );
};

/*
 * Metadata mínima necesaria para resolver AH por identidad.
 * Si está completa, Actualizar puede ir directo a Odds.
 */
FS.update.hasCompleteMarketMetadata = function (link) {
    const eventId =
        String(link?.eventId ?? '').trim();

    const homeId =
        String(link?.homeId ?? '').trim();

    const awayId =
        String(link?.awayId ?? '').trim();

    return !!(
        eventId &&
        homeId &&
        awayId &&
        homeId !== awayId &&
        String(link?.home ?? '').trim() &&
        String(link?.away ?? '').trim()
    );
};

/*
 * Refresca metadata sin tocar Cloudflare.
 *
 * La protección current.eventId evita que una respuesta tardía
 * vuelva a guardar localmente un vínculo que fue eliminado o
 * sustituido mientras la petición estaba en curso.
 */
FS.update.refreshMetadata = function (
    link,
    roverID
) {
    const id =
        String(roverID ?? '').trim();

    const eventId =
        String(link?.eventId ?? '').trim();

    const rover =
        FS.rover.getDateTime();

    const dateKey =
        FS.date.resolveLinkDateKey(link) ||
        rover?.dateKey ||
        '';

    if (
        !id ||
        !eventId ||
        !dateKey
    ) {
        return Promise.resolve({
            event: null,
            saved: false,
            reason: 'missing_identity'
        });
    }

    const key =
        `${id}|${eventId}|${dateKey}`;

    if (
        FS.state.pendingMetadataRefresh.has(
            key
        )
    ) {
        return FS.state.pendingMetadataRefresh.get(
            key
        );
    }

    const promise =
        (async () => {
            const events =
                await FS.daily.fetchEvents(
                    dateKey
                );

            const fresh =
                events.find(
                    event =>
                        String(
                            event?.eventId ??
                            ''
                        ) === eventId
                ) ||
                null;

            if (!fresh) {
                return {
                    event: null,
                    saved: false,
                    reason: 'not_found'
                };
            }

            const current =
                FS.storage.getLink(id);

            const canSave =
                String(
                    current?.eventId ??
                    ''
                ) === eventId;

            if (canSave) {
                FS.storage.saveLink(
                    id,
                    fresh
                );
            }

            return {
                event: fresh,
                saved: canSave,
                reason:
                    canSave
                        ? 'refreshed'
                        : 'link_changed'
            };
        })();

    FS.state.pendingMetadataRefresh.set(
        key,
        promise
    );

    return promise.finally(
        () => {
            if (
                FS.state.pendingMetadataRefresh.get(
                    key
                ) === promise
            ) {
                FS.state.pendingMetadataRefresh.delete(
                    key
                );
            }
        }
    );
};

/*
 * Ruta crítica de Actualizar:
 *
 * - metadata completa: cero consultas de calendario antes de Odds
 * - metadata incompleta: refresco bloqueante como fallback seguro
 */
FS.update.prepareLinkForOdds = async function (
    link,
    roverID
) {
    if (
        FS.update.hasCompleteMarketMetadata(
            link
        )
    ) {
        return {
            link,
            metadataMode:
                'local_complete',
            metadataMs: 0,
            refreshAfterUpdate: true
        };
    }

    const startedAt =
        FS.update.now();

    try {
        const result =
            await FS.update.refreshMetadata(
                link,
                roverID
            );

        return {
            link:
                result.event ||
                link,
            metadataMode:
                result.event
                    ? 'blocking_refresh'
                    : `blocking_${result.reason}`,
            metadataMs:
                FS.update.elapsed(
                    startedAt
                ),
            refreshAfterUpdate: false
        };

    } catch (error) {
        console.warn(
            '[FS] Fallback metadata:',
            error.message ||
            error
        );

        return {
            link,
            metadataMode:
                'blocking_error',
            metadataMs:
                FS.update.elapsed(
                    startedAt
                ),
            refreshAfterUpdate: false
        };
    }
};

FS.update.refreshMetadataAfterUpdate = function (
    link,
    roverID
) {
    FS.update.refreshMetadata(
        link,
        roverID
    )
        .then(result => {
            if (result.saved) {
                console.log(
                    '[FS] Metadata actualizada en segundo plano:',
                    {
                        roverID:
                            String(roverID),
                        eventId:
                            link.eventId
                    }
                );
            }
        })
        .catch(error => {
            console.warn(
                '[FS] Metadata en segundo plano:',
                error.message ||
                error
            );
        });
};

// ============================================================
// [MOD 10C END]
// ============================================================


    // ============================================================
    // [MOD 11 START] SEARCH / LINK DISPLAY
    // ============================================================

    FS.search = {};

    FS.search.parseTeamsFromInput = function (value) {
        const parts =
            FS.text.normStr(value)
                .split(
                    /\s*@\s*|\s+vs\.?\s+|\s+v\.?\s+/i
                )
                .map(value => value.trim())
                .filter(Boolean);

        return parts.length >= 2
            ? [
                parts[0],
                parts[1]
            ]
            : parts;
    };

    FS.search.eventLabel = function (event) {
        return (
            `${event.home} vs ${event.away}` +
            ` — ${event.canonicalLeague}` +
            ` — ${FS.date.formatEventTime(event.timestamp)}`
        );
    };

    FS.search.scoreEvent = function (
        event,
        query
    ) {
        const q =
            FS.text.normStr(query);

        if (!q) {
            return 1;
        }

        const qNorm =
            FS.text.normalize(q);

        const labelNorm =
            FS.text.normalize(
                FS.search.eventLabel(
                    event
                )
            );

        let score = 0;

        if (
            labelNorm.includes(
                qNorm
            )
        ) {
            score += 50;
        }

        const parts =
            FS.search.parseTeamsFromInput(
                q
            );

        if (parts.length >= 2) {
            const direct =
                FS.matching.teamMatchScore(
                    parts[0],
                    event.home
                ) +
                FS.matching.teamMatchScore(
                    parts[1],
                    event.away
                );

            const reverse =
                FS.matching.teamMatchScore(
                    parts[0],
                    event.away
                ) +
                FS.matching.teamMatchScore(
                    parts[1],
                    event.home
                );

            score +=
                Math.max(
                    direct,
                    reverse
                );

        } else {
            score +=
                Math.max(
                    FS.matching.teamMatchScore(
                        q,
                        event.home
                    ),

                    FS.matching.teamMatchScore(
                        q,
                        event.away
                    )
                );

            if (
                FS.text.normalize(
                    event.canonicalLeague
                ).includes(
                    qNorm
                )
            ) {
                score += 30;
            }
        }

        return score;
    };

    FS.search.findBestEvent = function (
        events,
        query
    ) {
        const ranked =
            events
                .map(event => ({
                    event,

                    score:
                        FS.search.scoreEvent(
                            event,
                            query
                        )
                }))
                .sort(
                    (a, b) =>
                        b.score -
                        a.score
                );

        if (
            !ranked.length ||
            ranked[0].score < 12
        ) {
            return null;
        }

        return ranked[0].event;
    };

    FS.search.getDateState = function (link) {
        const rover =
            FS.rover.getDateTime();

        if (
            !link ||
            !rover
        ) {
            return {
                comparable: false,
                match: true
            };
        }

        const flashTime =
            FS.date.formatEventTime(
                link.timestamp
            );

        return {
            comparable: true,

            match:
                rover.dateKey ===
                    FS.date.resolveLinkDateKey(link) &&
                FS.rover.normTime(
                    rover.time
                ) ===
                    FS.rover.normTime(
                        flashTime
                    ),

            rover,

            flash: {
                time:
                    flashTime,

                dateKey:
                    FS.date.resolveLinkDateKey(link)
            }
        };
    };

    /*
     * Mostrar equipos en el orden de Rover.
     *
     * Internamente se conservan HOME/AWAY
     * originales de Flashscore.
     */
    FS.search.buildLinkedText = function (link) {
        if (!link) {
            return '';
        }

        const league =
            FS.text.escapeHtml(
                FS.text.cleanDisplayText(
                    link.canonicalLeague
                )
            );

        /*
         * No existe fallback HOME/AWAY. Aunque la validacion de
         * nombres no sea concluyente, la etiqueta siempre respeta
         * el mismo contrato posicional que Rover.
         */
        const team1 =
            FS.text.cleanDisplayText(
                link.away
            );

        const team2 =
            FS.text.cleanDisplayText(
                link.home
            );

        const time =
            FS.date.formatEventTime(
                link.timestamp
            );

        const date =
            FS.date.formatShortDate(
                FS.date.resolveLinkDateKey(link)
            );

        return (
            `<span class="fs-league">` +
            `[${league}]` +
            `</span> ` +

            `${FS.text.escapeHtml(team1)}` +
            ` vs ` +
            `${FS.text.escapeHtml(team2)} ` +

            `(${FS.text.escapeHtml(time)}) ` +
            `${FS.text.escapeHtml(date)}`
        );
    };

    // ============================================================
    // [MOD 11 END]
    // ============================================================



    // ============================================================
    // [MOD 12 START] INYECCION ROVER
    // ============================================================

    FS.inject = {};

    FS.inject.flashInput = function (el) {
        if (!el) {
            return;
        }

        const oldBg =
            el.style.backgroundColor;

        const oldWeight =
            el.style.fontWeight;

        if (el._fsFlashT) {
            clearTimeout(
                el._fsFlashT
            );
        }

        el.style.backgroundColor =
            'rgba(0,255,0,.18)';

        el.style.fontWeight =
            'bold';

        el._fsFlashT =
            setTimeout(
                () => {
                    el.style.backgroundColor =
                        oldBg || '';

                    el.style.fontWeight =
                        oldWeight || '';
                },
                1100
            );
    };

    FS.inject.setField = function (
        rid,
        id,
        value,
        changes
    ) {
        const el =
            document.getElementById(
                `${id}-${rid}`
            );

        if (!el) {
            return;
        }

        const before =
            String(
                el.value ?? ''
            );

        const after =
            String(
                value ?? ''
            ).trim();

        if (
            !after ||
            before === after
        ) {
            return;
        }

        el.value = after;

        el.dispatchEvent(
            new Event(
                'change',
                {
                    bubbles: true
                }
            )
        );

        FS.inject.flashInput(
            el
        );

        changes.push({
            Campo: id,
            Antes: before,
            Despues: after
        });
    };

    FS.inject.odds = function (
        event,
        resolved,
        rid
    ) {
        const changes = [];

        // --------------------------------------------------------
        // ASIAN HANDICAP
        // --------------------------------------------------------

        if (
            resolved.asian?.main
        ) {
            const sideMap =
                FS.matching.mapRoverSides(
                    event
                );

            if (sideMap) {
                const main =
                    resolved.asian.main;

                /*
                 * Inyeccion final por posicion fisica Rover.
                 * No depende del orden del array de cuotas ni de
                 * una decision dinamica basada en nombres.
                 */
                const upperAway = {
                    line:
                        main.awayLine,

                    price:
                        main.awayUS
                };

                const lowerHome = {
                    line:
                        main.homeLine,

                    price:
                        main.homeUS
                };

                FS.inject.setField(
                    rid,
                    'RL1',
                    FS.matching.formatRL(
                        upperAway.line
                    ),
                    changes
                );

                FS.inject.setField(
                    rid,
                    'RL1_V',
                    FS.matching.corrPrice(
                        upperAway.price
                    ),
                    changes
                );

                FS.inject.setField(
                    rid,
                    'RL2',
                    FS.matching.formatRL(
                        lowerHome.line
                    ),
                    changes
                );

                FS.inject.setField(
                    rid,
                    'RL2_V',
                    FS.matching.corrPrice(
                        lowerHome.price
                    ),
                    changes
                );

                console.log(
                    '[FS] Orden AH Rover:',
                    {
                        roverTeams:
                            sideMap.roverTeams,

                        flashHome:
                            event.home,

                        flashAway:
                            event.away,

                        RL1Side:
                            sideMap.sides[0],

                        RL2Side:
                            sideMap.sides[1],

                        scores:
                            sideMap.scores
                    }
                );

            } else {
                /*
                 * IMPORTANTE:
                 * no borrar ni inventar AH.
                 */
                console.warn(
                    '[FS] AH encontrado pero no se pudo determinar con seguridad el orden de los equipos. RL1/RL2 no fueron modificados.'
                );
            }
        }

        // --------------------------------------------------------
        // TOTAL
        // --------------------------------------------------------

        if (
            resolved.total?.main
        ) {
            const total =
                resolved.total.main;

            FS.inject.setField(
                rid,
                'OV',
                FS.matching.formatTotal(
                    total.line
                ),
                changes
            );

            FS.inject.setField(
                rid,
                'OV_V',
                FS.matching.corrPrice(
                    total.overUS
                ),
                changes
            );

            FS.inject.setField(
                rid,
                'UN_V',
                FS.matching.corrPrice(
                    total.underUS
                ),
                changes
            );
        }

        return changes;
    };

    // ============================================================
    // [MOD 12 END]
    // ============================================================



    // ============================================================
    // [MOD 13 START] UI / HOTKEYS
    // ============================================================

    FS.ui = {};

    FS.ui.isVisible = function (el) {
        if (
            !el ||
            !el.isConnected
        ) {
            return false;
        }

        const cs =
            getComputedStyle(el);

        return (
            cs.display !== 'none' &&
            cs.visibility !== 'hidden'
        );
    };

    FS.ui.isEditableTarget = function (target) {
        const el =
            target instanceof Element
                ? target
                : null;

        return !!el?.closest(
            'input, textarea, select, [contenteditable]:not([contenteditable="false"])'
        );
    };

    FS.ui.flashBtn = function (btn) {
        if (!btn) {
            return;
        }

        const old =
            btn.style.boxShadow;

        if (btn._fsBtnFlash) {
            clearTimeout(
                btn._fsBtnFlash
            );
        }

        btn.style.boxShadow =
            '0 0 0 2px rgba(32,124,229,.35)';

        btn._fsBtnFlash =
            setTimeout(
                () => {
                    btn.style.boxShadow =
                        old || '';
                },
                250
            );
    };

    FS.ui.closeDropdown = function () {
        const row =
            document.getElementById(
                'fs-linker-row'
            );

        const drop =
            row?.querySelector(
                '#fs-dropdown'
            );

        if (drop) {
            drop.style.display =
                'none';
        }
    };

    FS.ui.bindDocumentHandlers = function () {
        if (
            FS.state.docHandlersBound
        ) {
            return;
        }

        FS.state.docHandlersBound =
            true;

        document.addEventListener(
            'mousedown',
            event => {
                const row =
                    document.getElementById(
                        'fs-linker-row'
                    );

                const drop =
                    row?.querySelector(
                        '#fs-dropdown'
                    );

                if (
                    !row ||
                    !drop ||
                    drop.style.display ===
                        'none'
                ) {
                    return;
                }

                if (
                    row.contains(
                        event.target
                    )
                ) {
                    return;
                }

                FS.ui.closeDropdown();
            },
            true
        );
    };

    FS.ui.bindHotkeys = function () {
        if (
            FS.state.keyHandlersBound
        ) {
            return;
        }

        FS.state.keyHandlersBound =
            true;

        document.addEventListener(
            'keydown',
            event => {
                if (
                    event.defaultPrevented ||
                    event.repeat ||
                    event.ctrlKey ||
                    event.altKey ||
                    event.metaKey
                ) {
                    return;
                }

                const row =
                    document.getElementById(
                        'fs-linker-row'
                    );

                if (!row) {
                    return;
                }

                const search =
                    row.querySelector(
                        '#fs-search'
                    );

                const assign =
                    row.querySelector(
                        '#fs-btn-assign'
                    );

                const update =
                    row.querySelector(
                        '#fs-btn-update'
                    );

                const unlink =
                    row.querySelector(
                        '#fs-btn-unlink'
                    );

                const uiUn =
                    row.querySelector(
                        '#fs-unlinked-ui'
                    );

                const uiLi =
                    row.querySelector(
                        '#fs-linked-ui'
                    );

                const editable =
                    FS.ui.isEditableTarget(
                        event.target
                    );

                const allowAdd =
                    event.code ===
                        'NumpadAdd' &&
                    search &&
                    event.target ===
                        search;

                if (
                    editable &&
                    !allowAdd
                ) {
                    return;
                }

                /*
                 * Numpad *
                 * Actualizar
                 */
                if (
                    event.code ===
                        'NumpadMultiply' &&
                    FS.ui.isVisible(
                        uiLi
                    )
                ) {
                    event.preventDefault();
                    event.stopPropagation();

                    FS.ui.flashBtn(
                        update
                    );

                    update?.click();

                    return;
                }

                /*
                 * Numpad -
                 * Desvincular
                 */
                if (
                    event.code ===
                        'NumpadSubtract' &&
                    FS.ui.isVisible(
                        uiLi
                    )
                ) {
                    event.preventDefault();
                    event.stopPropagation();

                    FS.ui.flashBtn(
                        unlink
                    );

                    unlink?.click();

                    return;
                }

                /*
                 * Numpad +
                 * Vincular
                 */
                if (
                    event.code ===
                        'NumpadAdd' &&
                    FS.ui.isVisible(
                        uiUn
                    ) &&
                    FS.text.normStr(
                        search?.value
                    )
                ) {
                    event.preventDefault();
                    event.stopPropagation();

                    FS.ui.flashBtn(
                        assign
                    );

                    assign?.click();
                }
            },
            true
        );
    };

    FS.ui.inject = function () {
        const tbody =
            document.getElementById(
                'tr1'
            );

        const inputSerial =
            document.querySelector(
                'input[name="serial[]"]'
            );

        if (
            !tbody ||
            !inputSerial ||
            document.getElementById(
                'fs-linker-row'
            )
        ) {
            return;
        }

        const roverID =
            inputSerial.value;

        const row =
            document.createElement(
                'tr'
            );

        row.id =
            'fs-linker-row';

        row.style.cssText =
            'background:#f4f4f4;border:2px solid #207ce5;height:65px;';

        row.innerHTML = `
            <td colspan="8" style="padding:10px;border-bottom:2px solid #207ce5;">
                <div style="display:flex;align-items:center;gap:15px;font-family:Arial,sans-serif;">

                    <div style="color:#207ce5;font-weight:bold;font-size:13px;">
                        <i class="fas fa-robot"></i> FLASHSCORE
                    </div>

                    <div
                        id="fs-unlinked-ui"
                        style="display:flex;align-items:center;gap:5px;position:relative;"
                    >
                        <input
                            type="text"
                            id="fs-search"
                            placeholder="Buscar partido..."
                            autocomplete="off"
                            style="padding:6px;border:1px solid #999;width:280px;font-size:12px;border-radius:4px;"
                        >

                        <div
                            id="fs-dropdown"
                            style="display:none;position:absolute;top:32px;left:0;background:#fff;border:1px solid #ccc;width:520px;z-index:99999;box-shadow:0 4px 8px rgba(0,0,0,.2);max-height:260px;overflow-y:auto;"
                        ></div>

                        <button
                            id="fs-btn-assign"
                            type="button"
                            class="btn btn-success btn-xs"
                            style="height:28px;"
                        >
                            <i class="fas fa-link"></i> Vincular
                        </button>
                    </div>

                    <div
                        id="fs-linked-ui"
                        style="display:none;align-items:center;gap:10px;"
                    >
                        <span
                            id="fs-linked-text"
                            style="font-size:12px;font-weight:bold;background:#e8fce4;padding:6px 10px;border-radius:4px;border:1px solid #28a745;color:#155724;"
                        ></span>

                        <style>
                            .fs-league {
                                color:#F54927;
                                font-weight:bold;
                            }
                        </style>

                        <button
                            id="fs-btn-update"
                            type="button"
                            class="btn btn-primary btn-sm"
                            title="Actualizar líneas desde Flashscore"
                            style="font-weight:bold;height:32px;width:38px;padding:0;"
                        >
                            <i class="fas fa-sync-alt"></i>
                        </button>

                        <button
                            id="fs-btn-unlink"
                            type="button"
                            class="btn btn-danger btn-xs"
                            title="Desvincular"
                        >
                            <i class="fas fa-times"></i>
                        </button>

                        <span
                            id="fs-datetime-warning"
                            style="display:none;font-size:11px;color:#842029;white-space:nowrap;"
                        >
                            Hora/fecha no coinciden
                        </span>
                    </div>
                </div>
            </td>
        `;

        tbody.insertBefore(
            row,
            tbody.firstChild
        );

        const search =
            row.querySelector(
                '#fs-search'
            );

        const drop =
            row.querySelector(
                '#fs-dropdown'
            );

        const uiUn =
            row.querySelector(
                '#fs-unlinked-ui'
            );

        const uiLi =
            row.querySelector(
                '#fs-linked-ui'
            );

        const btnAssign =
            row.querySelector(
                '#fs-btn-assign'
            );

        const btnUpdate =
            row.querySelector(
                '#fs-btn-update'
            );

        const btnUnlink =
            row.querySelector(
                '#fs-btn-unlink'
            );

        const linkedText =
            row.querySelector(
                '#fs-linked-text'
            );

        const warning =
            row.querySelector(
                '#fs-datetime-warning'
            );

        FS.ui.bindDocumentHandlers();
        FS.ui.bindHotkeys();


        // --------------------------------------------------------
        // RENDER
        // --------------------------------------------------------

        const render = () => {
            const link =
                FS.storage.getLink(
                    roverID
                );

            if (link) {
                uiUn.style.display =
                    'none';

                uiLi.style.display =
                    'flex';

                linkedText.innerHTML =
                    FS.search.buildLinkedText(
                        link
                    );

                const state =
                    FS.search.getDateState(
                        link
                    );

                if (
                    state.comparable &&
                    !state.match
                ) {
                    linkedText.style.background =
                        '#fdeaea';

                    linkedText.style.borderColor =
                        '#dc3545';

                    linkedText.style.color =
                        '#842029';

                    warning.style.display =
                        'inline-block';

                    warning.title =
                        `Rover: ${state.rover?.raw || '-'} | ` +
                        `Flashscore: ${state.flash?.time || '-'} ` +
                        `${state.flash?.dateKey || '-'}`;

                } else {
                    linkedText.style.background =
                        '#e8fce4';

                    linkedText.style.borderColor =
                        '#28a745';

                    linkedText.style.color =
                        '#155724';

                    warning.style.display =
                        'none';

                    warning.title =
                        '';
                }

            } else {
                uiUn.style.display =
                    'flex';

                uiLi.style.display =
                    'none';

                warning.style.display =
                    'none';
            }
        };


        // --------------------------------------------------------
        // DROPDOWN
        // --------------------------------------------------------

        const renderDropdown = (
            events,
            query
        ) => {
            const ranked =
                events
                    .map(event => ({
                        event,

                        score:
                            FS.search.scoreEvent(
                                event,
                                query
                            )
                    }))
                    .filter(
                        item =>
                            !query ||
                            item.score >= 12
                    )
                    .sort(
                        (a, b) =>
                            b.score -
                            a.score
                    )
                    .slice(0, 10);

            if (!ranked.length) {
                drop.innerHTML =
                    '<div style="padding:9px;font-size:12px;color:#777;">Sin coincidencias</div>';

                drop.style.display =
                    'block';

                return;
            }

            drop.innerHTML =
                ranked
                    .map(({ event }) => `
                        <div
                            class="fs-drop-item"
                            data-fs-event-id="${FS.text.escapeHtml(event.eventId)}"
                            style="padding:8px;cursor:pointer;font-size:12px;border-bottom:1px solid #eee;color:#333;"
                        >
                            ${FS.text.escapeHtml(FS.search.eventLabel(event))}
                        </div>
                    `)
                    .join('');

            drop.style.display =
                'block';

            drop
                .querySelectorAll(
                    '.fs-drop-item'
                )
                .forEach(el => {
                    el.onmouseenter =
                        () => {
                            el.style.background =
                                'rgba(32,124,229,.10)';
                        };

                    el.onmouseleave =
                        () => {
                            el.style.background =
                                '';
                        };

                    el.onclick =
                        () => {
                            const eventId =
                                el.dataset
                                    .fsEventId ||
                                '';

                            const event =
                                FS.state.currentSearchEvents
                                    .find(
                                        item =>
                                            item.eventId ===
                                            eventId
                                    );

                            if (!event) {
                                return;
                            }

                            search.value =
                                FS.search.eventLabel(
                                    event
                                );

                            search.dataset.fsSelectedEventId =
                                event.eventId;

                            drop.style.display =
                                'none';
                        };
                });
        };


        // --------------------------------------------------------
        // CARGAR CALENDARIO
        // --------------------------------------------------------

        const ensureSearchEvents =
            async () => {
                const rover =
                    FS.rover.getDateTime();

                const dateKey =
                    rover?.dateKey ||
                    FS.date.getDateKey(
                        new Date()
                    );

                if (
                    FS.state.currentSearchDateKey ===
                        dateKey &&
                    FS.state.currentSearchEvents.length
                ) {
                    return (
                        FS.state.currentSearchEvents
                    );
                }

                drop.innerHTML =
                    '<div style="padding:9px;font-size:12px;color:#777;">Cargando Flashscore...</div>';

                drop.style.display =
                    'block';

                const events =
                    await FS.daily.fetchEvents(
                        dateKey
                    );

                FS.state.currentSearchEvents =
                    events;

                FS.state.currentSearchDateKey =
                    dateKey;

                return events;
            };


        // --------------------------------------------------------
        // SEARCH
        // --------------------------------------------------------

        search.onfocus =
            async () => {
                try {
                    const events =
                        await ensureSearchEvents();

                    if (
                        !search.value.trim()
                    ) {
                        renderDropdown(
                            events,
                            ''
                        );
                    }

                } catch (error) {
                    drop.innerHTML =
                        `<div style="padding:9px;color:#b02a37;font-size:12px;">${FS.text.escapeHtml(error.message)}</div>`;

                    drop.style.display =
                        'block';
                }
            };

        search.oninput =
            async () => {
                search.dataset.fsSelectedEventId =
                    '';

                try {
                    const events =
                        await ensureSearchEvents();

                    renderDropdown(
                        events,
                        search.value
                    );

                } catch (error) {
                    console.error(
                        '[FS] Search:',
                        error
                    );
                }
            };

        search.addEventListener(
            'keydown',
            event => {
                const items =
                    Array.from(
                        drop.querySelectorAll(
                            '.fs-drop-item'
                        )
                    );

                if (!items.length) {
                    return;
                }

                let index =
                    parseInt(
                        search.dataset
                            .fsActiveIndex ||
                            '-1',
                        10
                    );

                const setActive =
                    idx => {
                        index =
                            Math.max(
                                0,
                                Math.min(
                                    items.length - 1,
                                    idx
                                )
                            );

                        search.dataset.fsActiveIndex =
                            String(index);

                        items.forEach(
                            (item, i) => {
                                item.style.background =
                                    i === index
                                        ? 'rgba(32,124,229,.10)'
                                        : '';
                            }
                        );

                        items[index]
                            ?.scrollIntoView({
                                block: 'nearest'
                            });
                    };

                if (
                    event.key ===
                    'ArrowDown'
                ) {
                    event.preventDefault();

                    setActive(
                        index + 1
                    );

                } else if (
                    event.key ===
                    'ArrowUp'
                ) {
                    event.preventDefault();

                    setActive(
                        index <= 0
                            ? 0
                            : index - 1
                    );

                } else if (
                    event.key ===
                    'Enter'
                ) {
                    if (
                        drop.style.display !==
                        'none'
                    ) {
                        event.preventDefault();

                        const item =
                            items[
                                index >= 0
                                    ? index
                                    : 0
                            ];

                        item?.click();
                    }

                } else if (
                    event.key ===
                    'Escape'
                ) {
                    drop.style.display =
                        'none';
                }
            }
        );


        // --------------------------------------------------------
        // VINCULAR
        // --------------------------------------------------------

        btnAssign.onclick =
            async () => {
                const oldHtml =
                    btnAssign.innerHTML;

                btnAssign.disabled =
                    true;

                btnAssign.innerHTML =
                    '<i class="fas fa-spinner fa-spin"></i>';

                try {
                    const events =
                        await ensureSearchEvents();

                    const selectedId =
                        search.dataset
                            .fsSelectedEventId ||
                        '';

                    let event =
                        selectedId
                            ? events.find(
                                item =>
                                    item.eventId ===
                                    selectedId
                            )
                            : null;

                    if (!event) {
                        event =
                            FS.search.findBestEvent(
                                events,
                                search.value
                            );
                    }

                    if (!event) {
                        const oldBorder =
                            search.style.borderColor;

                        search.style.borderColor =
                            '#dc3545';

                        setTimeout(
                            () => {
                                search.style.borderColor =
                                    oldBorder ||
                                    '#999';
                            },
                            900
                        );

                        return;
                    }

                    const cloudResult =
    await FS.cloud.saveLink(
        roverID,
        event.eventId
    );

if (
    !cloudResult?.ok ||
    !cloudResult?.saved
) {
    throw new Error(
        'Cloud API no confirmó el vínculo'
    );
}

FS.storage.saveLink(
    roverID,
    event
);

console.log(
    '[FS] Vinculado:',
    {
        roverID,

        flashscoreEventId:
            event.eventId,

        cloud:
            cloudResult,

        event
    }
);

                    search.value = '';

                    search.dataset.fsSelectedEventId =
                        '';

                    drop.innerHTML = '';
                    drop.style.display = 'none';

                    render();

                } catch (error) {
                    console.error(
                        '[FS] Vincular:',
                        error
                    );

                } finally {
                    btnAssign.disabled =
                        false;

                    btnAssign.innerHTML =
                        oldHtml;
                }
            };


        // --------------------------------------------------------
        // DESVINCULAR
        // --------------------------------------------------------

      btnUnlink.onclick =
    async () => {
        const oldHtml =
            btnUnlink.innerHTML;

        btnUnlink.disabled =
            true;

        btnUnlink.innerHTML =
            '<i class="fas fa-spinner fa-spin"></i>';

        try {
            const cloudResult =
                await FS.cloud.removeLink(
                    roverID
                );

            if (
                !cloudResult?.ok
            ) {
                throw new Error(
                    'Cloud API no confirmó el borrado'
                );
            }

            /*
             * Aunque deleted sea false,
             * Cloudflare confirmó que ya no existe
             * ese vínculo.
             */
            FS.storage.removeLink(
                roverID
            );

            search.value = '';

            search.dataset.fsSelectedEventId =
                '';

            drop.innerHTML = '';

            drop.style.display =
                'none';

            console.log(
                '[FS] Desvinculado:',
                {
                    roverID,
                    cloud:
                        cloudResult
                }
            );

            render();

        } catch (error) {
            console.error(
                '[FS] Desvincular:',
                error
            );

        } finally {
            btnUnlink.disabled =
                false;

            btnUnlink.innerHTML =
                oldHtml;
        }
    };


        // --------------------------------------------------------
        // ACTUALIZAR ODDS
        // --------------------------------------------------------

        btnUpdate.onclick =
            async () => {
                const oldHtml =
                    btnUpdate.innerHTML;

                btnUpdate.disabled =
                    true;

                btnUpdate.innerHTML =
                    '<i class="fas fa-spinner fa-spin"></i>';

                let link =
                    FS.storage.getLink(
                        roverID
                    );

                let status = 'ok';
                let reason = '';

                let changes = [];
                let resolved = null;

                const updateStartedAt =
                    FS.update.now();

                const timing = {
                    metadataMode:
                        'not_started',
                    metadataMs: 0,
                    oddsMs: 0,
                    processingMs: 0,
                    totalMs: 0
                };

                let refreshAfterUpdate =
                    false;

                try {
                    if (!link) {
                        status =
                            'no_link';

                        reason =
                            'No hay evento vinculado.';

                        return;
                    }

                    /*
                     * Ruta rápida:
                     *
                     * Si el vínculo ya contiene identidad completa,
                     * esta llamada no consulta el calendario.
                     */
                    const prepared =
                        await FS.update.prepareLinkForOdds(
                            link,
                            roverID
                        );

                    link =
                        prepared.link;

                    timing.metadataMode =
                        prepared.metadataMode;

                    timing.metadataMs =
                        prepared.metadataMs;

                    refreshAfterUpdate =
                        prepared.refreshAfterUpdate;

                    /*
                     * Odds SIEMPRE fresh.
                     */
                    const oddsStartedAt =
                        FS.update.now();

                    let root;

                    try {
                        root =
                            await FS.odds.fetchRoot(
                                link.eventId
                            );

                    } finally {
                        timing.oddsMs =
                            FS.update.elapsed(
                                oddsStartedAt
                            );
                    }

                    const processingStartedAt =
                        FS.update.now();

                    resolved =
                        FS.market.resolveWithFallback(
                            root,
                            link
                        );

                    timing.processingMs =
                        FS.update.elapsed(
                            processingStartedAt
                        );

                    if (
                        !resolved.asian &&
                        !resolved.total
                    ) {
                        status =
                            'no_markets';

                        reason =
                            'No hay AH ni Total .0/.5 compatibles.';

                        return;
                    }

                    /*
                     * Si un mercado falta,
                     * NO se borra el valor anterior.
                     */
                    changes =
                        FS.inject.odds(
                            link,
                            resolved,
                            roverID
                        );

                    timing.processingMs =
                        FS.update.elapsed(
                            processingStartedAt
                        );

                } catch (error) {
                    status =
                        'error';

                    reason =
                        error.message ||
                        String(error);

                    console.error(
                        '[FS] Update:',
                        error
                    );

                } finally {
                    timing.totalMs =
                        FS.update.elapsed(
                            updateStartedAt
                        );

                    const n =
                        FS.state.updateBlocks.length +
                        1;

                    const rowLog = {
                        n,

                        roverID,

                        eventId:
                            link?.eventId ||
                            '',

                        event:
                            link
                                ? `${link.away} @ ${link.home}`
                                : '',

                        status,

                        reason,

                        META_MODE:
                            timing.metadataMode,

                        META_MS:
                            timing.metadataMs,

                        ODDS_MS:
                            timing.oddsMs,

                        PROCESS_MS:
                            timing.processingMs,

                        TOTAL_MS:
                            timing.totalMs,

                        AH_BOOK:
                            resolved
                                ?.asian
                                ?.bookmaker ||
                            '',

                        AH_REAL:
                            resolved
                                ?.asian
                                ?.realMain
                                ? `${resolved.asian.realMain.homeLine}/${resolved.asian.realMain.awayLine}`
                                : '',

                        AH_COMPAT:
                            resolved
                                ?.asian
                                ?.main
                                ? `${resolved.asian.main.homeLine}/${resolved.asian.main.awayLine}`
                                : '',

                        TOTAL_BOOK:
                            resolved
                                ?.total
                                ?.bookmaker ||
                            '',

                        TOTAL_REAL:
                            resolved
                                ?.total
                                ?.realMain
                                ?.line ??
                            '',

                        TOTAL_COMPAT:
                            resolved
                                ?.total
                                ?.main
                                ?.line ??
                            ''
                    };

                    FS.state.updateBlocks.push({
                        ...rowLog,
                        cambios: changes
                    });

                    window.__FS_UPDATE_BLOCKS =
                        FS.state.updateBlocks;

                    console.groupCollapsed(
                        `[FS][Rover] Update #${n} | status=${status} | cambios=${changes.length}`
                    );

                    console.table([
                        rowLog
                    ]);

                    if (resolved) {
                        console.log(
                            '[FS] Fallback AH:',
                            resolved.attemptsAH
                        );

                        console.log(
                            '[FS] Fallback Total:',
                            resolved.attemptsTotal
                        );
                    }

                    if (changes.length) {
                        console.table(
                            changes
                        );

                    } else {
                        console.table([
                            {
                                Campo:
                                    '(sin cambios)',

                                Antes: '',

                                Despues: ''
                            }
                        ]);
                    }

                    console.groupEnd();

                    btnUpdate.disabled =
                        false;

                    btnUpdate.innerHTML =
                        oldHtml;

                    render();

                    if (
                        refreshAfterUpdate &&
                        link?.eventId
                    ) {
                        FS.update.refreshMetadataAfterUpdate(
                            link,
                            roverID
                        );
                    }
                }
            };

      /*
     /*
     * Mostrar inmediatamente cualquier vínculo
     * que ya exista en el cache local.
     */
    render();

    /*
     * Sincronizar contra Cloudflare.
     *
     * linkFromCloudOnce evita repetir el GET para el mismo
     * Rover ID si Rover reconstruye esta parte del DOM.
     */
    (async () => {
        try {
            const syncResult =
                await FS.sync.linkFromCloudOnce(
                    roverID
                );

            console.log(
                '[FS SYNC] Resultado:',
                syncResult
            );

        } catch (error) {
            /*
             * Si Cloudflare falla, conservar el cache local.
             */
            console.error(
                '[FS SYNC] Error:',
                error
            );

        } finally {
            render();
        }
    })();
};

// ============================================================
// [MOD 13 END]
// ============================================================
// ============================================================
// [MOD 13 END]
// ============================================================





    // ============================================================
    // [MOD 14 START] OBSERVER / BOOT
    // ============================================================

    FS.boot = {};

    FS.boot.scheduleInject =
        (() => {
            let raf = 0;

            return () => {
                if (raf) {
                    return;
                }

                raf =
                    requestAnimationFrame(
                        () => {
                            raf = 0;

                            try {
                                FS.ui.inject();

                            } catch (error) {
                                console.error(
                                    '[FS] UI:',
                                    error
                                );
                            }
                        }
                    );
            };
        })();

    FS.boot.startObserver = function () {
        const root =
            document.body ||
            document.documentElement;

        if (!root) {
            return;
        }

        const observer =
            new MutationObserver(
                () =>
                    FS.boot.scheduleInject()
            );

        try {
            observer.observe(
                root,
                {
                    childList: true,
                    subtree: true
                }
            );

        } catch (e) {}
    };

    /*
     * Exponer diagnóstico.
     *
     * No es requerido para funcionar,
     * pero facilita las pruebas.
     */
    try {
        window.__RS_FLASHSCORE = Object.freeze({ VERSION: FS.VERSION });
    } catch (e) {}

    FS.boot.scheduleInject();

    if (
        document.readyState ===
        'loading'
    ) {
        document.addEventListener(
            'DOMContentLoaded',
            () => {
                FS.boot.startObserver();
                FS.boot.scheduleInject();
            },
            {
                once: true
            }
        );

    } else {
        FS.boot.startObserver();
        FS.boot.scheduleInject();
    }

    setInterval(
        FS.boot.scheduleInject,
        2500
    );

    console.log(
        `[FS] Rs - Flashscore Soccer v${FS.VERSION} MODULAR cargado`
    );

    // ============================================================
    // [MOD 14 END]
    // ============================================================

})();
