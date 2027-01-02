export type InteractionKind =
  | "sparkle"
  | "clink"
  | "chime"
  | "confetti"
  | "boing"
  | "firework"
  | "frost"
  | "love";

/** Silueta de las luces ambientales: nubes, seda o aurora boreal. */
export type Ambience = "glow" | "silk" | "aurora";

export interface Theme {
  readonly dark: boolean;
  readonly sky: readonly [string, string, string];
  readonly halo: string;
  readonly accent: string;
  readonly ambience: Ambience;
  readonly hint: string;
  readonly sound: InteractionKind;
}

/** El índice es el id de fondo que viaja en los enlaces: no reordenar. */
export const THEMES: readonly Theme[] = [
  {
    dark: false,
    sky: ["#c3aefc", "#eadcff", "#cba6f3"],
    halo: "#fff6ff",
    accent: "#ffc9ec",
    ambience: "glow",
    hint: "Arrastra la uva · Toca el fondo para crear destellos",
    sound: "sparkle",
  },
  {
    dark: false,
    sky: ["#f1cfa0", "#fff1d8", "#e2b582"],
    halo: "#fffdf0",
    accent: "#ffe2a0",
    ambience: "silk",
    hint: "Arrastra la uva · Toca las copas para brindar",
    sound: "clink",
  },
  {
    dark: true,
    sky: ["#090720", "#1b1a4e", "#08061a"],
    halo: "#38319c",
    accent: "#8d5f22",
    ambience: "glow",
    hint: "Arrastra la uva · Toca el reloj para dar una campanada",
    sound: "chime",
  },
  {
    dark: false,
    sky: ["#ffaeac", "#ffeecb", "#ffb2da"],
    halo: "#fffbe6",
    accent: "#ff9fcb",
    ambience: "silk",
    hint: "Arrastra la uva · Toca el fondo para lanzar confeti",
    sound: "confetti",
  },
  {
    dark: true,
    sky: ["#1c0522", "#50194a", "#140420"],
    halo: "#8a3594",
    accent: "#b3447f",
    ambience: "glow",
    hint: "Arrastra la uva · Toca la diadema para hacerla vibrar",
    sound: "boing",
  },
  {
    dark: true,
    sky: ["#040820", "#141a50", "#060418"],
    halo: "#293a96",
    accent: "#1f6d8c",
    ambience: "glow",
    hint: "Arrastra la uva · Toca el cielo para lanzar fuegos",
    sound: "firework",
  },
  {
    dark: true,
    sky: ["#021a22", "#0b4258", "#03101f"],
    halo: "#14729a",
    accent: "#4fe8c8",
    ambience: "aurora",
    hint: "Arrastra la uva · Toca el fondo para agitar la nieve",
    sound: "frost",
  },
  {
    dark: false,
    sky: ["#ffabc2", "#ffe3ee", "#ff8fb0"],
    halo: "#fff7fb",
    accent: "#ff7aa3",
    ambience: "glow",
    hint: "Arrastra la uva · Toca el fondo para lanzar corazones",
    sound: "love",
  },
];

export const safeTheme = (id: number | undefined) =>
  id !== undefined && THEMES[id] ? id : 0;
export const darkTheme = (id = 0) => THEMES[safeTheme(id)].dark;
